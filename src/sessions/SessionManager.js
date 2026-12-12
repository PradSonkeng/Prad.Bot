'use strict';

/**
 * Gère plusieurs connexions WhatsApp en parallèle :
 *  - 1 session principale (numéro du bot)
 *  - N sessions utilisateurs (WhatsApp perso + commandes du bot)
 *
 * Robustesse :
 *  - opérations sérialisées par session (pas de double démarrage / course entre reconnexions) ;
 *  - "génération" par socket : les événements d'un ancien socket sont ignorés ;
 *  - reconnexion avec backoff exponentiel + jitter, conflit 440 avec backoff long ;
 *  - session non liée : quelques cycles de QR puis mise en veille ("idle") au lieu de boucler
 *    à l'infini ; réveil à la demande (page web) ;
 *  - déconnexion WhatsApp (401/403/411, badSession répété) : identifiants effacés proprement ;
 *  - watchdog des connexions bloquées, nettoyage des sessions abandonnées ;
 *  - arrêt propre (flush des écritures, sockets fermés sans logout).
 */

const crypto = require('crypto');
const NodeCache = require('node-cache');
const qrcode = require('qrcode');
const {
  default: makeWASocket,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
} = require('@whiskeysockets/baileys');

const store = require('../utils/sessionStore');
const groupCache = require('../utils/groupCache');
const logger = require('../utils/logger');
const { handleMessage } = require('../handlers/messageHandler');
const { registerEventHandlers } = require('../handlers/eventHandler');
const { registerViewOnceReact } = require('../handlers/viewOnceReact');
const antiDelete = require('../handlers/antiDelete');

const MAIN_SESSION_ID = process.env.SESSION_ID || 'prad-bot-main';

function envInt(name, def) {
  const v = parseInt(process.env[name], 10);
  return Number.isFinite(v) && v >= 0 ? v : def;
}

const CFG = {
  maxUserSessions:        envInt('MAX_USER_SESSIONS', 20),
  maxPendingUserSessions: envInt('MAX_PENDING_USER_SESSIONS', 5),
  maxQrCycles:            Math.max(1, envInt('MAX_QR_CYCLES', 2)), // ~3,5 min par cycle
  pendingUserTtlMs:       envInt('PENDING_SESSION_TTL_MIN', 15) * 60 * 1000,
  inactivityDays:         envInt('SESSION_INACTIVITY_DAYS', 30),
  backoffBaseMs:          3000,
  backoffMaxMs:           5 * 60 * 1000,
  conflictBaseMs:         30 * 1000,
  conflictMaxMs:          10 * 60 * 1000,
  connectingTimeoutMs:    150 * 1000,
  restoreStaggerMs:       1500,
  maxPairingPerWindow:    3,
  pairingWindowMs:        10 * 60 * 1000,
};

const ACTIVE_STATUSES = new Set(['connecting', 'qr', 'pairing', 'connected', 'reconnecting']);

/** Logger silencieux compatible Baileys */
function silentLogger() {
  const noop = function () {};
  const l = { level: 'silent', trace: noop, debug: noop, info: noop, warn: noop, error: noop, fatal: noop };
  l.child = function () { return l; };
  return l;
}
const BAILEYS_LOGGER = silentLogger();

class SessionError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'SessionError';
    this.status = status || 400;
  }
}

function backoff(attempt, base, max) {
  const exp = Math.min(max, base * Math.pow(2, Math.max(0, attempt - 1)));
  return Math.round(exp * (0.8 + Math.random() * 0.4)); // ±20 % de jitter
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch (_) {
    return false;
  }
}

class SessionManager {
  constructor() {
    this.sessions = new Map();
    this.version = undefined;
    this.shuttingDown = false;
    this._housekeepingTimers = [];
  }

  // ══════════════════════════════════════════════════════════════════════════
  // Démarrage
  // ══════════════════════════════════════════════════════════════════════════

