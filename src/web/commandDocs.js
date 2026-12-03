'use strict';

/**
 * Mode d'emploi des commandes, affiché sur /commandes et sur la page d'accueil.
 *
 * Le nom, les alias, la catégorie et la description viennent du registre
 * (src/commands). Ici, on ajoute seulement ce que le registre ne sait pas :
 * comment s'en servir, un exemple, et les pièges.
 *
 * {p} est remplacé par le préfixe du bot (BOT_PREFIX).
 * Champs :
 *   usage    : formes possibles de la commande
 *   how      : explication courte
 *   where    : 'partout' | 'groupe'
 *   who      : 'tous' | 'admins' (admins du groupe)
 *   botAdmin : le bot doit être admin du groupe
 *   chat     : petit échange d'exemple [qui, texte] (qui = 'toi' | 'bot' | 'note')
 *   notes    : remarques
 *
 * Une commande absente d'ici s'affiche quand même, avec sa seule description.
 */

const HEAVY_NOTE = 'Commande lourde : le serveur en traite une seule à la fois, avec 5 s de pause entre deux utilisations.';

module.exports = {
  // ── Général ────────────────────────────────────────────────────────────────
  menu: {
    usage: ['{p}menu'],
    how: 'La carte de visite du bot : son nom, sa version et le préfixe à utiliser.',
    where: 'partout', who: 'tous',
    chat: [['toi', '{p}menu'], ['bot', 'Prad$Bot v2… (présentation du bot)']],
  },
  help: {
    usage: ['{p}help'],
    how: 'Liste toutes les commandes, rangées par catégorie. C\'est le réflexe à avoir si tu as oublié un nom.',
    where: 'partout', who: 'tous',
    chat: [['toi', '{p}help'], ['bot', 'Liste des commandes par catégorie']],
  },
  pp: {
    usage: ['{p}pp', '{p}pp @membre', '{p}pp 237612345678'],
    how: 'Récupère une photo de profil en grand. Sans rien après la commande, c\'est la tienne.',
    where: 'partout', who: 'tous',
    chat: [['toi', '{p}pp @Alex'], ['bot', '[image] Photo de profil']],
    notes: ['Si la personne a caché sa photo, le bot ne peut pas la voir non plus.'],
  },
  logo: {
    usage: ['{p}logo <texte>'],
    how: 'Fabrique une image de logo 3D avec ton texte.',
    where: 'partout', who: 'tous',
    chat: [['toi', '{p}logo PRAD'], ['bot', '⏳ Génération du logo…'], ['bot', '[image] ton logo']],
    notes: ['L\'image est générée par un service externe (Pollinations). Compte jusqu\'à une minute, et parfois ça échoue : il suffit de relancer.'],
  },
  reset: {
    usage: ['{p}reset'],
    how: 'Affiche le dernier message supprimé dans la discussion : qui l\'a écrit, à quelle heure, et le texte.',
    where: 'partout', who: 'tous',
    chat: [['note', 'quelqu\'un supprime un message'], ['toi', '{p}reset'], ['bot', '🗑️ Message supprimé détecté…']],
    notes: [
      'Marche uniquement avec le numéro du bot, pas sur un numéro perso relié.',
      'Le bot garde ces messages en mémoire : un redémarrage du serveur les efface.',
      'Pour une photo ou une vidéo supprimée, seul le texte (s\'il y en a) est récupéré.',
    ],
  },
  statusd: {
    usage: ['{p}statusd (en réponse à un statut)'],
    how: 'Réponds à un statut WhatsApp (photo ou vidéo) avec la commande, le bot te renvoie le fichier.',
    where: 'partout', who: 'tous',
    chat: [['note', 'tu réponds à un statut'], ['toi', '{p}statusd'], ['bot', '[vidéo du statut]']],
    notes: ['Un statut expire au bout de 24 h. Passé ce délai, il n\'y a plus rien à télécharger.'],
  },

  // ── Médias ─────────────────────────────────────────────────────────────────
  stick: {
    usage: ['{p}stick (en réponse à une image ou une vidéo)', '{p}s'],
    how: 'Transforme une photo en sticker. Une vidéo courte donne un sticker animé.',
    where: 'partout', who: 'tous',
    chat: [['note', 'tu réponds à une photo'], ['toi', '{p}s'], ['bot', '⏳ Création du sticker…'], ['bot', '[sticker]']],
    notes: ['Garde les vidéos courtes (quelques secondes) : WhatsApp refuse les stickers trop lourds.', HEAVY_NOTE],
  },
  unstick: {
    usage: ['{p}unstick (en réponse à un sticker)'],
    how: 'L\'inverse de stick : un sticker redevient une image, ou une vidéo s\'il est animé.',
    where: 'partout', who: 'tous',
    chat: [['note', 'tu réponds à un sticker'], ['toi', '{p}unstick'], ['bot', '[image]']],
    notes: [HEAVY_NOTE],
  },
  extract: {
    usage: ['{p}extract (en réponse à une vue unique)'],
    how: 'Réponds à une photo, une vidéo ou un vocal en vue unique : le bot le renvoie en version normale, que tu peux garder.',
    where: 'partout', who: 'tous',
    chat: [['note', 'tu réponds à une vue unique'], ['toi', '{p}extract'], ['bot', '⏳ Extraction en cours…'], ['bot', '[image] ✅ Image extraite']],
    notes: [
      'Version discrète : réagis à la vue unique avec l\'emoji {emoji}. Le média t\'arrive en privé, et rien ne s\'affiche dans la discussion.',
      'Si le média a déjà été ouvert ou a expiré, WhatsApp ne le fournit plus.',
      HEAVY_NOTE,
    ],
  },
  dl: {
    usage: ['{p}dl <lien>'],
    how: 'Télécharge une vidéo depuis un lien YouTube, TikTok, Instagram, Facebook ou X.',
    where: 'partout', who: 'tous',
    chat: [['toi', '{p}dl https://vm.tiktok.com/…'], ['bot', '⏳ Téléchargement en cours…'], ['bot', '[vidéo] ✅ Vidéo téléchargée']],
    notes: ['60 Mo maximum, c\'est la limite d\'envoi de WhatsApp.', 'YouTube bloque parfois les serveurs. Si ça échoue, réessaie un peu plus tard.', HEAVY_NOTE],
  },
  mp3: {
    usage: ['{p}mp3 <lien>'],
    how: 'Pareil que dl, mais tu ne gardes que l\'audio, en MP3.',
    where: 'partout', who: 'tous',
    chat: [['toi', '{p}mp3 https://youtu.be/…'], ['bot', '⏳ Téléchargement de l\'audio en cours…'], ['bot', '[audio]']],
    notes: ['60 Mo maximum.', HEAVY_NOTE],
  },

  // ── Groupes ────────────────────────────────────────────────────────────────
  add: {
    usage: ['{p}add <numéro>'],
    how: 'Ajoute quelqu\'un au groupe. Le numéro s\'écrit avec l\'indicatif du pays, sans + ni espaces.',
    where: 'groupe', who: 'admins', botAdmin: true,
    chat: [['toi', '{p}add 237612345678'], ['bot', '✅ Membre ajouté avec succès.']],
    notes: ['WhatsApp refuse si la personne n\'accepte pas d\'être ajoutée par des inconnus. Envoie-lui plutôt le lien du groupe.'],
  },
  admin: {
    usage: ['{p}admin'],
    how: 'Liste les admins du groupe.',
    where: 'groupe', who: 'admins',
    chat: [['toi', '{p}admin'], ['bot', '🛡️ Admins du groupe "Les potes"  1. @… 👑  2. @… 🛡️']],
  },
  all: {
    usage: ['{p}all', '{p}all <message>'],
    how: 'Mentionne tout le monde dans le groupe. Ce que tu écris après la commande sert de titre.',
    where: 'groupe', who: 'admins',
    chat: [['toi', '{p}all Réunion ce soir à 20 h'], ['bot', '📢 Réunion ce soir à 20 h  @… @… @…']],
    notes: ['Dans un gros groupe, tout le monde reçoit une notification. À garder pour les vraies annonces.'],
  },
  fermer: {
    usage: ['{p}fermer'],
    how: 'Ferme le groupe : seuls les admins peuvent encore écrire.',
    where: 'groupe', who: 'admins', botAdmin: true,
    chat: [['toi', '{p}fermer'], ['bot', '🔒 Groupe fermé. Seuls les administrateurs peuvent envoyer des messages.']],
  },
  ouvrir: {
    usage: ['{p}ouvrir'],
    how: 'Rouvre le groupe : tout le monde peut de nouveau écrire.',
    where: 'groupe', who: 'admins', botAdmin: true,
    chat: [['toi', '{p}ouvrir'], ['bot', '🔓 Groupe ouvert. Tous les membres peuvent envoyer des messages.']],
  },
  det: {
    usage: ['{p}det @membre'],
    how: 'Retire un membre du groupe.',
    where: 'groupe', who: 'admins', botAdmin: true,
    chat: [['toi', '{p}det @Spammeur'], ['bot', '🚪 @Spammeur a été retiré du groupe.']],
  },
  upadmin: {
    usage: ['{p}upadmin @membre'],
    how: 'Nomme un membre admin du groupe.',
    where: 'groupe', who: 'admins', botAdmin: true,
    chat: [['toi', '{p}upadmin @Alex'], ['bot', '✅ @Alex est maintenant admin du groupe !']],
  },
  downadmin: {
    usage: ['{p}downadmin @admin'],
    how: 'Retire ses droits à un admin, qui redevient simple membre.',
    where: 'groupe', who: 'admins', botAdmin: true,
    chat: [['toi', '{p}downadmin @Alex'], ['bot', '⬇️ @Alex a été retiré des admins.']],
  },
  mute: {
    usage: ['{p}mute @membre', '{p}mute (en réponse à un de ses messages)'],
    how: 'Fait taire un membre : chacun de ses messages est supprimé dès qu\'il arrive.',
    where: 'groupe', who: 'admins', botAdmin: true,
    chat: [['toi', '{p}mute @Spammeur'], ['bot', '🔇 @Spammeur a été bloqué dans ce groupe.']],
    notes: ['Impossible de mute un admin.', 'Le blocage tient même après un redémarrage du bot.'],
  },
  unmute: {
    usage: ['{p}unmute @membre', '{p}unmute (en réponse à un de ses messages)'],
    how: 'Annule un mute : le membre peut de nouveau écrire.',
    where: 'groupe', who: 'admins',
    chat: [['toi', '{p}unmute @Spammeur'], ['bot', '🔊 @Spammeur a été débloqué.']],
  },
};
