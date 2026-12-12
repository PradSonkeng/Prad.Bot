'use strict';

/**
 * Mode d'emploi des commandes, affiché sur /commandes et sur la page d'accueil.
 *
 * Le nom, les alias, la catégorie et la description viennent du registre
 * (src/commands). Ici, on ajoute seulement ce que le registre ne sait pas :
 * comment s'en servir, un exemple, et les pièges.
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
    usage: ['{p}logo <texte>', '{p}logo <style> <texte> | <slogan>', '{p}logo styles'],
    how: 'Fabrique un logo carré avec ton texte, dans un des 8 styles : neon, or, chrome, feu, graffiti, pop, minimal, elegant. Sans style, il en choisit un au hasard.',
    where: 'partout', who: 'tous',
    chat: [['toi', '{p}logo or Café Élégance | Depuis 1998'], ['bot', '[image] 🎨 Logo Café Élégance — style Or luxe']],
    notes: [
      'Le texte est dessiné avec de vraies polices : il est toujours net et bien orthographié.',
      'Texte : 40 caractères max, slogan : 50 max. Les emoji sont retirés.',
      'Relance la même commande sans style pour essayer d\'autres rendus.',
    ],
  },
  reset: {
    usage: ['{p}reset'],
    how: 'Affiche le dernier message supprimé dans la discussion : qui l\'a écrit, à quelle heure, et le texte.',
    where: 'partout', who: 'tous',
    chat: [['note', 'quelqu\'un supprime un message'], ['toi', '{p}reset'], ['bot', '🗑️ Message supprimé détecté…']],
    notes: [
      'Marche avec le numéro du bot et avec un numéro perso relié (y compris pour tes propres messages supprimés).',
      'Le bot garde ces messages en mémoire : un redémarrage du serveur les efface.',
      'Pour une photo ou une vidéo supprimée, le bot indique le type de média et récupère la légende (pas le fichier).',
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
    chat: [['note', 'tu réponds à un sticker'], ['toi', '{p}unstick'], ['bot', '[image] ou [vidéo] si le sticker est animé']],
    notes: [HEAVY_NOTE],
  },
  extract: {
    usage: ['{p}extract (en réponse à une vue unique)'],
    how: 'Réponds à une photo, une vidéo ou un vocal en vue unique : le bot la renvoie en version normale dans la discussion, visible par tout le monde.',
    where: 'partout', who: 'tous',
    chat: [['note', 'tu réponds à une vue unique (sans l\'ouvrir)'], ['toi', '{p}extract'], ['bot', '⏳ Extraction en cours…'], ['bot', '[image] ✅ Image extraite.']],
    notes: [
      'Ne l\'ouvre pas avant : dès qu\'une vue unique est ouverte sur le téléphone, WhatsApp efface sa clé et elle n\'est plus récupérable.',
      'Version discrète : réagis à la vue unique avec l\'emoji {emoji}. Le média n\'est envoyé qu\'à toi, en privé (dans ta discussion « Moi » si tu es le propriétaire du compte), jamais dans la discussion. Seule la réaction reste visible.',
      'Marche aussi sur une photo, une vidéo ou un vocal normal (pas la réaction {emoji}, réservée aux vues uniques).',
      HEAVY_NOTE,
    ],
  },
  dl: {
    usage: ['{p}dl <lien>'],
    how: 'Télécharge une vidéo depuis un lien YouTube, TikTok, Instagram, Facebook ou X.',
    where: 'partout', who: 'tous',
    chat: [['toi', '{p}dl https://vm.tiktok.com/…'], ['bot', '⏳ Téléchargement en cours…'], ['bot', '[vidéo] ✅ Vidéo téléchargée']],
    notes: [
      '60 Mo maximum, c\'est la limite d\'envoi de WhatsApp.',
      'La vidéo est convertie si besoin (H.264, 720p max) pour être lisible dans WhatsApp : ça peut prendre un peu plus de temps.',
      'Le lien doit mener à une vidéo publique. Un lien de profil ou une vidéo qui demande de se connecter (Facebook, Instagram privé) ne marche pas.',
      'YouTube bloque parfois les serveurs. Si ça échoue, réessaie un peu plus tard.',
      HEAVY_NOTE,
    ],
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
  antilien: {
    usage: ['{p}antilien on 3|5|7', '{p}antilien off', '{p}antilien reset @membre', '{p}antilien'],
    how: 'Interdit les liens aux membres. Chaque lien est supprimé et vaut un avertissement ; après le nombre choisi d\'avertissements (3, 5 ou 7), l\'infraction suivante retire le membre du groupe.',
    where: 'groupe', who: 'admins', botAdmin: true,
    chat: [['toi', '{p}antilien on 5'], ['bot', '🛡️ Anti-lien activé. Après 5 avertissements, l\'infraction suivante entraîne le retrait du groupe.']],
    notes: ['Les admins peuvent toujours envoyer des liens.', '{p}antilien off efface aussi les avertissements en cours.'],
  },
  antistatus: {
    usage: ['{p}antistatus on 3|5|7', '{p}antistatus off', '{p}antistatus reset @membre', '{p}antistatus'],
    how: 'Interdit aux membres de publier des statuts (stories) de groupe ou de mentionner le groupe dans leur statut. Même fonctionnement que l\'anti-lien : suppression, avertissements, puis retrait.',
    where: 'groupe', who: 'admins', botAdmin: true,
    chat: [['toi', '{p}antistatus on 3'], ['bot', '🛡️ Anti-statut activé. Après 3 avertissements, l\'infraction suivante entraîne le retrait du groupe.']],
    notes: ['Les admins ne sont pas concernés.'],
  },
};
