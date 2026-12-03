'use strict';

const mongoose = require('mongoose');

const SessionSchema = new mongoose.Schema({
  sessionId: {
    type: String,
    required: true,
    unique: true,
  },
  // 'main' = numéro du bot | 'user' = compte utilisateur lambda
  type: {
    type: String,
    enum: ['main', 'user'],
    default: 'user',
  },
  // Numéro E.164 sans + (ex: 237612345678) une fois connecté
  phone: {
    type: String,
    default: null,
    index: true,
  },
  // Nom d'affichage WhatsApp
  pushName: {
    type: String,
    default: null,
  },
  // Credentials Baileys (JSON BufferJSON). Les clés Signal sont dans SessionKey.
  creds: {
    type: String,
    default: null,
  },
  // ANCIEN format (creds + toutes les clés dans un seul objet).
  // Lu une seule fois pour migration puis supprimé.
  data: {
    type: mongoose.Schema.Types.Mixed,
    default: undefined,
  },
  // SHA-256 du jeton propriétaire (sessions user) — le jeton brut n'est jamais stocké
  tokenHash: {
    type: String,
    default: null,
  },
  // true si le compte a terminé le pairing
  registered: {
    type: Boolean,
    default: false,
  },
  active: {
    type: Boolean,
    default: true,
    index: true,
  },
  stats: {
    commandCount:   { type: Number, default: 0 },
    messageCount:   { type: Number, default: 0 },
    lastCommand:    { type: String, default: null },
    lastCommandAt:  { type: Date,   default: null },
    commandsByName: { type: Map, of: Number, default: {} },
  },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
  lastSeen:  { type: Date, default: Date.now },
}, {
  versionKey: false,
});

SessionSchema.index({ type: 1, registered: 1, active: 1 });

SessionSchema.pre('save', function (next) {
  this.updatedAt = Date.now();
  next();
});

module.exports = mongoose.model('Session', SessionSchema);
