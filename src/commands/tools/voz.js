'use strict';

const axios = require('axios');
const { sendText, sendAudio } = require('../../utils/messageUtils');

module.exports = {
  name: 'voz',
  aliases: ['voix', 'tts', 'parler'],
  description: 'Réponse vocale (synthèse)',
  category: 'tools',
  heavy: true,
  cooldown: 10,
  timeout: 60,

  async execute({ sock, jid, args, prefix }) {
    const text = args.join(' ').trim();
    if (!text) {
      return sendText(sock, jid, `Usage : ${prefix}voz <texte>\nEx. ${prefix}voz Bonjour tout le monde`);
    }
    if (text.length > 500) {
      return sendText(sock, jid, 'Texte trop long pour la voix (500 caractères max).');
    }

    try {
      const audio = process.env.OPENAI_API_KEY
        ? await openaiTts(text)
        : await googleTts(text);
      await sendAudio(sock, jid, audio, true);
    } catch (_) {
      await sendText(sock, jid, 'Voix indisponible pour le moment.');
    }
  },
};

async function openaiTts(text) {
  const { data } = await axios.post(
    'https://api.openai.com/v1/audio/speech',
    {
      model: process.env.OPENAI_TTS_MODEL || 'gpt-4o-mini-tts',
      voice: process.env.OPENAI_TTS_VOICE || 'alloy',
      input: text,
      response_format: 'opus',
    },
    {
      timeout: 45000,
      responseType: 'arraybuffer',
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        'Content-Type': 'application/json',
      },
    },
  );
  return Buffer.from(data);
}

async function googleTts(text) {
  const chunks = [];
  for (let i = 0; i < text.length; i += 180) chunks.push(text.slice(i, i + 180));
  const parts = [];
  for (const chunk of chunks) {
    const { data } = await axios.get('https://translate.google.com/translate_tts', {
      params: { ie: 'UTF-8', client: 'tw-ob', tl: process.env.TTS_LANG || 'fr', q: chunk },
      responseType: 'arraybuffer',
      timeout: 20000,
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    parts.push(Buffer.from(data));
  }
  return Buffer.concat(parts);
}