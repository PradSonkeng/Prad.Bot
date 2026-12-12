'use strict';
const { sendText } = require('../../utils/messageUtils');
const { getDeleted } = require('../../handlers/antiDelete');

module.exports = {
    name: 'reset',
    aliases: ['aintidelete', 'recall'],
    description: 'Affiche le dernier message supprimé dans le chat',
    category: 'general',

    async execute({ sock, jid, sessionId }) {
        const saved = getDeleted(sessionId, jid);
        if (!saved) {
            return sendText(sock, jid,
                'Aucun message supprimé trouvé pour ce chat.\n' +
                '_Seuls les messages reçus depuis le dernier démarrage du bot sont récupérables._');
        }

        const { text, media, sender, time } = saved;
        const date = new Date(time).toLocaleTimeString('fr-FR', { timeZone: 'Africa/Douala' });
        const author = sender === 'moi' ? 'vous' : '@' + sender.split('@')[0];
        const mentions = sender === 'moi' ? [] : [sender];
        const content = [media, text].filter(Boolean).join(' — ') || '(message non textuel)';

        await sock.sendMessage(jid, {
            text:
                `🗑️ *Message supprimé détecté*\n\n` +
                `👤 *Auteur :* ${author}\n` +
                `🕐 *Heure :* ${date}\n` +
                `💬 *Message :* ${content}`,
            mentions,
        });
    },
};
