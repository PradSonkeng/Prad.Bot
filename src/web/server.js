'use strict';

/**
 * Serveur web : pages de connexion (main / user), panneau admin, API.
 *
 * Accès :
 *  - public       : /, /user, /commandes, /admin (pages), /logo, /health, /status (sans QR)
 *  - session user : /user/*  → jeton propriétaire (en-tête x-session-token)
 *  - admin        : /admin/api/* → ADMIN_SECRET (en-tête x-admin-secret)
 *    → relier / réinitialiser la session PRINCIPALE est réservé à l'admin.
 */

const path = require('path');
const express = require('express');
const botConfig = require('../config/config');
const { bot } = botConfig;
const logger = require('../utils/logger');
const { isDBConnected } = require('../database/connection');
const runner = require('../handlers/commandRunner');
const { MAIN_SESSION_ID } = require('../sessions/SessionManager');
const pages = require('./pages');
const registry = require('../commands/index');
const {
  requireAdmin, requireUserToken, rateLimit, securityHeaders, adminSecretStrength,
} = require('./security');

const MAX_USER_SESSIONS = parseInt(process.env.MAX_USER_SESSIONS, 10) || 20;
const MEMORY_LIMIT_MB = parseInt(process.env.MEMORY_LIMIT_MB, 10) || 512;

// Les pages ne changent qu'au redémarrage (commandes, config) : rendues une fois.
let pageCache = null;
function page(name) {
  if (!pageCache) {
    pageCache = {
      main: pages.connectPage('main'),
      user: pages.connectPage('user'),
      admin: pages.adminPage(),
      commands: pages.commandsPage(),
    };
  }
  return pageCache[name];
}

