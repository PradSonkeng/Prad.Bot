'use strict';

/**
 * Registre des commandes — chargé automatiquement depuis les sous-dossiers.
 *
 * Ajouter une commande = créer un fichier .js dans general/, admin/, media/…
 * Un fichier invalide ou qui plante au chargement est ignoré (avec un avertissement)
 * sans empêcher le bot de démarrer. Préfixer un fichier/dossier par "_" le désactive.
 *
 * Champs d'une commande :
 *   name        (obligatoire) [a-z0-9_-], 1 à 32 caractères
 *   execute     (obligatoire) async function(ctx)
 *   aliases     string[]       autres noms
 *   description string
 *   category    string         general | admin | media | …
 *   groupOnly   boolean        refusée hors groupe
 *   privateOnly boolean        refusée en groupe
 *   ownerOnly   boolean        réservée au propriétaire (OWNER_NUMBER ou le compte de la session user)
 *   heavy       boolean        traitement lourd (téléchargement, ffmpeg…) → file d'attente limitée
 *                              (défaut : true pour la catégorie "media")
 *   cooldown    number         secondes entre deux utilisations par la même personne
 *   timeout     number         secondes avant de prévenir l'utilisateur (défaut 60 / 180 si heavy)
 *   hidden      boolean        n'apparaît pas dans ||help
 *
 * ctx passé à execute : { sock, msg, jid, from, args, text, command, sessionId, sessionType, prefix, isGroup, isOwner }
 */

const fs     = require('fs');
const path   = require('path');
const logger = require('../utils/logger');
const { bot } = require('../config/config');

const NAME_RE = /^[a-z0-9_-]{1,32}$/;

const registry = new Map();   // nom ou alias → commande
const commands = [];          // commandes uniques, dans l'ordre de chargement

function validate(cmd, file) {
  if (!cmd || typeof cmd !== 'object') return 'n\'exporte pas d\'objet';
  if (typeof cmd.name !== 'string' || !NAME_RE.test(cmd.name.toLowerCase())) return 'name invalide';
  if (typeof cmd.execute !== 'function') return 'execute manquant';
  if (cmd.aliases !== undefined && !Array.isArray(cmd.aliases)) return 'aliases doit être un tableau';
  for (const k of ['timeout', 'cooldown']) {
    if (cmd[k] !== undefined && (typeof cmd[k] !== 'number' || cmd[k] < 0)) return k + ' doit être un nombre positif';
  }
  for (const k of ['groupOnly', 'privateOnly', 'ownerOnly', 'heavy', 'hidden']) {
    if (cmd[k] !== undefined && typeof cmd[k] !== 'boolean') return k + ' doit être un booléen';
  }
  return null;
}

function register(cmd, file) {
  const name = cmd.name.toLowerCase();
  if (registry.has(name)) {
    logger.warn(`⚠ ${file} : le nom "${name}" est déjà pris par "${registry.get(name).name}" — commande ignorée`);
    return;
  }
  registry.set(name, cmd);

  for (const raw of cmd.aliases || []) {
    const alias = String(raw).toLowerCase();
    if (!NAME_RE.test(alias)) {
      logger.warn(`⚠ ${file} : alias invalide "${raw}" ignoré`);
      continue;
    }
    if (registry.has(alias)) {
      logger.warn(`⚠ ${file} : alias "${alias}" déjà utilisé par "${registry.get(alias).name}" — ignoré`);
      continue;
    }
    registry.set(alias, cmd);
  }

  commands.push(cmd);
  logger.info(`✔ Commande chargée : ${bot.prefix}${name}`);
}

function loadCommands(dir = __dirname) {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name));

  for (const entry of entries) {
    if (entry.name.startsWith('_') || entry.name.startsWith('.')) continue;
    const fullPath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      loadCommands(fullPath);
      continue;
    }
    if (!entry.name.endsWith('.js') || fullPath === __filename) continue;

    const rel = path.relative(__dirname, fullPath);
    try {
      const cmd = require(fullPath);
      const error = validate(cmd, rel);
      if (error) {
        // Les fichiers utilitaires sans "name"/"execute" sont ignorés silencieusement
        if (cmd && (cmd.name || cmd.execute)) logger.warn(`⚠ ${rel} ignoré : ${error}`);
        continue;
      }
      if (!cmd.category) cmd.category = path.basename(path.dirname(fullPath)) || 'general';
      register(Object.freeze(cmd), rel);
    } catch (err) {
      logger.warn(`⚠ Impossible de charger ${rel} : ${err.message}`);
    }
  }
}

loadCommands();
logger.info(`${commands.length} commande(s) chargée(s)`);

/** Liste des commandes uniques (pour help, etc.) */
Object.defineProperty(registry, 'list', {
  value: () => commands.slice(),
  enumerable: false,
});

module.exports = registry;
