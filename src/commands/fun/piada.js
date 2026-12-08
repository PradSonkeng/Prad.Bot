'use strict';

const axios = require('axios');
const { sendText } = require('../../utils/messageUtils');

module.exports = {
  name: 'piada',
  aliases: ['blague', 'joke'],
  description: 'Envoyer une blague',
  category: 'fun',

  async execute({ sock, jid }) {
    const { data } = await axios.get(
      'https://v2.jokeapi.dev/joke/Any?lang=fr&safe-mode&type=single',
      { timeout: 15000 }
    );
    const text = data?.joke
      || (data?.setup ? `${data.setup}\n\n${data.delivery}` : null);
    await sendText(sock, jid, text || 'Pas de blague pour le moment.');
  },
};