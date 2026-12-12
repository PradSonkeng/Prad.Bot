'use strict';

const NodeCache = require('node-cache');
const { getMessageText }  = require('../utils/messageUtils');
const { isRateLimited }   = require('../middlewares/rateLimit');
const commandRegistry     = require('../commands/index');
const { runCommand }      = require('./commandRunner');
const { bot }             = require('../config/config');
const logger              = require('../utils/logger');
const { getGroupGuards, cleanJid } = require('../utils/groupCache');
const { enforceGroupGuards } = require('./groupGuard');

// Messages déjà traités (WhatsApp peut renvoyer un message après reconnexion)
const seen = new NodeCache({ stdTTL: 600, checkperiod: 120, useClones: false, maxKeys: 20000 });

// Commandes plus vieilles que ça ignorées (rattrapage après une coupure)
const MAX_COMMAND_AGE_MS = 5 * 60 * 1000;

function toMillis(ts) {
  if (!ts) return 0;
  const n = typeof ts === 'object' && typeof ts.toNumber === 'function' ? ts.toNumber() : Number(ts);
  return Number.isFinite(n) ? n * 1000 : 0;
}

function alreadySeen(sessionId, id) {
  if (!id) return false;
  const key = (sessionId || 'default') + '|' + id;
  if (seen.has(key)) return true;
  try { seen.set(key, 1); } catch (_) { /* cache plein : on laisse passer */ }
  return false;
}

/**
 * Point d'entrée pour chaque message reçu (toutes sessions).
 * Ne rejette jamais ; l'exécution des commandes est déléguée au runner.
 */
async function handleMessage(sock, msg) {
  try {
    const m = msg && msg.message;
    const jid = msg && msg.key && msg.key.remoteJid;
    if (!m || !jid) return;
    if (jid === 'status@broadcast' || jid.endsWith('@newsletter') || jid.endsWith('@broadcast')) return;
    if (m.reactionMessage) return;
    const isGroup = jid.endsWith('@g.us');
    // Les modifications de message (protocolMessage) passent seulement par les protections de groupe
    if (m.protocolMessage && !(isGroup && m.protocolMessage.editedMessage)) return;
    if (alreadySeen(sock.sessionId, msg.key.id)) return;

    // Expéditeur réel : participant en groupe, soi-même si message envoyé depuis le téléphone du compte
    const from = msg.key.participant ||
      (msg.key.fromMe && sock.user ? cleanJid(sock.user.id) : jid);

    // Membres "mute" et protections (anti-lien, anti-statut) : réglages en cache mémoire
    if (isGroup && !msg.key.fromMe) {
      try {
        const guards = await getGroupGuards(jid);
        if (guards.muted.size && guards.muted.has(cleanJid(from))) {
          await sock.sendMessage(jid, { delete: msg.key }).catch(() => {});
          return;
        }
        if (await enforceGroupGuards(sock, msg, jid, from, guards)) return;
      } catch (err) {
        logger.warn('[GUARD] ' + err.message); // Mongo indisponible : on ne bloque pas
      }
    }
    if (m.protocolMessage) return;

    const text = getMessageText(msg).trim();
    if (!text || !text.startsWith(bot.prefix)) return;

    const ts = toMillis(msg.messageTimestamp);
    if (ts && Date.now() - ts > MAX_COMMAND_AGE_MS) return;

    const [rawCmd, ...args] = text.slice(bot.prefix.length).trim().split(/\s+/);
    if (!rawCmd) return;
    const commandName = rawCmd.toLowerCase();
    const command = commandRegistry.get(commandName);
    if (!command) return;

    // Anti-flood par session et par expéditeur
    if (isRateLimited((sock.sessionId || 'default') + ':' + cleanJid(from))) return;

    logger.info(`[CMD] [${sock.sessionId}] ${from} → ${bot.prefix}${commandName}${args.length ? ' ' + args.join(' ').slice(0, 100) : ''}`);

    runCommand(command, {
      sock,
      msg,
      jid,
      from,
      args,
      text,
      command: commandName,
      sessionId: sock.sessionId,
      sessionType: sock.sessionType,
      prefix: bot.prefix,
    }).catch(err => logger.error('[CMD] runner : ' + err.message));
  } catch (err) {
    logger.error('handleMessage : ' + err.message);
  }
}

module.exports = { handleMessage };
