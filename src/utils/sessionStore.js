'use strict';

/**
 * Stockage MongoDB des sessions WhatsApp (auth Baileys + métadonnées).
 *
 * Optimisé pour MongoDB Atlas M0 (gratuit) :
 *  - creds dans Session.creds, une clé Signal = un document SessionKey
 *    → plus de réécriture complète d'un gros document à chaque message ;
 *  - écritures regroupées (debounce ~1 s) et envoyées en bulkWrite ;
 *  - en cas d'erreur Mongo, les écritures sont gardées et retentées ;
 *  - lectures à la demande (Baileys met déjà en cache via makeCacheableSignalKeyStore) ;
 *  - migration automatique de l'ancien format (Session.data).
 */

const crypto = require('crypto');
const { proto, initAuthCreds, BufferJSON } = require('@whiskeysockets/baileys');
const Session    = require('../database/models/Session');
const SessionKey = require('../database/models/SessionKey');
const logger     = require('./logger');

const FLUSH_DELAY_MS = 1000;
const RETRY_DELAY_MS = 5000;
const BULK_CHUNK     = 500;

// Catégories de clés Baileys connues (pour migrer l'ancien format "<type>-<id>")
const KNOWN_KEY_TYPES = [
  'app-state-sync-version',
  'app-state-sync-key',
  'sender-key-memory',
  'sender-key',
  'pre-key',
  'session',
  'lid-mapping',
  'device-list',
  'tctoken',
].sort((a, b) => b.length - a.length);

function stringify(value) {
  return JSON.stringify(value, BufferJSON.replacer);
}

