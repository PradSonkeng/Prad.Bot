'use strict';

const { sendText, sendImage } = require('../../utils/messageUtils');
const { makeLogo, resolveStyle, STYLES } = require('../../utils/logoMaker');
const { bot } = require('../../config/config');
const logger = require('../../utils/logger');

const MAX_TITLE = 40;
const MAX_SUB = 50;

// Les emoji n'existent pas dans les polices du logo (carré vide sur le serveur)
const clean = (s) => s
  .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}]/gu, '')
  .replace(/\s+/g, ' ')
  .trim();

function styleList() {
  return Object.entries(STYLES).map(([k, v]) => `• *${k}* — ${v.label}`).join('\n');
}

function usage() {
  const p = bot.prefix;
  return '🎨 *Générateur de logo*\n\n' +
    `*Usage :* ${p}logo [style] <texte> | [slogan]\n\n` +
    '*Exemples :*\n' +
    `${p}logo Prad Bot\n` +
    `${p}logo or Café Élégance | Depuis 1998\n` +
    `${p}logo neon DJ Max | Mix & Vibes\n\n` +
    '*Styles :*\n' + styleList() + '\n\n' +
    '_Sans style, le bot en choisit un au hasard._';
}

module.exports = {
  name: 'logo',
  aliases: ['3dlogo', 'makelogo'],
  description: 'Génère un logo stylé (néon, or, chrome, feu…) à partir d\'un texte',
  category: 'general',
  heavy: true,
  cooldown: 10,

  async execute({ sock, jid, args }) {
    let words = [...args];
    if (!words.length || /^(styles?|aide|help)$/i.test(words[0])) {
      return sendText(sock, jid, usage());
    }

    let style = resolveStyle(words[0]);
    if (style && words.length > 1) words = words.slice(1);
    else style = null;

    const [rawTitle, ...rest] = words.join(' ').split('|');
    const title = clean(rawTitle || '');
    const subtitle = clean(rest.join(' '));

    if (!title) return sendText(sock, jid, usage());
    if (title.length > MAX_TITLE) {
      return sendText(sock, jid, `⚠️ Texte trop long (${title.length} caractères, max ${MAX_TITLE}).`);
    }
    if (subtitle.length > MAX_SUB) {
      return sendText(sock, jid, `⚠️ Slogan trop long (${subtitle.length} caractères, max ${MAX_SUB}).`);
    }

    if (!style) {
      const names = Object.keys(STYLES);
      style = names[Math.floor(Math.random() * names.length)];
    }

    try {
      const { png } = await makeLogo(title, { style, subtitle });
      await sendImage(sock, jid, png,
        `🎨 Logo *${title}* — style _${STYLES[style].label}_\n` +
        `Autre style : ${bot.prefix}logo styles`);
    } catch (err) {
      logger.error({ err: err && err.message, style }, 'logo : génération échouée');
      await sendText(sock, jid, '❌ Impossible de générer le logo. Réessayez dans un instant.');
    }
  },
};
