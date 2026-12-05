'use strict';

/*
 * Protections de groupe : anti-lien et anti-statut de groupe.
 * Appelé par messageHandler pour chaque message de groupe d'un membre,
 * uniquement si au moins une protection est active (réglages en cache).
 *
 * Infraction : le message est supprimé et le membre reçoit un avertissement.
 * Après `maxWarnings` avertissements, l'infraction suivante le retire du groupe.
 * Les admins du groupe ne sont jamais concernés.
 */

const NodeCache = require('node-cache');
const Warning = require('../database/models/Warning');
const { isGroupAdmin, isBotAdmin } = require('../middlewares/adminCheck');
const { cleanJid } = require('../utils/groupCache');
const logger = require('../utils/logger');

// Un même message peut arriver sur plusieurs sessions présentes dans le groupe :
// une seule le traite (toutes les sessions tournent dans ce processus).
const handled = new NodeCache({ stdTTL: 600, checkperiod: 120, useClones: false, maxKeys: 20000 });
// Retraits en cours (un membre qui envoie plusieurs liens d'affilée)
const removing = new Set();

const STATUS_KEYS = ['groupStatusMessage', 'groupStatusMessageV2', 'groupStatusMentionMessage'];
const WRAPPER_KEYS = [
  'ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension',
  'documentWithCaptionMessage', 'editedMessage',
];

const TLD = 'com|net|org|io|me|ly|gg|xyz|info|fr|co|app|link|site|online|store|shop|tv|biz|cm|ci|sn|be|ca|us|uk|de|tk|ml|ga';
const LINK_RE = new RegExp(
  '(?:https?:\\/\\/|www\\.)\\S+' +
  '|(?<![@\\w.-])[a-z0-9][a-z0-9-]*(?:\\.[a-z0-9-]+)*\\.(?:' + TLD + ')(?![\\w-])(?:\\/\\S*)?',
  'i'
);

const RULES = {
  link: {
    setting: 'antiLink',
    label: 'Les liens sont interdits dans ce groupe',
  },
  status: {
    setting: 'antiStatus',
    label: 'Les statuts de groupe sont interdits dans ce groupe',
  },
};

/** Retire les enveloppes (éphémère, vue unique, modification…). */
function unwrap(m) {
  for (let i = 0; i < 5 && m; i++) {
    const key = WRAPPER_KEYS.find(k => m[k]?.message);
    if (!key) break;
    m = m[key].message;
  }
  return m;
}

function isGroupStatus(m) {
  return STATUS_KEYS.some(k => m[k]);
}

function containsLink(m) {
  const ext = m.extendedTextMessage;
  if (ext?.matchedText || ext?.canonicalUrl) return true; // aperçu de lien généré par WhatsApp
  const text = [
    m.conversation,
    ext?.text,
    m.imageMessage?.caption,
    m.videoMessage?.caption,
    m.documentMessage?.caption,
  ].filter(Boolean).join(' ');
  return !!text && LINK_RE.test(text);
}

/**
 * Message à contrôler et clé à supprimer.
 * Une modification de message (protocolMessage) est contrôlée sur son nouveau contenu.
 */
function resolveTarget(msg) {
  const raw = msg.message;
  const pm = raw.protocolMessage;
  if (pm) {
    if (!pm.editedMessage || !pm.key?.id) return null;
    return {
      content: unwrap(pm.editedMessage),
      key: { remoteJid: msg.key.remoteJid, id: pm.key.id, fromMe: false, participant: msg.key.participant },
    };
  }
  return { content: unwrap(raw), raw, key: msg.key };
}

function detectViolation(target, guards) {
  const { content, raw } = target;
  if (!content) return null;
  if (guards.antiStatus && ((raw && isGroupStatus(raw)) || isGroupStatus(content))) return 'status';
  if (guards.antiLink && containsLink(content)) return 'link';
  return null;
}

/**
 * Applique les protections actives.
 * @returns {Promise<boolean>} true si le message a été sanctionné (ne pas le traiter davantage)
 */
async function enforceGroupGuards(sock, msg, jid, from, guards) {
  if (!guards.antiLink && !guards.antiStatus) return false;

  const target = resolveTarget(msg);
  if (!target) return false;
  const type = detectViolation(target, guards);
  if (!type) return false;

  const dedupKey = jid + '|' + target.key.id;
  if (handled.has(dedupKey)) return true;

  // Sans droits admin, le bot ne peut ni supprimer ni retirer : une autre session le fera peut-être
  if (!(await isBotAdmin(sock, jid))) return false;
  if (await isGroupAdmin(sock, from, jid)) return false;

  if (handled.has(dedupKey)) return true;
  try { handled.set(dedupKey, 1); } catch (_) { /* cache plein */ }

  const rule = RULES[type];
  const max = guards[rule.setting].maxWarnings;
  const member = cleanJid(from);
  const tag = '@' + member.split('@')[0];

  await sock.sendMessage(jid, { delete: target.key }).catch(err =>
    logger.warn(`[GUARD] Suppression impossible (${type}) : ${err.message}`));

  let count;
  try {
    const doc = await Warning.findOneAndUpdate(
      { groupId: jid, jid: member, type },
      { $inc: { count: 1 }, $set: { updatedAt: Date.now() } },
      { upsert: true, new: true, lean: true }
    );
    count = doc.count;
  } catch (err) {
    logger.warn('[GUARD] Avertissement non enregistré : ' + err.message);
    return true;
  }

  if (count <= max) {
    const next = count === max
      ? '\n\n⛔ *Dernier avertissement* : à la prochaine infraction, vous serez retiré du groupe.'
      : '';
    await sock.sendMessage(jid, {
      text: `⚠️ ${tag}, ${rule.label.charAt(0).toLowerCase() + rule.label.slice(1)}.\nAvertissement *${count}/${max}*.${next}`,
      mentions: [from],
    }).catch(() => {});
    return true;
  }

  const removeKey = jid + '|' + member;
  if (removing.has(removeKey)) return true;
  removing.add(removeKey);
  try {
    await sock.groupParticipantsUpdate(jid, [from], 'remove');
    await Warning.deleteOne({ groupId: jid, jid: member, type }).catch(() => {});
    logger.info(`[GUARD] ${member} retiré de ${jid} (${type}, ${max} avertissements)`);
    await sock.sendMessage(jid, {
      text: `🚪 ${tag} a été retiré du groupe après ${max} avertissements.\nMotif : ${rule.label.toLowerCase()}.`,
      mentions: [from],
    }).catch(() => {});
  } catch (err) {
    logger.warn(`[GUARD] Retrait de ${member} impossible : ${err.message}`);
  } finally {
    setTimeout(() => removing.delete(removeKey), 30_000).unref();
  }
  return true;
}

module.exports = { enforceGroupGuards, containsLink, isGroupStatus };
