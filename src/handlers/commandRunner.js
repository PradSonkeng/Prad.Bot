'use strict';

/**
 * Exécution isolée des commandes.
 *
 * Objectif : une commande (existante ou future) ne doit JAMAIS pouvoir
 * faire tomber le bot ni ralentir les sessions WhatsApp :
 *  - erreurs synchrones et asynchrones capturées ;
 *  - limite de concurrence globale, par session, et pour les commandes lourdes
 *    (ffmpeg, yt-dlp… : 512 Mo de RAM sur Koyeb gratuit) ;
 *  - file d'attente bornée (au-delà : "bot occupé") ;
 *  - délai max : l'utilisateur est prévenu, la place est libérée au double du délai ;
 *  - cooldown par utilisateur et par commande ;
 *  - contrôles déclaratifs (groupOnly, privateOnly, ownerOnly).
 */

const logger = require('../utils/logger');
const { bot } = require('../config/config');
const { recordCommand } = require('../utils/sessionStore');

function envInt(name, def) {
  const v = parseInt(process.env[name], 10);
  return Number.isFinite(v) && v > 0 ? v : def;
}

const LIMITS = {
  global:       envInt('CMD_MAX_CONCURRENT', 4),
  heavy:        envInt('CMD_MAX_HEAVY', 1),
  perSession:   envInt('CMD_MAX_PER_SESSION', 2),
  maxQueue:     envInt('CMD_MAX_QUEUE', 30),
  timeoutMs:    60 * 1000,
  heavyTimeout: 180 * 1000,
  heavyCooldown: 5,
};

class Semaphore {
  constructor(max) {
    this.max = max;
    this.active = 0;
    this.waiters = [];
  }
  acquire() {
    if (this.active < this.max) {
      this.active++;
      return Promise.resolve();
    }
    return new Promise(resolve => this.waiters.push(resolve));
  }
  release() {
    const next = this.waiters.shift();
    if (next) next();
    else this.active = Math.max(0, this.active - 1);
  }
  get queued() {
    return this.waiters.length;
  }
}

const globalSem = new Semaphore(LIMITS.global);
const heavySem  = new Semaphore(LIMITS.heavy);
const sessionSems = new Map();
let queued = 0;

const cooldowns = new Map(); // "session|from|cmd" → timestamp de fin
setInterval(() => {
  const now = Date.now();
  for (const [k, until] of cooldowns) if (until <= now) cooldowns.delete(k);
}, 60 * 1000).unref();

function sessionSem(sessionId) {
  let s = sessionSems.get(sessionId);
  if (!s) {
    s = new Semaphore(LIMITS.perSession);
    sessionSems.set(sessionId, s);
  }
  return s;
}

function isHeavy(command) {
  if (typeof command.heavy === 'boolean') return command.heavy;
  return command.category === 'media';
}

function digits(jid) {
  return String(jid || '').split('@')[0].split(':')[0].replace(/\D/g, '');
}

function isOwner(ctx) {
  if (ctx.msg?.key?.fromMe) return true; // le compte lui-même (session user ou numéro du bot)
  const owner = String(bot.owner || '').replace(/\D/g, '');
  return !!owner && digits(ctx.from) === owner;
}

async function reply(ctx, text) {
  try {
    await ctx.sock.sendMessage(ctx.jid, { text }, { quoted: ctx.msg });
  } catch (_) { /* socket fermé : rien à faire */ }
}

/**
 * Lance une commande. Ne rejette jamais.
 */
async function runCommand(command, ctx) {
  const name = command.name;
  const heavy = isHeavy(command);
  const sessionId = ctx.sessionId || 'default';

  // ── Contrôles déclaratifs ────────────────────────────────────────────────
  ctx.isGroup = String(ctx.jid).endsWith('@g.us');
  ctx.isOwner = isOwner(ctx);
  if (command.groupOnly && !ctx.isGroup) return reply(ctx, '⚠️ Commande réservée aux groupes.');
  if (command.privateOnly && ctx.isGroup) return reply(ctx, '⚠️ Commande réservée aux discussions privées.');
  if (command.ownerOnly && !ctx.isOwner) return reply(ctx, '🚫 Commande réservée au propriétaire.');

  // ── Cooldown ─────────────────────────────────────────────────────────────
  const cd = typeof command.cooldown === 'number' ? command.cooldown : (heavy ? LIMITS.heavyCooldown : 0);
  if (cd > 0 && !ctx.isOwner) {
    const key = sessionId + '|' + ctx.from + '|' + name;
    const until = cooldowns.get(key) || 0;
    if (until > Date.now()) {
      const s = Math.ceil((until - Date.now()) / 1000);
      return reply(ctx, `⏳ Patientez ${s}s avant de réutiliser *${bot.prefix}${name}*.`);
    }
    cooldowns.set(key, Date.now() + cd * 1000);
  }

  // ── File d'attente bornée ────────────────────────────────────────────────
  if (queued >= LIMITS.maxQueue) {
    logger.warn(`[CMD] file pleine — ${name} refusée`);
    return reply(ctx, '⏳ Le bot est très sollicité, réessayez dans un instant.');
  }

  queued++;
  const sSem = sessionSem(sessionId);
  let released = false;
  await sSem.acquire();
  if (heavy) await heavySem.acquire();
  await globalSem.acquire();
  queued--;

  const release = () => {
    if (released) return;
    released = true;
    globalSem.release();
    if (heavy) heavySem.release();
    sSem.release();
  };

  const timeoutMs = (typeof command.timeout === 'number' ? command.timeout * 1000 : 0) ||
    (heavy ? LIMITS.heavyTimeout : LIMITS.timeoutMs);
  const started = Date.now();

  const warnTimer = setTimeout(() => {
    logger.warn(`[CMD] ${name} dépasse ${timeoutMs / 1000}s (session ${sessionId})`);
    reply(ctx, '⌛ Cette commande prend plus de temps que prévu…');
  }, timeoutMs);
  const hardTimer = setTimeout(() => {
    logger.error(`[CMD] ${name} bloquée > ${(2 * timeoutMs) / 1000}s — place libérée`);
    release();
  }, 2 * timeoutMs);

  try {
    // Promise.resolve().then(...) capture aussi les erreurs synchrones
    await Promise.resolve().then(() => command.execute(ctx));
    recordCommand(sessionId, name);
  } catch (err) {
    logger.error({ err: { message: err?.message, stack: err?.stack } },
      `[CMD] erreur ${name} (session ${sessionId})`);
    const msg = String(err?.message || '');
    if (!/Connection Closed|Connection Terminated|not open/i.test(msg)) {
      await reply(ctx, `❌ Une erreur est survenue avec *${bot.prefix}${name}*.`);
    }
  } finally {
    clearTimeout(warnTimer);
    clearTimeout(hardTimer);
    release();
    const ms = Date.now() - started;
    if (ms > 5000) logger.info(`[CMD] ${name} terminée en ${Math.round(ms / 1000)}s`);
  }
}

/** Libère les ressources d'une session supprimée. */
function forgetSession(sessionId) {
  const s = sessionSems.get(sessionId);
  if (s && s.active === 0 && s.queued === 0) sessionSems.delete(sessionId);
}

function stats() {
  return {
    running: globalSem.active,
    heavyRunning: heavySem.active,
    queued,
    limits: { ...LIMITS },
  };
}

module.exports = { runCommand, forgetSession, stats, isHeavy };