  async init() {
    try {
      const { version } = await fetchLatestBaileysVersion();
      this.version = version;
      logger.info('Baileys WA version ' + version.join('.'));
    } catch (err) {
      logger.warn('Version WhatsApp non récupérée, version par défaut de Baileys : ' + err.message);
    }

    // Session principale
    const main = this._entry(MAIN_SESSION_ID, 'main');
    await this._withLock(main, () => this._open(main));

    // Nettoyage des fiches user jamais liées et abandonnées
    try {
      const Session = require('../database/models/Session');
      const old = new Date(Date.now() - CFG.pendingUserTtlMs);
      const orphans = await Session.find({
        type: 'user', creds: null, data: { $exists: false }, createdAt: { $lt: old },
      }).select('sessionId').lean();
      for (const o of orphans) await store.deleteSession(o.sessionId).catch(() => {});
      if (orphans.length) logger.info('[INIT] ' + orphans.length + ' fiche(s) user abandonnée(s) supprimée(s)');
    } catch (err) {
      logger.warn('[INIT] nettoyage orphelins : ' + err.message);
    }

    // Restauration des sessions user liées (échelonnée pour ménager le CPU)
    const Session = require('../database/models/Session');
    const docs = await Session.find({
      type: 'user',
      active: { $ne: false },
      $or: [{ creds: { $ne: null } }, { 'data.creds': { $exists: true } }],
    }).select('sessionId phone createdAt').sort({ lastSeen: -1 }).lean();

    let restored = 0;
    for (const doc of docs) {
      if (this.shuttingDown) break;
      if (doc.sessionId === MAIN_SESSION_ID) continue;
      if (restored >= CFG.maxUserSessions) {
        logger.warn('[INIT] MAX_USER_SESSIONS atteint (' + CFG.maxUserSessions + ') — sessions restantes non démarrées');
        break;
      }
      const entry = this._entry(doc.sessionId, 'user');
      try {
        await this._withLock(entry, async () => {
          entry.auth = await store.useMongoAuthState(entry.id, 'user');
          if (!entry.auth.isRegistered()) {
            // jamais liée : on ne relance pas un QR que personne ne regarde
            entry.auth.dispose();
            this.sessions.delete(entry.id);
            if (!doc.createdAt || Date.now() - new Date(doc.createdAt).getTime() > CFG.pendingUserTtlMs) {
              await store.deleteSession(entry.id).catch(() => {});
            }
            return;
          }
          logger.info('Restauration session user : ' + entry.id + ' (' + (doc.phone || '?') + ')');
          await this._open(entry);
          restored++;
        });
      } catch (err) {
        logger.error('[INIT] restauration ' + doc.sessionId + ' : ' + err.message);
      }
      await sleep(CFG.restoreStaggerMs);
    }

    this._startHousekeeping();
    logger.info('[SessionManager] prêt — ' + restored + ' session(s) user restaurée(s)');
  }

  // ══════════════════════════════════════════════════════════════════════════
  // Interne : entrées, verrous, sockets
  // ══════════════════════════════════════════════════════════════════════════

  _entry(id, type) {
    let entry = this.sessions.get(id);
    if (!entry) {
      entry = {
        id,
        type,
        status: 'init',
        statusSince: Date.now(),
        createdAt: Date.now(),
        sock: null,
        auth: null,
        gen: 0,
        qr: null,
        pairingCode: null,
        pairingPhone: null,
        pairingRequests: [],
        phone: null,
        pushName: null,
        lastError: null,
        attempts: 0,
        conflicts: 0,
        badSessions: 0,
        qrCycles: 0,
        restartTimer: null,
        nextRetryAt: null,
        tokenHash: undefined,
        lock: Promise.resolve(),
        msgStore: new Map(),
        retryCache: new NodeCache({ stdTTL: 600, useClones: false }),
      };
      this.sessions.set(id, entry);
    }
    return entry;
  }

  /** Exécute fn en exclusion mutuelle pour cette session. */
  _withLock(entry, fn) {
    const run = entry.lock.then(() => fn());
    entry.lock = run.catch(() => {});
    return run;
  }

  _setStatus(entry, status) {
    if (entry.status !== status) {
      entry.status = status;
      entry.statusSince = Date.now();
    }
  }

  _clearTimer(entry) {
    if (entry.restartTimer) {
      clearTimeout(entry.restartTimer);
      entry.restartTimer = null;
    }
    entry.nextRetryAt = null;
  }

