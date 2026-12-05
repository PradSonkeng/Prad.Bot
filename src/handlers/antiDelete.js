'use strict';

const logger = require('../utils/logger');

const CACHE_MAX = 300;          // messages gardés par session
const deletedBySession = new Map(); // sessionId → Map(jid → infos du dernier message supprimé)
const cacheBySession   = new Map(); // sessionId → Map(messageId → infos)

function getMap(root, sessionId) {
  let m = root.get(sessionId);
  if (!m) { m = new Map(); root.set(sessionId, m); }
  return m;
}

/** Contenu réel (déballe vue unique, éphémère, etc.) */
function unwrap(message) {
  let m = message;
  for (let i = 0; i < 4 && m; i++) {
    const inner = m.ephemeralMessage?.message
      || m.viewOnceMessage?.message
      || m.viewOnceMessageV2?.message
      || m.viewOnceMessageV2Extension?.message
      || m.documentWithCaptionMessage?.message;
    if (!inner) break;
    m = inner;
  }
  return m || {};
}

const MEDIA_LABELS = {
  imageMessage: '📷 Photo',
  videoMessage: '🎥 Vidéo',
  audioMessage: '🎤 Audio',
  stickerMessage: '🧩 Sticker',
  documentMessage: '📄 Document',
  contactMessage: '👤 Contact',
  locationMessage: '📍 Localisation',
};

function describe(message) {
  const m = unwrap(message);
  const text = m.conversation
    || m.extendedTextMessage?.text
    || m.imageMessage?.caption
    || m.videoMessage?.caption
    || m.documentMessage?.caption
    || '';
  const mediaKey = Object.keys(MEDIA_LABELS).find(k => m[k]);
  return { text, media: mediaKey ? MEDIA_LABELS[mediaKey] : null };
}

function remember(sessionId, msg) {
  const id = msg.key?.id;
  if (!id || !msg.message) return;
  const m = msg.message;
  if (m.protocolMessage || m.reactionMessage) return;

  const { text, media } = describe(m);
  if (!text && !media) return;

  const cache = getMap(cacheBySession, sessionId);
  cache.set(id, {
    text,
    media,
    sender: msg.key.fromMe ? 'moi' : (msg.key.participant || msg.key.remoteJid),
    fromMe: !!msg.key.fromMe,
    time: Number(msg.messageTimestamp || Date.now() / 1000) * 1000,
  });
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
}

function markDeleted(sessionId, jid, id) {
  const cached = getMap(cacheBySession, sessionId).get(id);
  if (!cached) {
    logger.debug(`[${sessionId}] [ANTI-DELETE] message ${id} supprimé mais absent du cache`);
    return;
  }
  getMap(deletedBySession, sessionId).set(jid, { ...cached, deletedAt: Date.now() });
  logger.info(`[${sessionId}] [ANTI-DELETE] message supprimé récupéré dans ${jid}`);
}

/**
 * @param {import('@whiskeysockets/baileys').WASocket} sock
 * @param {string} sessionId
 * @param {() => boolean} [isCurrent] faux si ce socket est périmé (reconnexion)
 */
function registerAntiDelete(sock, sessionId, isCurrent = () => true) {
  sock.ev.on('messages.upsert', ({ messages }) => {
    if (!isCurrent()) return;
    for (const msg of messages || []) {
      try {
        const proto = msg.message?.protocolMessage;
        // REVOKE = 0 (suppression pour tout le monde)
        if (proto && (proto.type === 0 || proto.type === 'REVOKE') && proto.key?.id) {
          markDeleted(sessionId, msg.key.remoteJid, proto.key.id);
          continue;
        }
        remember(sessionId, msg);
      } catch (err) {
        logger.warn(`[${sessionId}] [ANTI-DELETE] ${err.message}`);
      }
    }
  });

  // Selon la version de Baileys, la suppression arrive aussi en messages.update
  sock.ev.on('messages.update', (updates) => {
    if (!isCurrent()) return;
    for (const { key, update } of updates || []) {
      if (key?.id && update && update.message === null) {
        markDeleted(sessionId, key.remoteJid, key.id);
      }
    }
  });
}

/** Dernier message supprimé de ce chat pour cette session (ou null). */
function getDeleted(sessionId, jid) {
  return deletedBySession.get(sessionId)?.get(jid) || null;
}

/** À appeler quand une session est supprimée. */
function clearSession(sessionId) {
  deletedBySession.delete(sessionId);
  cacheBySession.delete(sessionId);
}

module.exports = { registerAntiDelete, getDeleted, clearSession };
