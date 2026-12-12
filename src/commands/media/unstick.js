const { downloadMedia, getMediaType, getTargetMediaMsg, isAnimatedWebp, stickerToVideo, stickerToPng } = require('../../utils/mediaUtils');
const { sendText, sendImage, sendVideo }          = require('../../utils/messageUtils');

module.exports = {
  name: 'unstick',
  aliases: ['desticker', 'toimage', 'tovideo'],
  description: 'Convertit un sticker en image ou en vidéo (si animé)',
  category: 'media',

  async execute({ sock, jid, msg }) {
    const targetMsg = getTargetMediaMsg(msg);
    const mediaInfo = getMediaType(targetMsg);

    if (!mediaInfo || mediaInfo.type !== 'sticker') {
      return sendText(sock, jid, '⚠️ Répondez à un *sticker* pour le convertir en image.');
    }

    await sendText(sock, jid, '⏳ Conversion en cours...');

    try {
      const buffer = await downloadMedia(sock, msg);
      const animated = mediaInfo.isAnimated || isAnimatedWebp(buffer);

      if (animated) {
        const video = await stickerToVideo(buffer);
        if (video) {
          return sendVideo(sock, jid, video, '✅ Sticker animé converti en vidéo.');
        }
        // Repli : première image du sticker, en PNG
        return sendImage(sock, jid, await stickerToPng(buffer),
          '⚠️ Conversion vidéo impossible — voici la première image du sticker.');
      }

      // WhatsApp affiche mal un WebP envoyé comme photo : on le convertit en PNG
      await sendImage(sock, jid, await stickerToPng(buffer), '✅ Sticker converti.');
    } catch (err){
      const errMsg = err && (err.message || String(err));
      if (/empty media key|Cannot derive from empty media key/i.test(errMsg || '')) {
        return sendText(sock, jid,
          '❌ Impossible de convertir ce sticker.\n' +
          'Le sticker est peut-être trop ancien ou partiellement reçu. Renvoyez-le puis réessayez.'
        );
      }
      throw err;
    }
  },
};
