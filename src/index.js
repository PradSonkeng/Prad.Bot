'use strict';

/**
 * Point d'entrée.
 * Ordre : dossiers → MongoDB → serveur web (health check dispo tout de suite)
 *       → verrou d'instance → sessions WhatsApp.
 */

const fs = require('fs');
const path = require('path');
const { bot } = require('./config/config');
const logger = require('./utils/logger');
const { connectDB, disconnectDB } = require('./database/connection');
const { SessionManager } = require('./sessions/SessionManager');
const instanceLock = require('./sessions/instanceLock');
const { startWebServer } = require('./web/server');
const { adminSecretStrength } = require('./web/security');

[path.join(__dirname, '../temp'), path.join(__dirname, '../logs')].forEach(p => {
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
});

const manager = new SessionManager();
let server = null;
let stopping = false;

// ── Erreurs non capturées : on journalise sans tuer toutes les sessions ─────
// (Baileys peut rejeter des promesses en arrière-plan lors des coupures réseau)
process.on('unhandledRejection', (reason) => {
  logger.error('[unhandledRejection] ' + (reason && reason.stack || reason));
});

const crashes = [];
process.on('uncaughtException', (err) => {
  logger.error('[uncaughtException] ' + (err && err.stack || err));
  const now = Date.now();
  crashes.push(now);
  while (crashes.length && now - crashes[0] > 60 * 1000) crashes.shift();
  // Trop d'erreurs fatales en 1 min → état incertain : arrêt propre, l'hébergeur relance
  if (crashes.length >= 5) shutdown('uncaughtException répétées', 1);
});

// ── Arrêt propre (redéploiement Koyeb = SIGTERM) ────────────────────────────
async function shutdown(reason, code = 0) {
  if (stopping) return;
  stopping = true;
  logger.warn('[SHUTDOWN] ' + reason + ' — fermeture des sessions...');
  const force = setTimeout(() => process.exit(code || 1), 10 * 1000);
  force.unref();
  try {
    if (server) server.close();
    await manager.shutdown();   // sockets fermés SANS logout + écritures flushées
    await instanceLock.release();
    await disconnectDB();
  } catch (err) {
    logger.error('[SHUTDOWN] ' + err.message);
  }
  logger.info('[SHUTDOWN] terminé');
  process.exit(code);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

async function main() {
  logger.info('[BOOT] démarrage de ' + bot.name + ' v' + bot.version);

  const strength = adminSecretStrength();
  if (strength === 'absent') logger.warn('[WARN] ADMIN_SECRET non défini — /admin et la liaison du bot principal sont inaccessibles');
  if (strength === 'faible') logger.warn('[WARN] ADMIN_SECRET trop faible (16 caractères minimum recommandés)');

  await connectDB();
  server = startWebServer(manager);

  // Une seule instance à la fois sur les sessions WhatsApp
  await instanceLock.acquire(() => {
    // Une autre instance a pris le relais : on libère les sessions et on s'arrête
    shutdown('verrou d\'instance perdu', 1);
  });
  if (stopping) return;

  await manager.init();
  logger.info('[BOOT] ' + bot.name + ' multi-sessions prêt');
}

main().catch((err) => {
  logger.error('[BOOT FATAL] ' + (err && err.stack || err));
  shutdown('erreur fatale au démarrage', 1);
});
