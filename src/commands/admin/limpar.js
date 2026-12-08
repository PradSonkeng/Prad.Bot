'use strict';

const { isGroupAdmin, isBotAdmin } = require('../../middlewares/adminCheck');
const { sendText } = require('../../utils/messageUtils');
const { takeBotMessages } = require('../../utils/botMessageLog');

module.exports = {
  name: 'limpar',
  aliases: ['clear', 'clean'],
  description: 'Supprime les messages récents du bot dans ce groupe',
  category: 'admin',
  groupOnly: true,

  async execute({ sock, jid, from }) {
    if (!(await isGroupAdmin(sock, from, jid))) return sendText(sock, jid, 'Réservé aux admins.');
    if (!(await isBotAdmin(sock, jid))) return sendText(sock, jid, 'Je dois être admin pour supprimer des messages.');

    const keys = takeBotMessages(jid);
    let n = 0;
    for (const key of keys) {
      try {
        await sock.sendMessage(jid, { delete: key });
        n++;
      } catch (_) {}
    }
    await sendText(sock, jid, n
      ? `${n} message(s) du bot supprimé(s).`
      : 'Aucun message du bot en mémoire pour ce groupe.');
  },
};