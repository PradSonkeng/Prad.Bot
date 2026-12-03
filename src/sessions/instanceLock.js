'use strict';

/**
 * Verrou "une seule instance active" stocké dans MongoDB.
 *
 * Pourquoi : pendant un redéploiement Koyeb (ou si le bot tourne aussi en local
 * sur la même base), deux process ouvrent les MÊMES sessions WhatsApp
 * → WhatsApp coupe l'une des deux (code 440 "conflict") en boucle.
 *
 * Fonctionnement : bail (lease) renouvelé toutes les 20 s, expirant après 60 s.
 * La nouvelle instance attend que l'ancienne le libère (arrêt propre) ou qu'il expire.
 * Désactivable avec INSTANCE_LOCK=false.
 */

const os = require('os');
const crypto = require('crypto');
const mongoose = require('mongoose');
const logger = require('../utils/logger');

const LOCK_ID   = 'whatsapp-sessions';
const TTL_MS    = 60 * 1000;
const RENEW_MS  = 20 * 1000;
const RETRY_MS  = 5 * 1000;

const owner = os.hostname() + '-' + process.pid + '-' + crypto.randomBytes(4).toString('hex');
let renewTimer = null;
let held = false;

function enabled() {
  return String(process.env.INSTANCE_LOCK || 'true').toLowerCase() !== 'false';
}

function collection() {
  return mongoose.connection.db.collection('locks');
}

async function tryAcquire() {
  const now = new Date();
  try {
    const doc = await collection().findOneAndUpdate(
      { _id: LOCK_ID, $or: [{ owner }, { expiresAt: { $lt: now } }] },
      { $set: { owner, host: os.hostname(), expiresAt: new Date(now.getTime() + TTL_MS), renewedAt: now } },
      { upsert: true, returnDocument: 'after' }
    );
    // driver v6 : document direct ; driver v5 : { value }
    const value = doc && doc.value !== undefined && doc.owner === undefined ? doc.value : doc;
    return !!value && value.owner === owner;
  } catch (err) {
    if (err && err.code === 11000) return false; // détenu par une autre instance
    throw err;
  }
}

/**
 * Attend d'obtenir le verrou (bloquant).
 * @param {() => void} onLost appelé si le verrou est perdu plus tard
 */
async function acquire(onLost) {
  if (!enabled()) {
    logger.warn('[LOCK] désactivé (INSTANCE_LOCK=false)');
    return;
  }

  let warned = false;
  for (;;) {
    try {
      if (await tryAcquire()) break;
      if (!warned) {
        const cur = await collection().findOne({ _id: LOCK_ID });
        logger.warn('[LOCK] Une autre instance détient les sessions (' + (cur && cur.host) +
          ') — attente de sa libération (max ' + TTL_MS / 1000 + ' s)...');
        console.warn('[LOCK] attente de l\'autre instance...');
        warned = true;
      }
    } catch (err) {
      logger.error('[LOCK] erreur : ' + err.message);
    }
    await new Promise(r => setTimeout(r, RETRY_MS));
  }

  held = true;
  logger.info('[LOCK] verrou obtenu (' + owner + ')');

  renewTimer = setInterval(async () => {
    try {
      const ok = await tryAcquire();
      if (!ok && held) {
        held = false;
        clearInterval(renewTimer);
        renewTimer = null;
        logger.error('[LOCK] verrou perdu — une autre instance a pris le relais');
        try { onLost && onLost(); } catch (_) {}
      }
    } catch (err) {
      logger.warn('[LOCK] renouvellement échoué : ' + err.message);
    }
  }, RENEW_MS);
  if (renewTimer.unref) renewTimer.unref();
}

async function release() {
  if (renewTimer) { clearInterval(renewTimer); renewTimer = null; }
  if (!held || !enabled()) return;
  held = false;
  try {
    await collection().deleteOne({ _id: LOCK_ID, owner });
    logger.info('[LOCK] verrou libéré');
  } catch (err) {
    logger.warn('[LOCK] libération échouée : ' + err.message);
  }
}

module.exports = { acquire, release, isHeld: () => held || !enabled() };