  _closeSocket(entry) {
    const sock = entry.sock;
    entry.sock = null;
    entry.gen++; // invalide tous les callbacks de l'ancien socket
    if (!sock) return;
    try { sock.ev.removeAllListeners(); } catch (_) {}
    try { sock.end(undefined); } catch (_) {}
  }

  _schedule(entry, delay, why) {
    if (this.shuttingDown) return;
    this._clearTimer(entry);
    entry.nextRetryAt = Date.now() + delay;
    logger.info('[' + entry.id + '] reconnexion dans ' + Math.round(delay / 1000) + ' s (' + why + ')');
    entry.restartTimer = setTimeout(() => {
      entry.restartTimer = null;
      entry.nextRetryAt = null;
      if (!this.sessions.has(entry.id)) return;
      this._withLock(entry, () => this._open(entry)).catch(err => {
        logger.error('[' + entry.id + '] redémarrage : ' + err.message);
      });
    }, delay);
  }

  _remember(entry, msg) {
    if (!msg?.key?.id || !msg.message) return;
    entry.msgStore.set(msg.key.id, msg.message);
    if (entry.msgStore.size > 200) {
      entry.msgStore.delete(entry.msgStore.keys().next().value);
    }
  }

  /**
   * Ouvre (ou rouvre) le socket d'une session. Appelé sous verrou.
   */
  async _open(entry) {
    if (this.shuttingDown) return;
    this._clearTimer(entry);
    this._closeSocket(entry);
    const gen = entry.gen;

    this._setStatus(entry, 'connecting');
    entry.qr = null;
    entry.pairingCode = null;

    try {
      if (!entry.auth) entry.auth = await store.useMongoAuthState(entry.id, entry.type);
      if (entry.gen !== gen || this.shuttingDown) return;
      const auth = entry.auth;

      const sock = makeWASocket({
        version: this.version,
        auth: {
          creds: auth.state.creds,
          keys: makeCacheableSignalKeyStore(auth.state.keys, BAILEYS_LOGGER),
        },
        logger: BAILEYS_LOGGER,
        browser: ['Ubuntu', 'Chrome', '22.04.4'],
        markOnlineOnConnect: entry.type === 'main',
        syncFullHistory: false,
        shouldSyncHistoryMessage: () => false,  // pas d'historique → RAM/CPU/Mongo épargnés
        generateHighQualityLinkPreview: false,
        qrTimeout: 60000,
        connectTimeoutMs: 60000,
        defaultQueryTimeoutMs: 60000,
        keepAliveIntervalMs: 25000,
        retryRequestDelayMs: 400,
        msgRetryCounterCache: entry.retryCache,
        cachedGroupMetadata: async (jid) => groupCache.peekGroupMetadata(entry.id, jid),
        getMessage: async (key) => entry.msgStore.get(key.id),
      });

      entry.sock = sock;
      sock.sessionId = entry.id;
      sock.sessionType = entry.type;

      sock.ev.on('creds.update', () => {
        if (entry.gen === gen) auth.saveCreds();
      });

      sock.ev.on('connection.update', (update) => {
        if (entry.gen !== gen) return;
        if (update.connection === 'close') {
          // Fermeture traitée sous verrou : pas de course avec un réveil / reset manuel
          this._withLock(entry, () => {
            if (entry.gen !== gen) return;
            return this._onClose(entry, update.lastDisconnect);
          }).catch(err => logger.error('[' + entry.id + '] close : ' + err.message));
          return;
        }
        this._onConnectionUpdate(entry, gen, update).catch(err => {
          logger.error('[' + entry.id + '] connection.update : ' + err.message);
        });
      });

      if (entry.type === 'main') registerEventHandlers(sock);
      registerViewOnceReact(sock);
      antiDelete.registerAntiDelete(sock, entry.id, () => entry.gen === gen);

      sock.ev.on('messages.upsert', (payload) => {
        if (entry.gen !== gen) return;
        for (const msg of payload.messages || []) {
          if (msg.key?.fromMe) this._remember(entry, msg);
        }
        if (payload.type !== 'notify') return;
        for (const msg of payload.messages || []) {
          handleMessage(sock, msg).catch(err => {
            logger.error('[' + entry.id + '] message : ' + err.message);
          });
        }
      });

      sock.ev.on('groups.update', (updates) => {
        for (const u of updates || []) groupCache.invalidateGroup(sock, u.id);
      });
      sock.ev.on('group-participants.update', ({ id }) => {
        groupCache.invalidateGroup(sock, id);
      });
    } catch (err) {
      if (entry.gen !== gen) return;
      entry.attempts++;
      this._setStatus(entry, 'error');
      entry.lastError = err.message;
      logger.error('[' + entry.id + '] ouverture impossible : ' + err.message);
      this._schedule(entry, backoff(entry.attempts, CFG.backoffBaseMs, CFG.backoffMaxMs), 'erreur ouverture');
    }
  }

