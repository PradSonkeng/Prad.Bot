'use strict';

const axios = require('axios');
const { sendText } = require('../../utils/messageUtils');

const LANG = /^[a-z]{2}$/i;
const MAX = 200;

function quotedText(msg) {
  const q = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
  if (!q) return '';
  return q.conversation || q.extendedTextMessage?.text || q.imageMessage?.caption || '';
}

module.exports = {
  name: 'audio',
  aliases: ['tts', 'voix'],
  description: 'Convertir un texte en audio',
  category: 'tools',
  async execute({ sock, jid, msg, args, prefix }) {
    let tl = 'fr';
    let words = args.slice();
    if (words.length > 1 && LANG.test(words[0])) {
      tl = words.shift().toLowerCase();
    }
    const spoken = (words.join(' ').trim() || quotedText(msg).trim()).slice(0, MAX);
    if (!spoken) {
      return sendText(sock, jid, `Usage : ${prefix}audio <texte>\n${prefix}audio en Hello\nOu répondez à un message.`);
    }

    try {
      const url = 'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl='
        + encodeURIComponent(tl) + '&q=' + encodeURIComponent(spoken);
      const buf = Buffer.from((await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 20000,
        headers: { 'User-Agent': 'Mozilla/5.0' },
      })).data);
      if (!buf.length) return sendText(sock, jid, 'Audio vide.');
      await sock.sendMessage(jid, { audio: buf, mimetype: 'audio/mpeg', ptt: false });
    } catch (_) {
      await sendText(sock, jid, 'Synthèse vocale indisponible pour le moment.');
    }
  },
};