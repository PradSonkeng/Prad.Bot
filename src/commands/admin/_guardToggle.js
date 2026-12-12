'use strict';

/*
 * Logique commune aux commandes antilien et antistatus.
 * (fichier préfixé par "_" : ignoré par le chargeur de commandes)
 */

const { isGroupAdmin, isBotAdmin } = require('../../middlewares/adminCheck');
const { sendText } = require('../../utils/messageUtils');
const { invalidateGuards, cleanJid } = require('../../utils/groupCache');
const Group = require('../../database/models/Group');
const Warning = require('../../database/models/Warning');
const { bot } = require('../../config/config');

const ALLOWED = [3, 5, 7];
const ON  = ['on', 'activer', 'oui', '1'];
const OFF = ['off', 'desactiver', 'désactiver', 'non', '0'];
const RESET = ['reset', 'pardon', 'effacer'];

/**
 * @param {object} opts
 * @param {string} opts.command  nom de la commande (pour l'aide)
 * @param {'antiLink'|'antiStatus'} opts.setting
 * @param {'link'|'status'} opts.type  type d'avertissement
 * @param {string} opts.title  ex. « Anti-lien »
 * @param {string} opts.what   ex. « l'envoi de liens »
 * @param {string} opts.forbidden  ex. « Les liens sont désormais interdits aux membres »
 */
function makeGuardCommand({ command, setting, type, title, what, forbidden }) {
  const p = bot.prefix;
  const usage =
    `*${title}* — bloque ${what} (sauf pour les admins).\n\n` +
    `• \`${p}${command} on 3\` — activer (3, 5 ou 7 avertissements avant le retrait)\n` +
    `• \`${p}${command} off\` — désactiver\n` +
    `• \`${p}${command} reset @membre\` — effacer les avertissements d'un membre\n` +
    `• \`${p}${command}\` — voir l'état actuel`;

  return async function execute({ sock, jid, from, msg, args }) {
    if (!jid.endsWith('@g.us')) {
      return sendText(sock, jid, '⚠️ Cette commande est réservée aux groupes.');
    }
    if (!(await isGroupAdmin(sock, from, jid))) {
      return sendText(sock, jid, '🚫 Réservé aux administrateurs.');
    }

    const action = (args[0] || '').toLowerCase();

    // ── État actuel ──
    if (!action) {
      const group = await Group.findOne({ groupId: jid }).select('settings.' + setting).lean();
      const cfg = group?.settings?.[setting];
      const state = cfg?.enabled
        ? `✅ *Activé* — ${cfg.maxWarnings || 3} avertissements avant le retrait`
        : '❌ *Désactivé*';
      return sendText(sock, jid, `${state}\n\n${usage}`);
    }

    // ── Activation ──
    if (ON.includes(action)) {
      const max = args[1] === undefined ? 3 : parseInt(args[1], 10);
      if (!ALLOWED.includes(max)) {
        return sendText(sock, jid, `⚠️ Nombre d'avertissements invalide. Choisissez 3, 5 ou 7.\nExemple : \`${p}${command} on 5\``);
      }
      if (!(await isBotAdmin(sock, jid))) {
        return sendText(sock, jid, '🚫 Je dois être administrateur du groupe pour supprimer les messages et retirer les membres.');
      }
      await Group.findOneAndUpdate(
        { groupId: jid },
        {
          $set: {
            ['settings.' + setting + '.enabled']: true,
            ['settings.' + setting + '.maxWarnings']: max,
            updatedAt: Date.now(),
          },
        },
        { upsert: true }
      );
      invalidateGuards(jid);
      return sendText(sock, jid,
        `🛡️ *${title} activé*\n` +
        `${forbidden} (les admins ne sont pas concernés).\n` +
        `Chaque infraction est supprimée et donne un avertissement. Après *${max}* avertissements, l'infraction suivante entraîne le retrait du groupe.`);
    }

    // ── Désactivation ──
    if (OFF.includes(action)) {
      await Group.findOneAndUpdate(
        { groupId: jid },
        { $set: { ['settings.' + setting + '.enabled']: false, updatedAt: Date.now() } },
        { upsert: true }
      );
      invalidateGuards(jid);
      await Warning.deleteMany({ groupId: jid, type }).catch(() => {});
      return sendText(sock, jid, `🔓 *${title} désactivé*\nLes avertissements en cours ont été effacés.`);
    }

    // ── Effacer les avertissements d'un membre ──
    if (RESET.includes(action)) {
      const ctx = msg.message?.extendedTextMessage?.contextInfo;
      const target = ctx?.mentionedJid?.[0] || ctx?.participant;
      if (!target) {
        return sendText(sock, jid, `⚠️ Mentionnez un membre (@) ou répondez à son message.\nExemple : \`${p}${command} reset @membre\``);
      }
      await Warning.deleteOne({ groupId: jid, jid: cleanJid(target), type });
      return sock.sendMessage(jid, {
        text: `🧹 Avertissements (${title.toLowerCase()}) de @${target.split('@')[0]} effacés.`,
        mentions: [target],
      });
    }

    return sendText(sock, jid, usage);
  };
}

module.exports = { makeGuardCommand };
