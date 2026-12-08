'use strict';

const { sendText } = require('../../utils/messageUtils');

module.exports = {
  name: 'ping',
  aliases: [],
  description: 'Teste la latence (réponse rapide)',
  category: 'general',

  async execute({ sock, jid, msg }) {
    const start = Date.now();
    await sendText(sock, jid, '🏓 Pong…');
    const ms = Date.now() - start;
    await sendText(sock, jid, `🏓 *Pong* — ${ms} ms`);
  },
};