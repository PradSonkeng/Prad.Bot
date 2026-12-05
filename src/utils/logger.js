'use strict';

const pino = require('pino');

const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  // Pas de transport worker → logs immédiats dans la console Koyeb
  base: undefined,
  timestamp: pino.stdTimeFunctions.isoTime,
});

// Helpers visibles même si pino est filtré
logger.ok = function (msg) {
  console.log('[OK] ' + msg);
  logger.info(msg);
};
logger.fail = function (msg) {
  console.error('[ERR] ' + msg);
  logger.error(msg);
};

// ── Bruit de libsignal ──────────────────────────────────────────────────────
// libsignal écrit directement dans console.* des objets SessionEntry complets
// (clés privées comprises !) et une pile d'erreur à chaque « Bad MAC ».
// Ces erreurs sont gérées par Baileys (retry). On les masque et on publie
// un résumé au plus une fois par minute.
const SIGNAL_NOISE = /^(Closing session|Removing old closed session|Session error|Failed to decrypt message with any known session|Decrypted message with closed session|Closing open session in favor of incoming prekey bundle|Migrating session to)/;
let signalNoise = 0;
let signalTimer = null;
function countSignalNoise() {
  signalNoise++;
  if (signalTimer) return;
  signalTimer = setTimeout(() => {
    signalTimer = null;
    if (signalNoise) {
      logger.warn(`[signal] ${signalNoise} message(s) interne(s) de chiffrement masqué(s) (Bad MAC / sessions renouvelées)`);
      signalNoise = 0;
    }
  }, 60000);
  if (signalTimer.unref) signalTimer.unref();
}
for (const level of ['log', 'info', 'warn', 'error']) {
  const original = console[level].bind(console);
  console[level] = (first, ...rest) => {
    if (typeof first === 'string' && SIGNAL_NOISE.test(first)) return countSignalNoise();
    return original(first, ...rest);
  };
}

module.exports = logger;