  async _onConnectionUpdate(entry, gen, update) {
    const { connection, qr } = update;

    if (qr) {
      const dataUrl = await qrcode.toDataURL(qr, { width: 300, margin: 2 });
      if (entry.gen !== gen) return;
      const first = !entry.qr && entry.status !== 'qr';
      entry.qr = dataUrl;
      if (entry.status !== 'pairing') this._setStatus(entry, 'qr');
      if (first) logger.info('[' + entry.id + '] QR prêt (cycle ' + (entry.qrCycles + 1) + '/' + CFG.maxQrCycles + ')');
    }

    if (connection === 'open') {
      const sock = entry.sock;
      entry.attempts = 0;
      entry.conflicts = 0;
      entry.badSessions = 0;
      entry.qrCycles = 0;
      entry.qr = null;
      entry.pairingCode = null;
      entry.pairingPhone = null;
      entry.lastError = null;
      this._setStatus(entry, 'connected');

      const user = sock && sock.user;
      entry.phone = user && user.id ? user.id.split(':')[0].split('@')[0] : null;
      entry.pushName = (user && (user.name || user.verifiedName)) || null;

      if (entry.auth) {
        // creds toujours persistées immédiatement à la connexion (1 écriture)
        await entry.auth.saveCreds();
        await entry.auth.flush();
      }
      if (entry.gen !== gen) return;
      await store.updateSessionMeta(entry.id, {
        registered: true,
        phone: entry.phone,
        pushName: entry.pushName,
        type: entry.type,
        active: true,
        lastSeen: new Date(),
      }).catch(err => logger.warn('[' + entry.id + '] meta : ' + err.message));

      logger.info('[' + entry.id + '] CONNECTÉ' + (entry.phone ? ' (' + entry.phone + ')' : ''));
      console.log('✅ Session ' + entry.id + ' CONNECTÉE' + (entry.phone ? ' — ' + entry.phone : ''));
    }
  }

  async _onClose(entry, lastDisconnect) {
    const err = lastDisconnect && lastDisconnect.error;
    const code = (err && err.output && err.output.statusCode) || null;
    const reason = (err && err.message) || 'Unknown';
    const linked = !!(entry.auth && entry.auth.isRegistered());
    const wasPairing = entry.status === 'pairing';

    entry.qr = null;
    this._closeSocket(entry);
    if (this.shuttingDown) return;

    logger.warn('[' + entry.id + '] Fermé — ' + code + ' | ' + reason);

    // Redémarrage demandé par WhatsApp (juste après un scan / pairing)
    if (code === DisconnectReason.restartRequired) {
      this._setStatus(entry, 'reconnecting');
      return this._schedule(entry, 1000, 'redémarrage requis');
    }

    // Compte délié, banni ou incompatible
    if (code === DisconnectReason.loggedOut || code === DisconnectReason.forbidden ||
        code === DisconnectReason.multideviceMismatch) {
      return this._handleLoggedOut(entry, code + ' ' + reason);
    }

    // Une autre connexion utilise la même session
    if (code === DisconnectReason.connectionReplaced || /conflict/i.test(reason)) {
      entry.conflicts++;
      const delay = backoff(entry.conflicts, CFG.conflictBaseMs, CFG.conflictMaxMs);
      this._setStatus(entry, 'conflict');
      entry.lastError = 'Conflit 440 : une autre connexion utilise cette session (autre instance du bot ?).';
      return this._schedule(entry, delay, 'conflit #' + entry.conflicts);
    }

    // Session corrompue : on retente, puis on considère le compte délié
    if (code === DisconnectReason.badSession) {
      entry.badSessions++;
      if (entry.badSessions >= 3) return this._handleLoggedOut(entry, 'session corrompue (500)');
    }

    // Jamais lié : le QR / code n'a pas été utilisé
    if (!linked) {
      entry.qrCycles++;
      if (wasPairing) {
        return this._goIdle(entry, 'Le code de pairing a expiré. Demandez-en un nouveau.');
      }
      if (entry.qrCycles >= CFG.maxQrCycles) {
        return this._goIdle(entry, 'QR expiré sans scan. Cliquez sur « Générer un QR » pour recommencer.');
      }
      this._setStatus(entry, 'reconnecting');
      return this._schedule(entry, 2000, 'nouveau QR');
    }

    // Session liée : coupure réseau / serveur → backoff exponentiel
    entry.attempts++;
    entry.lastError = code + ' ' + reason;
    this._setStatus(entry, 'reconnecting');
    this._schedule(entry, backoff(entry.attempts, CFG.backoffBaseMs, CFG.backoffMaxMs), 'tentative ' + entry.attempts);
  }

