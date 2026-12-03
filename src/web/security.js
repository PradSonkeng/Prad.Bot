'use strict';

const crypto = require('crypto');
const NodeCache = require('node-cache');
const logger = require('../utils/logger');

const ADMIN_SECRET = (process.env.ADMIN_SECRET || '').trim();
const hits = new NodeCache({ checkperiod: 60, useClones: false, maxKeys: 50000 });

function sha256(s) {
  return crypto.createHash('sha256').update(String(s)).digest();
}

/** Comparaison à temps constant (pas de fuite de longueur ni de préfixe). */
function safeCompare(a, b) {
  return crypto.timingSafeEqual(sha256(a), sha256(b));
}

function clientIp(req) {
  return req.ip || (req.socket && req.socket.remoteAddress) || 'unknown';
}

/**
 * Limiteur simple par IP (mémoire).
 * @param {{ name: string, windowMs: number, max: number, message?: string }} opts
 */
function rateLimit({ name, windowMs, max, message }) {
  return function (req, res, next) {
    const key = name + ':' + clientIp(req);
    const entry = hits.get(key);
    const now = Date.now();
    if (entry && entry.reset > now) {
      if (entry.count >= max) {
        res.set('Retry-After', String(Math.ceil((entry.reset - now) / 1000)));
        return res.status(429).json({ error: message || 'Trop de requêtes, réessayez plus tard.' });
      }
      entry.count++;
    } else {
      try { hits.set(key, { count: 1, reset: now + windowMs }, Math.ceil(windowMs / 1000)); } catch (_) {}
    }
    next();
  };
}

/** Compte les échecs d'authentification admin par IP (anti brute-force). */
const ADMIN_FAIL_MAX = 10;
const ADMIN_FAIL_WINDOW_MS = 15 * 60 * 1000;

function adminBlocked(ip) {
  const e = hits.get('adminfail:' + ip);
  return !!(e && e.reset > Date.now() && e.count >= ADMIN_FAIL_MAX);
}

function adminFailed(ip) {
  const key = 'adminfail:' + ip;
  const e = hits.get(key);
  const now = Date.now();
  if (e && e.reset > now) e.count++;
  else try { hits.set(key, { count: 1, reset: now + ADMIN_FAIL_WINDOW_MS }, ADMIN_FAIL_WINDOW_MS / 1000); } catch (_) {}
}

/**
 * Protège une route par ADMIN_SECRET (en-tête x-admin-secret uniquement :
 * jamais dans l'URL, qui finit dans les logs des proxys).
 */
function requireAdmin(req, res, next) {
  if (!ADMIN_SECRET) {
    return res.status(503).json({ error: 'ADMIN_SECRET non configuré côté serveur' });
  }
  const ip = clientIp(req);
  if (adminBlocked(ip)) {
    return res.status(429).json({ error: 'Trop de tentatives. Réessayez dans 15 minutes.' });
  }
  const key = String(req.get('x-admin-secret') || '');
  if (!key || !safeCompare(key, ADMIN_SECRET)) {
    adminFailed(ip);
    logger.warn('[ADMIN] accès refusé depuis ' + ip + ' ' + req.method + ' ' + req.path);
    return res.status(401).json({ error: 'Accès refusé' });
  }
  next();
}

/**
 * Protège une route de session user : sessionId (params ou body) + jeton
 * propriétaire dans l'en-tête x-session-token.
 */
function requireUserToken(manager) {
  return async function (req, res, next) {
    try {
      const sessionId = String((req.params && req.params.sessionId) || (req.body && req.body.sessionId) || '');
      const token = String(req.get('x-session-token') || '');
      if (!sessionId) return res.status(400).json({ error: 'sessionId requis' });
      const ok = await manager.verifyUserToken(sessionId, token);
      if (!ok) return res.status(403).json({ error: 'Accès refusé' });
      req.sessionId = sessionId;
      next();
    } catch (err) {
      next(err);
    }
  };
}

/** En-têtes de sécurité HTTP. */
function securityHeaders(req, res, next) {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy':
      "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; " +
      "script-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  });
  if (req.path.startsWith('/admin') || req.path.startsWith('/user') || req.path.startsWith('/status')) {
    res.set('Cache-Control', 'no-store');
  }
  next();
}

function adminSecretStrength() {
  if (!ADMIN_SECRET) return 'absent';
  if (ADMIN_SECRET.length < 16 || /^change-moi/i.test(ADMIN_SECRET)) return 'faible';
  return 'ok';
}

module.exports = {
  requireAdmin,
  requireUserToken,
  rateLimit,
  securityHeaders,
  adminSecretStrength,
  clientIp,
};
