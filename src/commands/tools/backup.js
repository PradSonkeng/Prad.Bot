'use strict';

const { sendText } = require('../../utils/messageUtils');

module.exports = {
  name: 'backup',
  aliases: ['sauvegarde', 'export'],
  description: 'Sauvegarder les réglages du bot (groupes)',
  category: 'tools',
  ownerOnly: true,
  cooldown: 30,
  timeout: 60,

  async execute({ sock, jid }) {
    try {
      const Group = require('../../database/models/Group');
      const groups = await Group.find({}).lean();
      const payload = {
        exportedAt: new Date().toISOString(),
        bot: process.env.BOT_NAME || 'Prad$Bot',
        groups: groups.map((g) => ({
          groupId: g.groupId,
          name: g.name,
          muted: g.muted,
          settings: g.settings || {},
          updatedAt: g.updatedAt,
        })),
      };
      const body = Buffer.from(JSON.stringify(payload, null, 2));
      const name = `prad-backup-${Date.now()}.json`;
      await sock.sendMessage(jid, {
        document: body,
        mimetype: 'application/json',
        fileName: name,
        caption: `${groups.length} groupe(s). Sessions WhatsApp exclues (secrets).`,
      });
    } catch (err) {
      await sendText(sock, jid, 'Sauvegarde impossible : ' + (err.message || 'erreur').slice(0, 160));
    }
  },
};