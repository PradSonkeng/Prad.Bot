'use strict';

const { downloadMedia, getTargetMediaMsg, getMediaType } = require('../../utils/mediaUtils');
const { sendText } = require('../../utils/messageUtils');

module.exports = {
  name: 'pdf',
  aliases: ['topdf'],
  description: 'Convertir une image en PDF',
  category: 'tools',
  heavy: true,
  async execute({ sock, jid, msg }) {
    const targetMsg = getTargetMediaMsg(msg);
    const mediaInfo = getMediaType(targetMsg);
    if (!mediaInfo || mediaInfo.type !== 'image') {
      return sendText(sock, jid, 'Répondez à une *image* avec cette commande pour en faire un PDF.');
    }

    await sendText(sock, jid, '⏳ Conversion en PDF…');
    try {
      const { PDFDocument } = require('pdf-lib');
      const sharp = require('sharp');
      const buffer = await downloadMedia(sock, msg);
      const jpeg = await sharp(buffer).rotate().jpeg({ quality: 85 }).toBuffer();
      const meta = await sharp(jpeg).metadata();
      const pdf = await PDFDocument.create();
      const img = await pdf.embedJpg(jpeg);
      const width = meta.width || img.width;
      const height = meta.height || img.height;
      const page = pdf.addPage([width, height]);
      page.drawImage(img, { x: 0, y: 0, width, height });
      const out = Buffer.from(await pdf.save());
      await sock.sendMessage(jid, {
        document: out,
        mimetype: 'application/pdf',
        fileName: 'image.pdf',
      });
    } catch (err) {
      const missing = /Cannot find module 'pdf-lib'/i.test((err && err.message) || '');
      await sendText(
        sock,
        jid,
        missing
          ? 'Module manquant. Lance npm install pdf-lib puis redémarre le bot.'
          : 'Conversion PDF impossible.'
      );
    }
  },
};