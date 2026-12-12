'use strict';

const axios = require('axios');
const { sendText, sendImage } = require('../../utils/messageUtils');

module.exports = {
  name: 'img',
  aliases: ['image', 'imagine'],
  description: 'Générer une image via IA',
  category: 'tools',
  heavy: true,
  cooldown: 15,
  timeout: 90,

  async execute({ sock, jid, args, prefix }) {
    const prompt = args.join(' ').trim();
    if (!prompt) {
      return sendText(sock, jid, `Usage : ${prefix}img <description>\nEx. ${prefix}img un lion en néon sur Douala`);
    }
    if (prompt.length > 500) {
      return sendText(sock, jid, 'Description trop longue (500 caractères max).');
    }

    try {
      const buf = process.env.OPENAI_API_KEY
        ? await dalle(prompt)
        : await pollinations(prompt);
      await sendImage(sock, jid, buf, prompt.slice(0, 180));
    } catch (_) {
      await sendText(sock, jid, 'Génération d\'image impossible pour le moment.');
    }
  },
};

async function dalle(prompt) {
  const { data } = await axios.post(
    'https://api.openai.com/v1/images/generations',
    {
      model: process.env.OPENAI_IMAGE_MODEL || 'dall-e-3',
      prompt,
      size: '1024x1024',
      n: 1,
      response_format: 'b64_json',
    },
    {
      timeout: 70000,
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        'Content-Type': 'application/json',
      },
    },
  );
  const b64 = data?.data?.[0]?.b64_json;
  if (!b64) throw new Error('empty');
  return Buffer.from(b64, 'base64');
}

async function pollinations(prompt) {
  const url = 'https://image.pollinations.ai/prompt/' + encodeURIComponent(prompt);
  const { data } = await axios.get(url, {
    params: { width: 1024, height: 1024, nologo: 'true', model: 'flux' },
    responseType: 'arraybuffer',
    timeout: 70000,
    maxContentLength: 12 * 1024 * 1024,
  });
  if (!data || data.byteLength < 1000) throw new Error('empty');
  return Buffer.from(data);
}