function startWebServer(manager) {
  const app = express();
  const PORT = process.env.PORT || 3000;

  app.disable('x-powered-by');
  app.set('trust proxy', parseInt(process.env.TRUST_PROXY || '1', 10)); // Koyeb = 1 proxy
  app.use(securityHeaders);
  app.use(express.json({ limit: '10kb' }));

  const userAuth = requireUserToken(manager);

  // ── Pages ────────────────────────────────────────────────────────────────
  app.get('/logo', (req, res) => {
    res.set('Cache-Control', 'public, max-age=86400');
    res.sendFile(path.join(__dirname, '..', 'utils', 'LogoBot.JPEG'));
  });
  app.get('/', (req, res) => res.type('html').send(page('main')));
  app.get('/user', (req, res) => res.type('html').send(page('user')));
  app.get('/admin', (req, res) => res.type('html').send(page('admin')));
  app.get('/commandes', (req, res) => res.type('html').send(page('commands')));

  // ── Public ───────────────────────────────────────────────────────────────
  app.get('/health', (req, res) => {
    const s = manager.get(MAIN_SESSION_ID);
    res.json({
      status: 'ok',
      mainConnected: !!(s && s.status === 'connected'),
      db: isDBConnected(),
      uptime: Math.round(process.uptime()),
    });
  });

  // État public de la session principale (jamais de QR ni de code ici)
  app.get('/status', (req, res) => {
    const s = manager.publicStatus(MAIN_SESSION_ID, { includeAuth: false });
    res.json({
      mode: 'main',
      connected: !!(s && s.connected),
      status: s ? s.status : 'init',
      phone: s && s.connected ? s.phone : null,
      botName: bot.name,
      version: bot.version,
    });
  });

  // ── Sessions user ────────────────────────────────────────────────────────
  app.post('/user/create',
    rateLimit({ name: 'create', windowMs: 10 * 60 * 1000, max: 3, message: 'Trop de nouvelles connexions depuis votre réseau. Réessayez dans 10 minutes.' }),
    async (req, res) => {
      const out = await manager.createUserSession();
      res.json(out);
    });

  app.post('/user/resume',
    rateLimit({ name: 'resume', windowMs: 10 * 60 * 1000, max: 30 }),
    async (req, res) => {
      const sessionId = String((req.body && req.body.sessionId) || '');
      if (!sessionId) return res.status(400).json({ error: 'sessionId requis' });
      const info = await manager.resumeSession(sessionId, String(req.get('x-session-token') || ''));
      res.json(info);
    });

  app.get('/user/status/:sessionId', userAuth, (req, res) => {
    const s = manager.publicStatus(req.sessionId);
    if (!s) return res.status(404).json({ error: 'Session introuvable' });
    res.json(s);
  });

  app.post('/user/wake',
    rateLimit({ name: 'wake', windowMs: 10 * 60 * 1000, max: 10 }),
    userAuth,
    async (req, res) => res.json(await manager.wake(req.sessionId)));

  app.post('/user/pairing',
    rateLimit({ name: 'pairing', windowMs: 10 * 60 * 1000, max: 5, message: 'Trop de demandes de code. Réessayez dans 10 minutes.' }),
    userAuth,
    async (req, res) => {
      const code = await manager.requestPairingCode(req.sessionId, req.body && req.body.phone);
      res.json({ code });
    });

  app.post('/user/remove', userAuth, async (req, res) => {
    await manager.removeSession(req.sessionId);
    res.json({ ok: true });
  });

  // ── Admin ────────────────────────────────────────────────────────────────
  const admin = express.Router();
  admin.use(requireAdmin);

  admin.get('/main/status', (req, res) => res.json(manager.publicStatus(MAIN_SESSION_ID)));
  admin.post('/main/wake', async (req, res) => res.json(await manager.wake(MAIN_SESSION_ID)));
  admin.post('/main/reset', async (req, res) => {
    await manager.resetMainSession();
    res.json({ ok: true });
  });
  admin.post('/main/pairing', async (req, res) => {
    const code = await manager.requestPairingCode(MAIN_SESSION_ID, req.body && req.body.phone);
    res.json({ code });
  });

  admin.get('/sessions', async (req, res) => {
    const list = await manager.getAllDetailed();
    res.json({ sessions: list, total: list.length });
  });

  admin.post('/session/active', async (req, res) => {
    const { sessionId, active } = req.body || {};
    if (!sessionId) return res.status(400).json({ error: 'sessionId requis' });
    res.json(await manager.setSessionActive(String(sessionId), !!active));
  });

  admin.post('/session/remove', async (req, res) => {
    const { sessionId } = req.body || {};
    if (!sessionId) return res.status(400).json({ error: 'sessionId requis' });
    await manager.removeSession(String(sessionId));
    res.json({ ok: true });
  });

  admin.get('/stats', async (req, res) => {
    const list = await manager.getAllDetailed();
    const users = list.filter(s => s.type === 'user');
    const mem = process.memoryUsage();
    res.json({
      totalSessions: list.length,
      userSessions: users.length,
      mainConnected: !!(list.find(s => s.type === 'main') || {}).connected,
      usersConnected: users.filter(s => s.connected).length,
      usersActive: users.filter(s => s.active).length,
      usersRegistered: users.filter(s => s.registered).length,
      totalCommands: users.reduce((a, s) => a + (s.stats.commandCount || 0), 0),
      commands: runner.stats(),
      memoryMb: Math.round(mem.rss / 1024 / 1024),
      db: isDBConnected(),
    });
  });

  // État du serveur pour le panneau admin (pas de requête Mongo)
  admin.get('/system', (req, res) => {
    const mem = process.memoryUsage();
    const mb = (b) => Math.round(b / 1024 / 1024);
    res.json({
      bot: { name: bot.name, version: bot.version, prefix: bot.prefix },
      node: process.version,
      platform: process.platform + ' ' + process.arch,
      uptime: Math.round(process.uptime()),
      memory: { rssMb: mb(mem.rss), heapUsedMb: mb(mem.heapUsed), heapTotalMb: mb(mem.heapTotal), limitMb: MEMORY_LIMIT_MB },
      db: isDBConnected(),
      adminSecret: adminSecretStrength(),
      runner: runner.stats(),
      maxUserSessions: MAX_USER_SESSIONS,
      rateLimit: { max: botConfig.rateLimit.max, windowMs: botConfig.rateLimit.window },
      commands: registry.list().filter(c => !c.hidden).map(c => ({ name: c.name, aliases: c.aliases || [], category: c.category })),
    });
  });

  app.use('/admin/api', admin);

  // ── 404 + erreurs ────────────────────────────────────────────────────────
  app.use((req, res) => res.status(404).json({ error: 'Introuvable' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'Requête trop volumineuse' });
    if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON invalide' });
    const status = (err && err.status >= 400 && err.status < 600) ? err.status : 500;
    if (status >= 500 && !(err && err.name === 'SessionError')) {
      logger.error('[WEB] ' + req.method + ' ' + req.path + ' : ' + (err && err.stack || err));
      return res.status(500).json({ error: 'Erreur interne' });
    }
    res.status(status).json({ error: err.message });
  });

  const server = app.listen(PORT, () => {
    logger.info('Serveur web sur le port ' + PORT + ' — / (bot), /user (utilisateurs), /admin');
  });
  server.keepAliveTimeout = 65 * 1000;
  server.headersTimeout = 66 * 1000;

  // Auto-ping pour éviter la mise en veille de l'hébergeur (si APP_URL défini)
  const APP_URL = (process.env.APP_URL || '').replace(/\/+$/, '');
  if (APP_URL) {
    const t = setInterval(() => {
      require('axios').get(APP_URL + '/health', { timeout: 10000 }).catch(() => {});
    }, 14 * 60 * 1000);
    t.unref();
  }

  return server;
}

module.exports = { startWebServer };
