'use strict';

const axios = require('axios');
const { sendText } = require('../../utils/messageUtils');

module.exports = {
  name: 'meme',
  aliases: [],
  description: 'Envoyer un meme',
  category: 'fun',

  async execute({ sock, jid }) {
    const { data } = await axios.get('https://meme-api.com/gimme', { timeout: 15000 });
    if (!data?.url) return sendText(sock, jid, 'Aucun meme pour le moment.');
    const buf = Buffer.from((await axios.get(data.url, { responseType: 'arraybuffer', timeout: 20000 })).data);
    await sock.sendMessage(jid, {
      image: buf,
      caption: `${data.title || 'Meme'}\n${data.postLink || ''}`.trim(),
    });
  },
};