  _goIdle(entry, message) {
    this._clearTimer(entry);
    this._closeSocket(entry);
    entry.qr = null;
    entry.pairingCode = null;
    entry.pairingPhone = null;
    entry.qrCycles = 0;
    entry.lastError = message;
    this._setStatus(entry, 'idle');
    logger.info('[' + entry.id + '] en veille : ' + message);
  }

  async _handleLoggedOut(entry, why) {
    this._clearTimer(entry);
    this._closeSocket(entry);
    if (entry.auth) { entry.auth.dispose(); entry.auth = null; }
    entry.qr = null;
    entry.pairingCode = null;
    groupCache.clearSession(entry.id);

    if (entry.type === 'main') {
      await store.resetSessionAuth(entry.id).catch(err => logger.error('[' + entry.id + '] reset : ' + err.message));
      entry.phone = null;
      this._setStatus(entry, 'logged_out');
      entry.lastError = 'Le bot a été déconnecté de WhatsApp (' + why + '). Reliez-le depuis la page principale.';
      logger.error('[' + entry.id + '] DÉCONNECTÉ de WhatsApp : ' + why);
    } else {
      this.sessions.delete(entry.id);
      antiDelete.clearSession(entry.id);
      await store.deleteSession(entry.id).catch(() => {});
      logger.warn('[' + entry.id + '] session user déliée par WhatsApp (' + why + ') — supprimée');
    }
  }

  async _waitFor(entry, predicate, timeoutMs) {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      if (predicate(entry)) return true;
      await sleep(250);
    }
    return predicate(entry);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // Maintenance périodique
  // ══════════════════════════════════════════════════════════════════════════