function parse(str) {
  return JSON.parse(str, BufferJSON.reviver);
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

/**
 * Un compte est réellement lié quand WhatsApp a renvoyé `me` + `account`
 * (pair-success). NB : Baileys 6.7 ne passe jamais `creds.registered` à true.
 */
function isLinkedCreds(creds) {
  return !!(creds && creds.me && creds.me.id && creds.account);
}

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/**
 * Migre une session de l'ancien format (Session.data = { creds, keys }) vers le nouveau.
 * Retourne les creds désérialisées.
 */
async function migrateLegacy(sessionId, data) {
  const parsed = JSON.parse(JSON.stringify(data), BufferJSON.reviver);
  const keys = parsed.keys || {};
  const ops = [];

  for (const fullKey of Object.keys(keys)) {
    const type = KNOWN_KEY_TYPES.find(t => fullKey.startsWith(t + '-'));
    if (!type) {
      logger.warn(`[${sessionId}] migration : clé ignorée (type inconnu) ${fullKey.slice(0, 40)}`);
      continue;
    }
    const id = fullKey.slice(type.length + 1);
    ops.push({
      updateOne: {
        filter: { sessionId, type, id },
        update: { $set: { value: stringify(keys[fullKey]) } },
        upsert: true,
      },
    });
  }

  for (const part of chunk(ops, BULK_CHUNK)) {
    await SessionKey.bulkWrite(part, { ordered: false });
  }

  await Session.updateOne(
    { sessionId },
    {
      $set: { creds: stringify(parsed.creds), registered: isLinkedCreds(parsed.creds), updatedAt: new Date() },
      $unset: { data: 1 },
    }
  );

  logger.info(`[${sessionId}] Migration ancien format → ${ops.length} clés`);
  return parsed.creds;
}

/**
 * Auth state Baileys pour une session.
 * L'objet retourné doit être réutilisé entre les reconnexions du même process
 * (les creds en mémoire font foi, Mongo est la copie persistante).
 *
 * @param {string} sessionId
 * @param {'main'|'user'} type
 */
async function useMongoAuthState(sessionId, type) {
  const doc = await Session.findOne({ sessionId }).select('creds data registered').lean();

  let creds = null;
  if (doc?.creds) {
    creds = parse(doc.creds);
    logger.info(`[${sessionId}] Session chargée depuis MongoDB`);
  } else if (doc?.data?.creds) {
    creds = await migrateLegacy(sessionId, doc.data);
  }

  if (!creds) {
    creds = initAuthCreds();
    logger.info(`[${sessionId}] Nouvelle session (non liée)`);
  }

  if (!doc) {
    await Session.updateOne(
      { sessionId },
      { $setOnInsert: { sessionId, type, registered: false, createdAt: new Date() } },
      { upsert: true }
    );
  }

  // ── Écritures différées ────────────────────────────────────────────────────
  const pending = new Map();   // "type\u0000id" → { type, id, value: string|null }
  let credsDirty = false;
  let timer = null;
  let chain = Promise.resolve();
  let disposed = false;

  function schedule(delay) {
    if (disposed || timer) return;
    timer = setTimeout(() => {
      timer = null;
      flush().catch(() => {});
    }, delay);
    if (timer.unref) timer.unref();
  }

  async function doFlush() {
    if (disposed) return;
    if (!pending.size && !credsDirty) return;

    const batch = Array.from(pending.values());
    pending.clear();
    const writeCreds = credsDirty;
    credsDirty = false;

    try {
      if (batch.length) {
        const ops = batch.map(item => item.value === null
          ? { deleteOne: { filter: { sessionId, type: item.type, id: item.id } } }
          : {
              updateOne: {
                filter: { sessionId, type: item.type, id: item.id },
                update: { $set: { value: item.value } },
                upsert: true,
              },
            });
        for (const part of chunk(ops, BULK_CHUNK)) {
          await SessionKey.bulkWrite(part, { ordered: false });
        }
      }
      if (writeCreds) {
        await Session.updateOne(
          { sessionId },
          {
            $set: {
              creds: stringify(creds),
              registered: isLinkedCreds(creds),
              updatedAt: new Date(),
            },
            $setOnInsert: { type, createdAt: new Date() },
          },
          { upsert: true }
        );
      }
    } catch (err) {
      // Remet en file sans écraser des valeurs plus récentes
      for (const item of batch) {
        const k = item.type + '\u0000' + item.id;
        if (!pending.has(k)) pending.set(k, item);
      }
      if (writeCreds) credsDirty = true;
      logger.error(`[${sessionId}] écriture auth échouée (retry ${RETRY_DELAY_MS / 1000}s) : ${err.message}`);
      schedule(RETRY_DELAY_MS);
    }
  }

  function flush() {
    if (timer) { clearTimeout(timer); timer = null; }
    chain = chain.then(doFlush, doFlush);
    return chain;
  }

  const state = {
    creds,
    keys: {
      get: async (keyType, ids) => {
        const result = {};
        const missing = [];

        for (const id of ids) {
          const p = pending.get(keyType + '\u0000' + id);
          if (p) {
            if (p.value !== null) result[id] = parse(p.value);
          } else {
            missing.push(id);
          }
        }

        if (missing.length) {
          const docs = await SessionKey
            .find({ sessionId, type: keyType, id: { $in: missing } })
            .select('id value')
            .lean();
          for (const d of docs) result[d.id] = parse(d.value);
        }

        if (keyType === 'app-state-sync-key') {
          for (const id of Object.keys(result)) {
            result[id] = proto.Message.AppStateSyncKeyData.fromObject(result[id]);
          }
        }
        return result;
      },

      set: async (data) => {
        if (disposed) return;
        for (const keyType of Object.keys(data)) {
          for (const id of Object.keys(data[keyType])) {
            const value = data[keyType][id];
            pending.set(keyType + '\u0000' + id, {
              type: keyType,
              id,
              value: value ? stringify(value) : null,
            });
          }
        }
        schedule(FLUSH_DELAY_MS);
      },
    },
  };

  return {
    state,
    /** À brancher sur sock.ev 'creds.update' */
    saveCreds: async () => {
      if (disposed) return;
      credsDirty = true;
      schedule(FLUSH_DELAY_MS);
    },
    /** Force l'écriture immédiate (connexion ouverte, arrêt du process…) */
    flush,
    /** Coupe toute écriture future (avant suppression/réinitialisation) */
    dispose() {
      disposed = true;
      if (timer) { clearTimeout(timer); timer = null; }
      pending.clear();
      credsDirty = false;
    },
    isRegistered: () => isLinkedCreds(state.creds),
  };
}

/** Supprime complètement une session (doc + clés). */
async function deleteSession(sessionId) {
  try {
    await Promise.all([
      Session.deleteOne({ sessionId }),
      SessionKey.deleteMany({ sessionId }),
    ]);
    logger.info(`[${sessionId}] Session supprimée`);
  } catch (err) {
    logger.error(`[${sessionId}] deleteSession error: ` + err.message);
    throw err;
  }
}

/** Efface les identifiants WhatsApp mais garde la fiche (stats, type…). */
async function resetSessionAuth(sessionId) {
  await Promise.all([
    SessionKey.deleteMany({ sessionId }),
    Session.updateOne(
      { sessionId },
      { $set: { creds: null, registered: false, updatedAt: new Date() }, $unset: { data: 1 } }
    ),
  ]);
  logger.info(`[${sessionId}] Identifiants effacés`);
}

async function hasSession(sessionId) {
  const doc = await Session.findOne({ sessionId }).select('_id').lean();
  return !!doc;
}

async function listSessions(filter = {}) {
  return Session.find(filter).select('-data -creds -tokenHash').lean();
}

async function updateSessionMeta(sessionId, meta) {
  await Session.updateOne(
    { sessionId },
    { $set: { ...meta, updatedAt: new Date() } }
  );
}

async function getSession(sessionId) {
  return Session.findOne({ sessionId }).select('-data -creds').lean();
}

async function createSessionDoc(sessionId, type, extra = {}) {
  await Session.updateOne(
    { sessionId },
    { $setOnInsert: { sessionId, type, registered: false, createdAt: new Date(), ...extra } },
    { upsert: true }
  );
}

// ── Statistiques de commandes (agrégées en mémoire, écrites toutes les 30 s) ──
const statsBuffer = new Map(); // sessionId → { count, byName: Map, last, lastAt }
let statsTimer = null;

function recordCommand(sessionId, commandName) {
  let s = statsBuffer.get(sessionId);
  if (!s) {
    s = { count: 0, byName: new Map(), last: null, lastAt: null };
    statsBuffer.set(sessionId, s);
  }
  s.count++;
  s.byName.set(commandName, (s.byName.get(commandName) || 0) + 1);
  s.last = commandName;
  s.lastAt = new Date();

  if (!statsTimer) {
    statsTimer = setTimeout(() => { statsTimer = null; flushStats().catch(() => {}); }, 30000);
    if (statsTimer.unref) statsTimer.unref();
  }
}

async function flushStats() {
  if (!statsBuffer.size) return;
  const entries = Array.from(statsBuffer.entries());
  statsBuffer.clear();

  const ops = entries.map(([sessionId, s]) => {
    const inc = { 'stats.commandCount': s.count };
    for (const [name, n] of s.byName) inc['stats.commandsByName.' + name] = n;
    return {
      updateOne: {
        filter: { sessionId },
        update: {
          $inc: inc,
          $set: { lastSeen: s.lastAt, 'stats.lastCommand': s.last, 'stats.lastCommandAt': s.lastAt },
        },
      },
    };
  });

  try {
    await Session.bulkWrite(ops, { ordered: false });
  } catch (err) {
    logger.warn('[stats] écriture échouée : ' + err.message);
  }
}

module.exports = {
  useMongoAuthState,
  deleteSession,
  resetSessionAuth,
  hasSession,
  listSessions,
  updateSessionMeta,
  getSession,
  createSessionDoc,
  hashToken,
  isLinkedCreds,
  recordCommand,
  flushStats,
};
