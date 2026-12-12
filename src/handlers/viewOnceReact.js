'use strict';

/**
 * Extraction DISCRÈTE des vues uniques par réaction emoji (défaut ❇️).*/

const logger = require('../utils/logger');
const { downloadMedia, getMediaType } = require('../utils/mediaUtils');

// Emoji déclencheur (changeable via .env VIEW_ONCE_EMOJI)
const TRIGGER_EMOJI = process.env.VIEW_ONCE_EMOJI || '❇️';

const CACHE_MAX = 500;      // messages média ordinaires
const VO_CACHE_MAX = 300;   // vues uniques (cache séparé : jamais chassées par les autres médias)
const RESEND_WAIT_MS = 20000;

const messageCache = new Map();    // clé complète → message
const viewOnceCache = new Map();
const byId = new Map();            // session|id → clé complète (remoteJid peut différer : LID / PN)
const waiters = new Map();         // session|id → [resolve]
const recentlyHandled = new Map(); // anti-doublon des réactions

// Clé préfixée par la session : une session ne voit jamais le cache d'une autre
function cacheKey(key, sessionId) {
  if (!key) return null;
  return (sessionId || 'default') + '|' + (key.remoteJid || '') + '_' + (key.id || '');
}
function idKey(id, sessionId) {
  return (sessionId || 'default') + '|' + id;
}

function unwrapContent(m) {
  if (!m) return m;
  if (m.ephemeralMessage?.message) m = m.ephemeralMessage.message;
  return m.viewOnceMessage?.message ||
    m.viewOnceMessageV2?.message ||
    m.viewOnceMessageV2Extension?.message ||
    m;
}

function unwrapMessage(msg) {
  if (!msg?.message) return msg;
  return { ...msg, message: unwrapContent(msg.message) };
}

function isViewOnce(msg) {
  let m = msg?.message;
  if (!m) return !!msg?.key?.isViewOnce;
  if (m.ephemeralMessage?.message) m = m.ephemeralMessage.message;
  return !!(
    msg.key?.isViewOnce ||
    m.viewOnceMessage ||
    m.viewOnceMessageV2 ||
    m.viewOnceMessageV2Extension ||
    m.imageMessage?.viewOnce ||
    m.videoMessage?.viewOnce ||
    m.audioMessage?.viewOnce
  );
}

function keyLength(k) {
  if (!k) return 0;
  if (typeof k === 'string') return k.length;
  if (k.length !== undefined) return k.length;
  return Object.keys(k).length;
}

function hasMediaKeys(msg) {
  const info = getMediaType(unwrapMessage(msg));
  const raw = info && info.raw;
  return !!(raw && (raw.url || raw.directPath) && keyLength(raw.mediaKey) > 0);
}

function lruSet(map, k, v, max) {
  map.delete(k);
  map.set(k, v);
  if (map.size > max) map.delete(map.keys().next().value);
}

function putCache(msg, sessionId) {
  try {
    if (!msg?.key?.id || !msg.message) return;

    // Réveille une réaction qui attendait le renvoi de ce message par le téléphone
    // (même s'il ne contient pas de média : la réaction saura qu'il n'y a rien à faire)
    const ik = idKey(msg.key.id, sessionId);
    const w = waiters.get(ik);

    const content = unwrapContent(msg.message);
    const hasMedia = content && (
      content.imageMessage || content.videoMessage || content.audioMessage ||
      content.stickerMessage || content.documentMessage
    );
    if (hasMedia) {
      const k = cacheKey(msg.key, sessionId);
      if (isViewOnce(msg)) lruSet(viewOnceCache, k, msg, VO_CACHE_MAX);
      else lruSet(messageCache, k, msg, CACHE_MAX);
      lruSet(byId, ik, k, VO_CACHE_MAX + CACHE_MAX);
    }

    if (w) {
      waiters.delete(ik);
      w.forEach(fn => fn(msg));
    }
  } catch (_) {}
}

function getCached(key, sessionId) {
  if (!key) return null;
  const k = cacheKey(key, sessionId);
  let m = viewOnceCache.get(k) || messageCache.get(k);
  if (m) return m;
  // Même id mais remoteJid différent (adressage LID / numéro)
  const alt = key.id && byId.get(idKey(key.id, sessionId));
  if (alt) m = viewOnceCache.get(alt) || messageCache.get(alt);
  return m || null;
}

function waitForMessage(id, sessionId, ms) {
  return new Promise((resolve) => {
    const k = idKey(id, sessionId);
    let done = false;
    const fn = (msg) => { if (!done) { done = true; clearTimeout(t); resolve(msg); } };
    const t = setTimeout(() => {
      done = true;
      const l = waiters.get(k);
      if (l) {
        const rest = l.filter(x => x !== fn);
        if (rest.length) waiters.set(k, rest); else waiters.delete(k);
      }
      resolve(null);
    }, ms);
    waiters.set(k, [...(waiters.get(k) || []), fn]);
  });
}

function normalizeEmoji(text) {
  if (!text) return '';
  return String(text).replace(/️/g, '').trim();
}

function bareJid(jid) {
  return jid ? String(jid).replace(/:\d+@/, '@') : null;
}