  _startHousekeeping() {
    // Watchdog + sessions en attente abandonnées : toutes les minutes
    const t1 = setInterval(() => {
      const now = Date.now();
      for (const entry of Array.from(this.sessions.values())) {
        // Connexion bloquée
        if (entry.status === 'connecting' && now - entry.statusSince > CFG.connectingTimeoutMs) {
          logger.warn('[' + entry.id + '] connexion bloquée — relance');
          entry.attempts++;
          this._withLock(entry, () => this._open(entry)).catch(() => {});
          continue;
        }
        // Session user jamais liée et abandonnée
        if (entry.type === 'user' && !(entry.auth && entry.auth.isRegistered()) &&
            !ACTIVE_STATUSES.has(entry.status) && now - entry.statusSince > CFG.pendingUserTtlMs) {
          logger.info('[' + entry.id + '] session user non liée abandonnée — suppression');
          this.removeSession(entry.id).catch(() => {});
        }
      }
    }, 60 * 1000);

    // Sessions user inactives (non connectées depuis N jours) : toutes les 6 h
    const runCleanup = async () => {
      if (!CFG.inactivityDays) return;
      try {
        const limit = new Date(Date.now() - CFG.inactivityDays * 24 * 3600 * 1000);
        const docs = await store.listSessions({ type: 'user', lastSeen: { $lt: limit } });
        for (const d of docs) {
          const mem = this.sessions.get(d.sessionId);
          if (mem && mem.status === 'connected') {
            store.updateSessionMeta(d.sessionId, { lastSeen: new Date() }).catch(() => {});
            continue;
          }
          logger.info('[CLEANUP] session inactive ' + d.sessionId + ' (> ' + CFG.inactivityDays + ' j) — suppression');
          await this.removeSession(d.sessionId).catch(() => {});
        }
      } catch (err) {
        logger.error('[CLEANUP] ' + err.message);
      }
    };
    const t2 = setInterval(runCleanup, 6 * 3600 * 1000);
    const t3 = setTimeout(runCleanup, 2 * 60 * 1000);

    this._housekeepingTimers.push(t1, t2, t3);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // API publique
  // ══════════════════════════════════════════════════════════════════════════

  getMainSessionId() {
    return MAIN_SESSION_ID;
  }

  get(sessionId) {
    return this.sessions.get(sessionId) || null;
  }

  /** Vue sûre d'une session (pour l'API web). */
  publicStatus(sessionId, { includeAuth = true } = {}) {
    const e = this.sessions.get(sessionId);
    if (!e) return null;
    return {
      sessionId: e.id,
      type: e.type,
      status: e.status,
      connected: e.status === 'connected',
      qr: includeAuth ? e.qr : null,
      pairingCode: includeAuth ? e.pairingCode : null,
      phone: e.phone,
      lastError: e.lastError,
      nextRetryAt: e.nextRetryAt,
    };
  }

  getAll() {
    return Array.from(this.sessions.keys()).map(id => this.publicStatus(id, { includeAuth: false }));
  }

  /** Relance une session en veille / en erreur / déconnectée. */
  async wake(sessionId) {
    const entry = this.sessions.get(sessionId);
    if (!entry) throw new SessionError('Session introuvable', 404);
    if (ACTIVE_STATUSES.has(entry.status)) return this.publicStatus(sessionId);
    entry.qrCycles = 0;
    entry.lastError = null;
    await this._withLock(entry, () => this._open(entry));
    return this.publicStatus(sessionId);
  }

  async resetMainSession() {
    const entry = this._entry(MAIN_SESSION_ID, 'main');
    await this._withLock(entry, async () => {
      this._clearTimer(entry);
      this._closeSocket(entry);
      if (entry.auth) { entry.auth.dispose(); entry.auth = null; }
      await store.resetSessionAuth(MAIN_SESSION_ID);
      entry.phone = null;
      entry.qrCycles = 0;
      entry.attempts = 0;
      entry.conflicts = 0;
      entry.lastError = null;
      await this._open(entry);
    });
  }

  /** Crée une session user. Retourne { sessionId, token } (le jeton n'est montré qu'une fois). */
  async createUserSession() {
    if (this.shuttingDown) throw new SessionError('Serveur en cours d\'arrêt', 503);

    const pending = Array.from(this.sessions.values()).filter(e =>
      e.type === 'user' && !(e.auth && e.auth.isRegistered()) && ACTIVE_STATUSES.has(e.status));
    if (pending.length >= CFG.maxPendingUserSessions) {
      throw new SessionError('Trop de connexions en attente. Réessayez dans quelques minutes.', 429);
    }

    const Session = require('../database/models/Session');
    const total = await Session.countDocuments({ type: 'user' });
    if (total >= CFG.maxUserSessions) {
      throw new SessionError('Capacité maximale atteinte (' + CFG.maxUserSessions + ' sessions).', 503);
    }

    const sessionId = 'user-' + crypto.randomBytes(9).toString('base64url');
    const token = crypto.randomBytes(24).toString('base64url');
    const tokenHash = store.hashToken(token);

    await store.createSessionDoc(sessionId, 'user', { tokenHash });
    const entry = this._entry(sessionId, 'user');
    entry.tokenHash = tokenHash;
    await this._withLock(entry, () => this._open(entry));
    return { sessionId, token };
  }

  /**
   * Vérifie le jeton propriétaire d'une session user.
   * @returns {Promise<boolean>}
   */
  async verifyUserToken(sessionId, token) {
    if (!sessionId || !token || sessionId === MAIN_SESSION_ID) return false;
    let hash = this.sessions.get(sessionId)?.tokenHash;
    if (hash === undefined) {
      const doc = await store.getSession(sessionId);
      if (!doc || doc.type !== 'user') return false;
      hash = doc.tokenHash || null;
      const e = this.sessions.get(sessionId);
      if (e) e.tokenHash = hash;
    }
    if (!hash) return false;
    return safeEqualHex(hash, store.hashToken(token));
  }

  /**
   * Reprend une session user (refresh navigateur).
   * Sessions créées avant les jetons : la première reprise "réclame" la session
   * et reçoit un jeton (retourné une seule fois).
   */
  async resumeSession(sessionId, token) {
    if (!sessionId || sessionId === MAIN_SESSION_ID) throw new SessionError('Session invalide', 400);

    const doc = await store.getSession(sessionId);
    if (!doc || doc.type !== 'user') throw new SessionError('Session introuvable', 404);
    if (doc.active === false) throw new SessionError('Session désactivée par l\'administrateur', 403);

    let issuedToken = null;
    if (!doc.tokenHash) {
      issuedToken = crypto.randomBytes(24).toString('base64url');
      const tokenHash = store.hashToken(issuedToken);
      await store.updateSessionMeta(sessionId, { tokenHash });
      const e = this.sessions.get(sessionId);
      if (e) e.tokenHash = tokenHash;
    } else if (!safeEqualHex(doc.tokenHash, store.hashToken(token || ''))) {
      throw new SessionError('Accès refusé', 403);
    }

    let entry = this.sessions.get(sessionId);
    if (!entry) {
      entry = this._entry(sessionId, 'user');
      entry.tokenHash = doc.tokenHash || store.hashToken(issuedToken);
      await this._withLock(entry, () => this._open(entry));
    }

    const status = this.publicStatus(sessionId);
    if (issuedToken) status.token = issuedToken;
    return status;
  }

  async requestPairingCode(sessionId, phone) {
    const entry = this.sessions.get(sessionId);
    if (!entry) throw new SessionError('Session introuvable', 404);
    if (entry.status === 'connected' || (entry.auth && entry.auth.isRegistered())) {
      throw new SessionError('Déjà connecté', 409);
    }

    const digits = String(phone || '').replace(/\D/g, '');
    if (digits.length < 8 || digits.length > 15) throw new SessionError('Numéro invalide', 400);

    // Même numéro, code encore valide → on renvoie le même code
    if (entry.status === 'pairing' && entry.pairingPhone === digits && entry.pairingCode) {
      return entry.pairingCode;
    }

    const now = Date.now();
    entry.pairingRequests = entry.pairingRequests.filter(t => now - t < CFG.pairingWindowMs);
    if (entry.pairingRequests.length >= CFG.maxPairingPerWindow) {
      throw new SessionError('Trop de demandes de code. Patientez quelques minutes.', 429);
    }

    if (!ACTIVE_STATUSES.has(entry.status)) await this.wake(sessionId);

    const ready = await this._waitFor(entry, e => e.status === 'qr' && !!e.sock, 25000);
    if (!ready) throw new SessionError('Session pas prête, réessayez dans quelques secondes', 503);

    entry.pairingRequests.push(now);
    const code = await entry.sock.requestPairingCode(digits);
    entry.pairingCode = code;
    entry.pairingPhone = digits;
    this._setStatus(entry, 'pairing');
    logger.info('[' + entry.id + '] code de pairing généré');
    return code;
  }

  async removeSession(sessionId) {
    if (sessionId === MAIN_SESSION_ID) throw new SessionError('Impossible de supprimer la session principale', 403);
    const entry = this.sessions.get(sessionId);
    if (entry) {
      await this._withLock(entry, async () => {
        this._clearTimer(entry);
        this._closeSocket(entry);
        if (entry.auth) { entry.auth.dispose(); entry.auth = null; }
      });
      this.sessions.delete(sessionId);
    }
    groupCache.clearSession(sessionId);
    antiDelete.clearSession(sessionId);
    await store.deleteSession(sessionId);
  }

  async setSessionActive(sessionId, active) {
    if (sessionId === MAIN_SESSION_ID) throw new SessionError('Impossible de désactiver la session principale', 403);
    const doc = await store.getSession(sessionId);
    if (!doc) throw new SessionError('Session introuvable', 404);

    await store.updateSessionMeta(sessionId, { active: !!active });

    if (!active) {
      const entry = this.sessions.get(sessionId);
      if (entry) {
        await this._withLock(entry, async () => {
          this._clearTimer(entry);
          this._closeSocket(entry);
          if (entry.auth) { await entry.auth.flush(); entry.auth.dispose(); entry.auth = null; }
        });
        this.sessions.delete(sessionId);
      }
      return { sessionId, active: false };
    }

    const entry = this._entry(sessionId, 'user');
    entry.tokenHash = doc.tokenHash || null;
    if (!ACTIVE_STATUSES.has(entry.status)) {
      await this._withLock(entry, () => this._open(entry));
    }
    return { sessionId, active: true };
  }

  /** Liste enrichie (mémoire + Mongo) pour le panneau admin. */
  async getAllDetailed() {
    const docs = await store.listSessions({});
    const result = [];
    const seen = new Set();

    for (const doc of docs) {
      seen.add(doc.sessionId);
      const mem = this.sessions.get(doc.sessionId);
      const byName = doc.stats && doc.stats.commandsByName;
      result.push({
        sessionId:  doc.sessionId,
        type:       doc.type || 'user',
        phone:      doc.phone || (mem && mem.phone) || null,
        pushName:   doc.pushName || null,
        registered: !!doc.registered,
        active:     doc.active !== false,
        status:     mem ? mem.status : (doc.active === false ? 'disabled' : 'offline'),
        connected:  !!(mem && mem.status === 'connected'),
        lastError:  mem ? (mem.lastError || null) : null,
        createdAt:  doc.createdAt || null,
        updatedAt:  doc.updatedAt || null,
        lastSeen:   doc.lastSeen || null,
        stats: {
          commandCount:   (doc.stats && doc.stats.commandCount) || 0,
          messageCount:   (doc.stats && doc.stats.messageCount) || 0,
          lastCommand:    (doc.stats && doc.stats.lastCommand) || null,
          lastCommandAt:  (doc.stats && doc.stats.lastCommandAt) || null,
          commandsByName: byName ? (byName instanceof Map ? Object.fromEntries(byName) : byName) : {},
        },
      });
    }

    for (const [id, s] of this.sessions) {
      if (seen.has(id)) continue;
      result.push({
        sessionId: id, type: s.type, phone: s.phone || null, pushName: null,
        registered: s.status === 'connected', active: true, status: s.status,
        connected: s.status === 'connected', lastError: s.lastError || null,
        createdAt: null, updatedAt: null, lastSeen: null,
        stats: { commandCount: 0, messageCount: 0, lastCommand: null, lastCommandAt: null, commandsByName: {} },
      });
    }

    return result.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'main' ? -1 : 1;
      return (b.lastSeen ? new Date(b.lastSeen).getTime() : 0) - (a.lastSeen ? new Date(a.lastSeen).getTime() : 0);
    });
  }

  /**
   * Ferme tous les sockets SANS déconnecter les comptes (creds conservées)
   * et écrit les données en attente.
   */
  async stopAll() {
    for (const t of this._housekeepingTimers) { clearInterval(t); clearTimeout(t); }
    this._housekeepingTimers = [];
    const entries = Array.from(this.sessions.values());
    await Promise.all(entries.map(entry => {
      this._clearTimer(entry);
      this._closeSocket(entry);
      this._setStatus(entry, 'stopped');
      return entry.auth ? entry.auth.flush().catch(() => {}) : null;
    }));
    await store.flushStats().catch(() => {});
  }

  async shutdown() {
    this.shuttingDown = true;
    await this.stopAll();
  }
}

module.exports = { SessionManager, SessionError, MAIN_SESSION_ID, CFG };
