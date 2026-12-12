const mongoose = require('mongoose');

const GroupSchema = new mongoose.Schema({
  groupId:  { type: String, required: true, unique: true },
  name:     { type: String, default: '' },
  admins:   [{ type: String }],           // JIDs des admins bot
  muted:    [{ type: String }],
  settings: {
    antiFlood: { type: Boolean, default: true },
    language:  { type: String,  default: 'fr' },
    announcement: { type: Boolean, default: false },
    // Protections : maxWarnings = nombre d'avertissements avant le retrait du membre
    antiLink: {
      enabled:     { type: Boolean, default: false },
      maxWarnings: { type: Number,  default: 3, enum: [3, 5, 7] },
    },
    antiStatus: {
      enabled:     { type: Boolean, default: false },
      maxWarnings: { type: Number,  default: 3, enum: [3, 5, 7] },
    },
  },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

GroupSchema.pre('save', function(next) {
  this.updatedAt = Date.now();
  next();
});

module.exports = mongoose.model('Group', GroupSchema);
