'use strict';

const QRCode = require('qrcode');
const { sendText } = require('../../utils/messageUtils');

module.exports = {
  name: 'qrcode',
  aliases: ['qr'],
  description: 'Générer un QR Code',
  category: 'tools',
  async execute({ sock, jid, args, prefix }) {
    const text = args.join(' ').trim();
    if (!text) return sendText(sock, jid, `Usage : ${prefix}qrcode <texte ou lien>`);
    if (text.length > 800) return sendText(sock, jid, 'Texte trop long (800 caractères max).');

    try {
      const buf = await QRCode.toBuffer(text, {
        type: 'png',
        width: 512,
        margin: 2,
        errorCorrectionLevel: 'M',
      });
      await sock.sendMessage(jid, { image: buf, caption: text.slice(0, 200) });
    } catch (_) {
      await sendText(sock, jid, 'Impossible de générer ce QR code.');
    }
  },
};