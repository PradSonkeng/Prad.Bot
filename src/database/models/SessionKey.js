'use strict';

const mongoose = require('mongoose');

/**
 * Une clé Signal Baileys = un document.
 * (Avant : toutes les clés d'une session dans UN document réécrit en entier
 *  à chaque changement → lent et limité à 16 Mo sur MongoDB.)
 *
 * `value` est une chaîne JSON (BufferJSON) : pas de souci avec les « . » ou « $ »
 * dans les noms de champs, et sérialisation identique à celle de Baileys.
 */
const SessionKeySchema = new mongoose.Schema({
  sessionId: { type: String, required: true },
  type:      { type: String, required: true },   // pre-key, session, sender-key, app-state-sync-key…
  id:        { type: String, required: true },
  value:     { type: String, required: true },
}, {
  versionKey: false,
  timestamps: false,
});

SessionKeySchema.index({ sessionId: 1, type: 1, id: 1 }, { unique: true });

module.exports = mongoose.model('SessionKey', SessionKeySchema);
