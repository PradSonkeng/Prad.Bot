'use strict';

const axios = require('axios');
const { sendText } = require('../../utils/messageUtils');

const MAX_CHARS = 3500;

module.exports = {
  name: 'ia',
  aliases: ['ai', 'gpt', 'ask'],
  description: 'Réponse via IA',
  category: 'tools',
  cooldown: 8,
  timeout: 60,

  async execute({ sock, jid, args, prefix }) {
    const question = args.join(' ').trim();
    if (!question) {
      return sendText(sock, jid, `Usage : ${prefix}ia <question>\nEx. ${prefix}ia Explique MongoDB en 5 lignes`);
    }
    if (question.length > 2000) {
      return sendText(sock, jid, 'Question trop longue (2000 caractères max).');
    }

    try {
      const answer = await askModel(question);
      const text = answer.length > MAX_CHARS ? answer.slice(0, MAX_CHARS) + '…' : answer;
      await sendText(sock, jid, text || 'Pas de réponse.');
    } catch (err) {
      const msg = err && err.message ? err.message : 'IA indisponible.';
      await sendText(sock, jid, msg);
    }
  },
};

async function askModel(question) {
  const openaiKey = process.env.OPENAI_API_KEY;
  const groqKey = process.env.GROQ_API_KEY;

  if (openaiKey) {
    return chat({
      url: 'https://api.openai.com/v1/chat/completions',
      key: openaiKey,
      model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
      question,
    });
  }
  if (groqKey) {
    return chat({
      url: 'https://api.groq.com/openai/v1/chat/completions',
      key: groqKey,
      model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
      question,
    });
  }
  throw new Error('IA non configurée. Ajoute OPENAI_API_KEY ou GROQ_API_KEY dans .env puis redémarre.');
}

async function chat({ url, key, model, question }) {
  const { data } = await axios.post(
    url,
    {
      model,
      temperature: 0.6,
      max_tokens: 700,
      messages: [
        {
          role: 'system',
          content: 'Tu es l\'assistant du bot WhatsApp Prad$Bot. Réponds en français, court et clair, sans markdown lourd.',
        },
        { role: 'user', content: question },
      ],
    },
    {
      timeout: 45000,
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
    },
  );
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error('Réponse IA vide.');
  return String(text).trim();
}