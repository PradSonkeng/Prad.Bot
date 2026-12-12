'use strict';

const { sendText } = require('../../utils/messageUtils');
const { getGroupMetadata, cleanJid } = require('../../utils/groupCache');

module.exports = {
  name: 'sorteio',
  aliases: ['tirage', 'winner'],
  description: 'Tirer un gagnant aléatoire dans le groupe',
  category: 'fun',
  groupOnly: true,

  async execute({ sock, jid }) {
    const meta = await getGroupMetadata(sock, jid);
    const bot = cleanJid(sock.user?.lid || sock.user?.id);
    const members = (meta.participants || [])
      .map(p => p.id)
      .filter(id => cleanJid(id) !== bot);

    if (!members.length) return sendText(sock, jid, 'Aucun membre à tirer.');

    const winner = members[Math.floor(Math.random() * members.length)];
    await sock.sendMessage(jid, {
      text: `Tirage : le gagnant est @${winner.split('@')[0]}`,
      mentions: [winner],
    });
  },
};