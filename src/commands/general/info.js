'use strict';

const { bot } = require('../../config/config');
const { sendText } = require('../../utils/messageUtils');

module.exports = {
  name: 'info',
  aliases: [],
  description: 'Infos sur le bot et le créateur',
  category: 'general',

  async execute({ sock, jid }) {
    const text =
      `🤖 *${bot.name}* v${bot.version}\n\n` +
      `Bot WhatsApp multi-sessions (Baileys + MongoDB).\n\n` +
      `👨‍💻 *Créateur*\n` +
      `• Prad (PradSonkeng)\n` +
      `• GitHub : https://github.com/PradSonkeng/Prad.Bot\n` +
      `• WhatsApp : https://wa.me/237658130830\n\n` +
      `📌 Préfixe : \`${bot.prefix}\`\n` +
      `Tape \`${bot.prefix}help\` pour la liste des commandes.`;

    await sendText(sock, jid, text);
  },
};