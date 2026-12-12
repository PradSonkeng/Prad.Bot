'use strict';

const mongoose = require('mongoose');

/**
 * Avertissements des protections de groupe (anti-lien, anti-statut).
 * Un document par (groupe, membre, type) ; supprimé au retrait du membre
 * ou à la désactivation de la protection.
 */
const WarningSchema = new mongoose.Schema({
  groupId:   { type: String, required: true },
  jid:       { type: String, required: true },
  type:      { type: String, required: true, enum: ['link', 'status'] },
  count:     { type: Number, default: 0 },
  updatedAt: { type: Date,   default: Date.now },
});

WarningSchema.index({ groupId: 1, jid: 1, type: 1 }, { unique: true });

module.exports = mongoose.model('Warning', WarningSchema);
