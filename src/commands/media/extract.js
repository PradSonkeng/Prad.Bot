'use strict';

const { downloadMedia, getMediaType, getTargetMediaMsg, stickerToPng } = require('../../utils/mediaUtils');
const { sendText, sendImage, sendAudio } = require('../../utils/messageUtils');
const { getCached } = require('../../handlers/viewOnceReact');
const logger = require('../../utils/logger');

/* Extraction des vues uniques (photo / vidéo / audio). */

function keyLength(k) {
  if (!k) return 0;
  if (typeof k === 'string') return k.length;
  if (k.length !== undefined) return k.length;
  return Object.keys(k).length;
}

function hasMediaKeys(raw) {
  return !!(raw && (raw.url || raw.directPath) && keyLength(raw.mediaKey) > 0);
}

// Baileys exige un champ "url" : on le reconstruit depuis directPath si besoin.
function fixUrl(raw) {
  if (raw && !raw.url && raw.directPath) {
    raw.url = 'https://mmg.whatsapp.net' + raw.directPath;
  }
}

// Description courte (sans données sensibles) pour diagnostiquer dans les logs Koyeb.
function describe(raw) {
  if (!raw) return null;
  return {
    url: !!raw.url,
    directPath: !!raw.directPath,
    mediaKeyLen: keyLength(raw.mediaKey),
    viewOnce: !!raw.viewOnce,
    mimetype: raw.mimetype,
  };
}

module.exports = {
  name: 'extract',
  aliases: ['save', 'extraire'],
  description: 'Extrait un média envoyé en vue unique (photo/vidéo/audio)',
  category: 'media',

  async execute({ sock, jid, msg, sessionId }) {
    const quoted = getTargetMediaMsg(msg);
    const quotedInfo = getMediaType(quoted);

    // Candidats : original en cache puis copie citée
    const candidates = [];
    if (quoted !== msg && quoted.key?.id) {
      const cached = getCached({ remoteJid: quoted.key.remoteJid, id: quoted.key.id },
        sessionId || sock.sessionId);
      const cachedInfo = cached && getMediaType(cached);
      if (cachedInfo) candidates.push({ src: 'cache', msg: cached, info: cachedInfo });
    }
    if (quotedInfo) candidates.push({ src: 'citation', msg: quoted, info: quotedInfo });

    if (!candidates.length) {
      return sendText(sock, jid, '⚠️ Répondez à un média (photo, vidéo, audio) en vue unique avec ||extract.');
    }

    logger.info({
      candidates: candidates.map(c => ({ src: c.src, type: c.info.type, ...describe(c.info.raw) })),
    }, 'extract: sources disponibles');

    const usable = candidates.filter(c => hasMediaKeys(c.info.raw));
    if (!usable.length) {
      return sendText(sock, jid,
        '❌ Cette vue unique n\'est plus récupérable : sa clé a été effacée.\n\n' +
        '👉 WhatsApp supprime la clé dès que la vue unique est *ouverte* sur le téléphone.\n' +
        'Pour l\'extraire : *ne l\'ouvrez pas*, répondez-y directement avec ||extract.'
      );
    }

    await sendText(sock, jid, '⏳ Extraction en cours...');

    let lastErr = null;
    for (const c of usable) {
      try {
        fixUrl(c.info.raw);
        const buffer = await downloadMedia(sock, c.msg, { resolved: true });
        if (!buffer || !buffer.length) throw new Error('média vide');
        const raw = c.info.raw;

        switch (c.info.type) {
          case 'image':
            return sendImage(sock, jid, buffer, '✅ Image extraite.');
          case 'video':
            return sock.sendMessage(jid, {
              video: buffer,
              mimetype: raw.mimetype || 'video/mp4',
              caption: '✅ Vidéo extraite.',
            });
          case 'audio':
            // Note vocale → renvoyée en note vocale
            return raw.ptt
              ? sock.sendMessage(jid, { audio: buffer, ptt: true, mimetype: raw.mimetype || 'audio/ogg; codecs=opus' })
              : sendAudio(sock, jid, buffer, false);
          case 'sticker':
            return sendImage(sock, jid, await stickerToPng(buffer), '✅ Sticker extrait.');
          case 'document':
            return sock.sendMessage(jid, {
              document: buffer,
              mimetype: raw.mimetype || 'application/octet-stream',
              fileName: raw.fileName || 'fichier',
            });
          default:
            return sendText(sock, jid, '❌ Type de média non supporté.');
        }
      } catch (err) {
        lastErr = err;
        logger.warn({ src: c.src, err: err && err.message }, 'extract: échec sur cette source');
      }
    }

    const errMsg = String(lastErr?.message || '');
    if (/empty media key|not a media message|re-upload media|status code 40[34]|410|404/i.test(errMsg)) {
      return sendText(sock, jid,
        '❌ Impossible d\'extraire ce média : il a expiré ou a déjà été ouvert.\n' +
        '👉 Répondez à la vue unique *avant de l\'ouvrir* avec ||extract.'
      );
    }
    throw lastErr;
  },
};
