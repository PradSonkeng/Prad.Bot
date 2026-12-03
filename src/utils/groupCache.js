'use strict';

/**
 * Caches mémoire pour les groupes :
 *  - métadonnées WhatsApp (évite un aller-retour réseau à chaque envoi / vérif admin
 *    et réduit le risque de "rate-overlimit" côté WhatsApp) ;
 *  - liste des membres "mute" (évite une requête MongoDB à CHAQUE message de groupe).
 */

const NodeCache = require('node-cache');
const Group = require('../database/models/Group');

const metaCache  = new NodeCache({ stdTTL: 300, checkperiod: 120, useClones: false, maxKeys: 2000 });
const mutedCache = new NodeCache({ stdTTL: 60,  checkperiod: 120, useClones: false, maxKeys: 5000 });
const inflight   = new Map();

function cleanJid(jid) {
  if (!jid) return '';
  return String(jid).replace(/:\d+@/, '@');
}

function metaKey(sock, jid) {
  return (sock.sessionId || 'default') + '|' + jid;
}

/**
 * Métadonnées d'un groupe, depuis le cache si possible.
 */
async function getGroupMetadata(sock, jid) {
  const key = metaKey(sock, jid);
  const hit = metaCache.get(key);
  if (hit) return hit;

  if (inflight.has(key)) return inflight.get(key);

  const p = sock.groupMetadata(jid)
    .then(meta => {
      try { metaCache.set(key, meta); } catch (_) { /* maxKeys atteint */ }
      return meta;
    })
    .finally(() => inflight.delete(key));

  inflight.set(key, p);
  return p;
}

/** Pour l'option Baileys `cachedGroupMetadata` (lecture seule, synchrone côté cache). */
function peekGroupMetadata(sessionId, jid) {
  return metaCache.get((sessionId || 'default') + '|' + jid);
}

function invalidateGroup(sock, jid) {
  metaCache.del(metaKey(sock, jid));
}

/** Supprime toutes les entrées d'une session (fermeture / suppression). */
function clearSession(sessionId) {
  const prefix = (sessionId || 'default') + '|';
  metaCache.del(metaCache.keys().filter(k => k.startsWith(prefix)));
}

/**
 * Ensemble des JIDs mute d'un groupe (nettoyés).
 */
async function getMuted(groupJid) {
  const hit = mutedCache.get(groupJid);
  if (hit) return hit;
  const group = await Group.findOne({ groupId: groupJid }).select('muted').lean();
  const set = new Set((group?.muted || []).map(cleanJid));
  try { mutedCache.set(groupJid, set); } catch (_) {}
  return set;
}

function invalidateMuted(groupJid) {
  mutedCache.del(groupJid);
}

module.exports = {
  cleanJid,
  getGroupMetadata,
  peekGroupMetadata,
  invalidateGroup,
  clearSession,
  getMuted,
  invalidateMuted,
};
