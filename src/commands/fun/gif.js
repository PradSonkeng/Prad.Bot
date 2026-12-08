'use strict';

const axios = require('axios');
const { sendText } = require('../../utils/messageUtils');

module.exports = {
  name: 'gif',
  aliases: [],
  description: 'Envoyer un GIF aléatoire',
  category: 'fun',

  async execute({ sock, jid, args }) {
    const key = process.env.GIPHY_API_KEY;
    if (!key) return sendText(sock, jid, 'GIPHY_API_KEY manquant dans .env.');

    const q = args.join(' ') || 'funny';
    const { data } = await axios.get('https://api.giphy.com/v1/gifs/random', {
      params: { api_key: key, tag: q, rating: 'pg-13' },
      timeout: 15000,
    });
    const url = data?.data?.images?.original?.mp4 || data?.data?.images?.downsized_medium?.url;
    if (!url) return sendText(sock, jid, 'Aucun GIF trouvé.');

    const buf = Buffer.from((await axios.get(url, { responseType: 'arraybuffer', timeout: 20000 })).data);
    if (url.endsWith('.mp4')) {
      await sock.sendMessage(jid, { video: buf, gifPlayback: true, caption: q });
    } else {
      await sock.sendMessage(jid, { image: buf, caption: q });
    }
  },
};