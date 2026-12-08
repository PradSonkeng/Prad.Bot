'use strict';

const { isGroupAdmin, isBotAdmin } = require('../../middlewares/adminCheck');
const { sendText } = require('../../utils/messageUtils');
const Group = require('../../database/models/Group');

module.exports = {
  name: 'goodbye',
  aliases: ['aurevoir', 'leave'],
  description: 'Activer ou désactiver le message d\'au revoir',
  category: 'admin',
  groupOnly: true,

  async execute({ sock, jid, from, args }) {
    if (!(await isGroupAdmin(sock, from, jid))) return sendText(sock, jid, 'Réservé aux admins.');
    if (!(await isBotAdmin(sock, jid))) return sendText(sock, jid, 'Je dois être admin.');

    const group = await Group.findOne({ groupId: jid }).lean();
    const current = !!group?.settings?.goodbye;
    const arg = (args[0] || '').toLowerCase();
    const next = arg === 'on' || arg === 'oui' ? true
      : arg === 'off' || arg === 'non' ? false
      : !current;

    await Group.findOneAndUpdate(
      { groupId: jid },
      { $set: { 'settings.goodbye': next, updatedAt: Date.now() } },
      { upsert: true }
    );

    await sendText(sock, jid, next
      ? 'Au revoir activé. Un message sera envoyé quand quelqu\'un quitte le groupe.'
      : 'Au revoir désactivé.');
  },
};