/**
 * Destinataire privé = la personne qui a réagi.
 * reaction.key est la clé du message de réaction lui-même.
 */
function reactorPrivateJid(sock, reaction) {
  const rk = reaction.key || {};
  if (rk.fromMe) return bareJid(sock.user?.id);            // propriétaire → « Moi »
  if (rk.participant) return bareJid(rk.participantPn || rk.participant); // groupe
  return bareJid(rk.senderPn || rk.remoteJid);              // discussion privée
}

/**
 * Enregistre les listeners sur une socket (main ou user).
 */
function registerViewOnceReact(sock) {
  sock.ev.on('messages.upsert', ({ messages }) => {
    for (const msg of messages || []) putCache(msg, sock.sessionId);
  });

  // Baileys émet 'messages.reaction' pour chaque reactionMessage reçu
  // (ne pas écouter aussi messages.upsert : la réaction serait traitée 2 fois).
  sock.ev.on('messages.reaction', async (reactions) => {
    for (const item of reactions || []) {
      try {
        await handleReaction(sock, item);
      } catch (err) {
        logger.error({ err: err && err.message }, '[viewOnceReact] échec');
      }
    }
  });

  logger.debug('viewOnceReact: emoji déclencheur = ' + TRIGGER_EMOJI);
}

async function handleReaction(sock, item) {
  const target = item.key;          // message visé par la réaction
  const reaction = item.reaction || {};
  if (!target?.id) return;

  const emoji = normalizeEmoji(reaction.text);
  if (!emoji || emoji !== normalizeEmoji(TRIGGER_EMOJI)) return;

  const privateJid = reactorPrivateJid(sock, reaction);
  if (!privateJid) {
    logger.warn('[viewOnceReact] réacteur inconnu — ignoré');
    return;
  }

  const sessionId = sock.sessionId;
  const dedupKey = sessionId + '|' + target.id + '|' + privateJid;
  const last = recentlyHandled.get(dedupKey);
  if (last && Date.now() - last < 60000) return;
  recentlyHandled.set(dedupKey, Date.now());
  if (recentlyHandled.size > 200) recentlyHandled.delete(recentlyHandled.keys().next().value);

  let cached = getCached(target, sessionId);

  // Média absent / sans clé → on redemande le message au téléphone
  if ((!cached || !hasMediaKeys(cached)) && typeof sock.requestPlaceholderResend === 'function') {
    logger.info({ id: target.id, enCache: !!cached }, '[viewOnceReact] média absent — demande de renvoi au téléphone');
    const wait = waitForMessage(target.id, sessionId, RESEND_WAIT_MS);
    Promise.resolve(sock.requestPlaceholderResend({
      remoteJid: target.remoteJid,
      fromMe: !!target.fromMe,
      id: target.id,
      participant: target.participant,
    })).catch(e => logger.warn({ err: e && e.message }, '[viewOnceReact] renvoi refusé'));
    const resent = await wait;
    if (resent) cached = resent;
  }

  const unwrapped = cached && unwrapMessage(cached);
  const mediaInfo = unwrapped && getMediaType(unwrapped);

  if (!mediaInfo || !hasMediaKeys(cached)) {
    // Non bloquant, mais seul le réacteur est prévenu (en privé)
    logger.warn({
      id: target.id,
      enCache: !!cached,
      vueUnique: cached ? isViewOnce(cached) : null,
    }, '[viewOnceReact] média non récupérable');
    // Message renvoyé ou en cache mais pas une vue unique (texte, média normal) : on ignore
    if (cached && cached.message && !isViewOnce(cached)) return;
    await sock.sendMessage(privateJid, {
      text: '❌ Vue unique non récupérable : WhatsApp n\'a pas transmis le média ' +
        '(téléphone hors ligne, ou vue unique déjà ouverte).',
    });
    return;
  }

  // Uniquement les vues uniques (une réaction ❇️ sur un média normal ne fait rien)
  if (!isViewOnce(cached)) return;

  const buffer = await downloadMedia(sock, unwrapped, { resolved: true });
  if (!buffer || !buffer.length) throw new Error('média vide');

  const from = bareJid(target.participant || target.remoteJid || '').split('@')[0];
  const caption = '👁️ Vue unique de ' + from;
  const raw = mediaInfo.raw || {};

  switch (mediaInfo.type) {
    case 'image':
      await sock.sendMessage(privateJid, { image: buffer, caption });
      break;
    case 'video':
      await sock.sendMessage(privateJid, { video: buffer, caption, mimetype: raw.mimetype || 'video/mp4' });
      break;
    case 'audio':
      await sock.sendMessage(privateJid, {
        audio: buffer,
        ptt: !!raw.ptt,
        mimetype: raw.mimetype || (raw.ptt ? 'audio/ogg; codecs=opus' : 'audio/mpeg'),
      });
      break;
    default:
      return;
  }

  logger.info({ type: mediaInfo.type, to: privateJid.split('@')[1] }, '[viewOnceReact] vue unique envoyée en privé');
}

module.exports = {
  registerViewOnceReact,
  TRIGGER_EMOJI,
  putCache,
  getCached,
};
