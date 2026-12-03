'use strict';

const mongoose = require('mongoose');
const { db }   = require('../config/config');
const logger   = require('../utils/logger');

const MAX_ATTEMPTS = 10;

let listenersAttached = false;

function attachListeners() {
  if (listenersAttached) return;
  listenersAttached = true;
  // Mongoose (driver v6) se reconnecte tout seul : on journalise sans relancer
  // un deuxième connect() en parallèle (ce qui provoquait des erreurs en boucle).
  mongoose.connection.on('disconnected', () => logger.warn('⚠️  MongoDB déconnecté — reconnexion automatique...'));
  mongoose.connection.on('reconnected', () => logger.info('✅ MongoDB reconnecté'));
  mongoose.connection.on('error', (err) => logger.error('❌ MongoDB : ' + (err && err.message)));
}

/**
 * Connexion initiale avec retries (backoff). Lève une erreur après MAX_ATTEMPTS.
 * Paramètres adaptés à Atlas M0 (pool réduit : 500 connexions max partagées).
 */
async function connectDB() {
  if (!db.uri) {
    throw new Error('MONGO_URI non défini (voir .env.example)');
  }
  attachListeners();

  for (let attempt = 1; ; attempt++) {
    try {
      await mongoose.connect(db.uri, {
        serverSelectionTimeoutMS: 10000,
        socketTimeoutMS: 45000,
        heartbeatFrequencyMS: 10000,
        retryWrites: true,
        retryReads: true,
        maxPoolSize: 5,
        minPoolSize: 1,
        maxIdleTimeMS: 60000,
        autoIndex: true,
      });
      logger.info('✅ MongoDB connecté');
      return;
    } catch (err) {
      logger.error(`❌ MongoDB (tentative ${attempt}/${MAX_ATTEMPTS}) : ${err.message}`);
      if (attempt >= MAX_ATTEMPTS) throw err;
      const delay = Math.min(30000, 2000 * attempt);
      await new Promise(r => setTimeout(r, delay));
    }
  }
}

async function disconnectDB() {
  try {
    await mongoose.disconnect();
  } catch (_) {}
}

function isDBConnected() {
  return mongoose.connection.readyState === 1;
}

module.exports = { connectDB, disconnectDB, isDBConnected };
