<div align="center"> 

<img src="src/utils/LogoBot.JPEG" width="180" style="border-radius:50%"/>

# 🤖 PRAD\$BOT — WhatsApp Bot

[![Version](https://img.shields.io/badge/version-2.0.0-blueviolet?style=flatge&logo=github)](https://github.com/PradSonkeng/Prad.Bot)
[![Node.js](https://img.shields.io/badge/Node.js-18+-green?style=flat&logo=node.js)](https://nodejs.org)
[![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-brightgreen?style=flat&logo=mongodb)](https://mongodb.com/atlas)
[![Baileys](https://img.shields.io/badge/Baileys-6.7.9-blue?flat)](https://github.com/whiskeysockets/baileys)
[![License](https://img.shields.io/badge/license-MIT-orange?style=flat)](LICENSE)
[![Status](https://img.shields.io/badge/status-En%20ligne%20🟢-success?style=flat)](https://uncomfortable-christiana-pard-tech-58d941b2.koyeb.app/user)

> **Bot WhatsApp multi-sessions** — Gestion de groupes, médias, stickers et bien plus.

---

### 👤 Auteur

[![GitHub](https://img.shields.io/badge/GitHub-PradSonkeng-181717?style=flat&logo=github)](https://github.com/PradSonkeng)
[![LinkedIn](https://img.shields.io/badge/LinkedIn-PradSonkeng-0077B5?style=flat&logo=linkedin)](https://www.linkedin.com/in/prad-sonkeng-002161382/)
[![YouTube](https://img.shields.io/badge/YouTube-PradSONKENG-FF0000?style=flat&logo=youtube)](https://youtube.com/@pradsonkeng?si=dXDUUBdJyGyQVUHk)
[![Twitter/X](https://img.shields.io/badge/Twitter%2FX-PradPrime-000000?style=flat&logo=x)](https://x.com/PradPrime)
[![WhatsApp](https://img.shields.io/badge/WhatsApp-Me%20Contacter-25D366?style=flat&logo=whatsapp)](https://wa.me/658130830)

</div>

---

## 📖 Table des matières

- [✨ Fonctionnalités](#-fonctionnalités)
- [⚙️ Stack technique](#️-stack-technique)
- [👥 Mode multi-sessions (users)](#-mode-multi-sessions-users)
- [🔐 Panneau administrateur](#-panneau-administrateur)
- [📊 Statistiques](#-statistiques)
- [🌐 Pages web](#-pages-web)
- [📋 Commandes](#-commandes)
- [🗂️ Structure du projet](#️-structure-du-projet)
- [➕ Ajouter une commande](#-ajouter-une-commande)
- [👤 À propos de l'auteur](#-à-propos-de-lauteur)

---

## ✨ Fonctionnalités

```
👥  Multi-sessions — 1 session bot principale + N sessions utilisateurs
🔗  Connexion user via page /user (QR ou code pairing)
🆕  Boutons « Nouvelle connexion » et « Déconnecter » côté user
🔐  Panneau admin protégé (/admin) — activer, désactiver, supprimer
📊  Stats par session (commandes, dernière commande, top commandes)
🛡️  Gestion complète des groupes (admins, kick, tagall, etc.)
🎬  Stickers, extraction vue unique, photo de profil HD
💾  Sessions persistantes dans MongoDB Atlas
🔄  Restauration automatique des sessions actives au démarrage
🔒  Anti-flood (rate limiting) + nettoyage des sessions inactives
```

---

## ⚙️ Stack technique

| Composant | Technologie | Version |
|-----------|-------------|---------|
| Runtime | Node.js | 18+ |
| WhatsApp API | @whiskeysockets/baileys | 6.7.9 |
| Base de données | MongoDB Atlas | 7.x |
| Traitement médias | Sharp + FFmpeg | Latest |
| File de messages | p-queue | 8.x |
| Serveur web (QR) | Express | 4.x |
| Process manager | PM2 | 5.x |
| Hébergement | Koyeb Free Tier | — |

---

## 👥 Mode multi-sessions (users)

Le bot gère **deux types de sessions** :

| Type | Rôle |
|------|------|
| **main** | Numéro officiel du bot (page `/`) |
| **user** | WhatsApp personnel d'un utilisateur (page `/user`) |

### Comment un utilisateur connecte son WhatsApp

1. Ouvrir l'URL publique **`/user`**
2. Scanner le **QR code** ou utiliser le **code pairing** (numéro + code)
3. Une fois connecté : message « WhatsApp connecté ! »
4. Les chats restent normaux ; les commandes du bot sont disponibles sur ce compte

### Boutons côté user (après connexion)

| Bouton | Effet |
|--------|--------|
| **Nouvelle connexion** | Efface la session du navigateur et crée une **nouvelle** session (QR / pairing frais). L'ancienne reste côté serveur jusqu'à suppression admin. |
| **Déconnecter cette session** | Supprime la session sur le serveur **et** le stockage local du navigateur, puis propose une nouvelle connexion. |

### Persistance navigateur

- Le `sessionId` et un **jeton privé** sont stockés en **localStorage** (`prad_user_session`, `prad_user_token`)
- Seul ce navigateur peut voir le QR, demander un code ou supprimer la session (le serveur ne garde qu'une empreinte SHA-256 du jeton)
- Même appareil / même navigateur → reprise de la même session au refresh
- **Autre appareil** → nouvelle session possible (localStorage isolé)
- Un QR non scanné passe en **veille** après quelques minutes (bouton « Générer un QR » pour recommencer) ; une session jamais liée est supprimée après 15 min

---

## 🔐 Panneau administrateur

URL : **`/admin`**

Protégé par le secret **`ADMIN_SECRET`** (variable d'environnement).

### Capacités

- Liste de **toutes** les sessions (main + users)
- Statut live : connecté / offline / qr / pairing / conflict…
- **Activer / Désactiver** une session user (ferme le socket, conserve les credentials)
- **Supprimer** définitivement une session (creds inclus)
- Filtres : Tous / Connectés / Actifs / Inactifs + recherche
- Cartes de stats globales en haut de page
- Rafraîchissement auto toutes les 15 s

La session **main** ne peut pas être désactivée ni supprimée depuis le panneau.

---

## 📊 Statistiques

Pour chaque session **user**, à chaque commande exécutée :

| Champ | Description |
|-------|-------------|
| `commandCount` | Nombre total de commandes |
| `lastCommand` | Nom de la dernière commande |
| `lastCommandAt` | Horodatage de la dernière commande |
| `commandsByName` | Compteur par commande (ex. `menu×12`, `stick×5`) |

Affichées dans le tableau admin (total + top 3 des commandes).

---

## 🌐 Pages web

| Page | URL | Accès |
|------|-----|--------|
| Session bot (main) | `/` | Statut public ; **relier** le bot (QR / code) exige `ADMIN_SECRET` |
| Connexion utilisateur | `/user` | Public (jeton privé par navigateur) |
| Panneau admin | `/admin` | Secret `ADMIN_SECRET` |
| Santé (health check) | `/health` | Public (JSON) |

API admin (en-tête `x-admin-secret` uniquement — 10 échecs par IP ⇒ blocage 15 min) :

- `GET  /admin/api/main/status` — statut + QR de la session principale
- `POST /admin/api/main/wake` — régénérer un QR (session en veille)
- `POST /admin/api/main/pairing` — `{ phone }` code de pairing
- `POST /admin/api/main/reset` — effacer et recréer la session principale
- `GET  /admin/api/sessions` — liste détaillée
- `GET  /admin/api/stats` — agrégats (+ RAM, commandes en cours)
- `POST /admin/api/session/active` — `{ sessionId, active }`
- `POST /admin/api/session/remove` — `{ sessionId }`

API user (en-tête `x-session-token`) : `POST /user/create`, `POST /user/resume`, `GET /user/status/:sessionId`, `POST /user/wake`, `POST /user/pairing`, `POST /user/remove`.

------|-----|--------|
| Session bot (main) | `/` | Public |
| Connexion utilisateur | `/user` | Public |
| Panneau admin | `/admin` | Secret `ADMIN_SECRET` |
| Santé (health check) | `/health` | Public (JSON) |

API admin (header `x-admin-secret` ou query `key`) :

- `GET  /admin/api/sessions` — liste détaillée
- `GET  /admin/api/stats` — agrégats
- `POST /admin/api/session/active` — `{ sessionId, active }`
- `POST /admin/api/session/remove` — `{ sessionId }`
---

## 📋 Commandes

Préfixe par défaut : **`||`**. Voici quelque commande du bot WhatsApp

### 🌐 Générales — Disponibles partout

| Commande | Aliases | Description |
|----------|---------|-------------|
| `\|\|menu` | `start`, `accueil` | Présentation du bot avec logo |
| `\|\|help` | `aide`, `h` | Liste toutes les commandes |
| `\|\|pp` | `photo` | Photo de profil HD d'un utilisateur |
| `\|\|logo` | `3dlogo`, `makelogo` | Logo stylé (néon, or, chrome, feu…) avec slogan optionnel |

### 🛡️ Admin — Réservées aux admins de groupe

| Commande | Aliases | Description |
|----------|---------|-------------|
| `\|\|admin` | `admins` | Liste les admins du groupe |
| `\|\|upadmin` | `promouvoir` | Promeut un membre admin |
| `\|\|downadmin` | `destituer` | Destituie un admin |
| `\|\|add` | `ajouter` | Ajoute un membre dans le groupe |
| `\|\|det` | `kick` | Retire un membre du groupe |
| `\|\|all` | `tagall` | Mentionne tous les membres |
| `\|\|antilien` | `antilink` | Interdit les liens aux membres : `on 3\|5\|7`, `off`, `reset @membre` |
| `\|\|antistatus` | `antistory`, `antistatut` | Interdit les statuts de groupe aux membres : `on 3\|5\|7`, `off`, `reset @membre` |

### 🎬 Médias — Disponibles partout

| Commande | Aliases | Description |
|----------|---------|-------------|
| `\|\|stick` | `sticker`, `s` | Convertit photo/vidéo en sticker |
| `\|\|unstick` | `toimage` | Convertit sticker en image (vidéo si animé) |
| `\|\|extract` | `save` | Extrait une vue unique (photo/vidéo/audio) dans la discussion — à faire avant de l'ouvrir |
| Réaction ❇️ | — | Extraction **discrète** : la vue unique est envoyée en privé à celui qui a réagi |

### 💡 Exemples d'utilisation

```
# Créer un sticker
→ Envoyez une photo
→ Répondez-y avec : ||stick

# Extraire une vue unique
→ Recevez un média en vue unique (ne l'ouvrez pas)
→ Répondez avec : ||extract        (visible par tous)
→ ou réagissez avec ❇️             (reçue en privé, rien dans le chat)

# Photo de profil d'un membre
→ ||pp @membre

# Mentionner tout le groupe
→ ||all Réunion dans 5 minutes !

# Interdire les liens (5 avertissements avant le retrait)
→ ||antilien on 5
→ ||antilien off
```

---

## 🗂️ Structure du projet

```
Prad.bot/

├── 📁 src/
│   ├── index.js                  ← Point d'entrée
│   ├── 📁 config/
│   │   └── config.js             ← Configuration centrale
│   ├── 📁 database/
│   │   ├── connection.js         ← Connexion MongoDB
│   │   └── 📁 models/
│   │       ├── Admin.js          ← Modèle admin (permissions granulaires)
│   │       ├── Group.js          ← Modèle groupe
│   │       ├── Session.js        ← Session WhatsApp persistante
│   │       └── User.js           ← Modèle utilisateur
│   ├── 📁 sessions/
│   │   └── SessionManager.js    ← multi-sessions, active/inactive, détail admin
│   ├── 📁 handlers/
│   │   ├── messageHandler.js     ← Routeur de messages
│   │   ├── eventHandler.js       ← Événements WhatsApp (session main)
│   │   └── antiDelete.js         ← Anti-delete (toutes les sessions)
│   ├── 📁 middlewares/
│   │   ├── adminCheck.js         ← Vérification admin (LID compatible)
│   │   └── rateLimit.js          ← Anti-flood
│   ├── 📁 commands/
│   │   ├── index.js              ← Registre auto des commandes
│   │   ├── 📁 general/
│   │   │   ├── menu.js
│   │   │   ├── help.js
│   │   │   ├── logo.js
│   │   │   └── pp.js
│   │   ├── 📁 admin/
│   │   │   ├── admin.js
│   │   │   ├── upadmin.js
│   │   │   ├── downadmin.js
│   │   │   ├── add.js
│   │   │   ├── det.js
│   │   │   └── all.js
│   │   └── 📁 media/
│   │       ├── extract.js
│   │       ├── stick.js
│   │       └── unstick.js
│   └── 📁 utils/
|       ├── LogoBot.JPEG          ← Logo du bot
│       ├── logger.js             ← Journalisation Pino
│       ├── logoMaker.js          ← Rendu des logos (sharp + polices de assets/fonts)
│       ├── mediaUtils.js         ← Utilitaires médias
│       ├── messageUtils.js       ← Utilitaires messages
│       └── sessionStore.js       ← Gestion session MongoDB
├── 📁 logs/                      ← Logs (ignoré par Git)
├── 📁 temp/                      ← Fichiers temporaires (ignoré par Git)
├── .env                          ← Variables (ignoré par Git)
├── .env.example                  ← Exemple de configuration
├── .gitignore
├── ecosystem.config.js           ← Configuration PM2
├── nodemon.json                  ← Configuration Nodemon
└── package.json
```

---

## ➕ Ajouter une commande

Créer un fichier dans le bon dossier suffit :

```js
// src/commands/general/macommande.js

module.exports = {
  name:        'macommande',
  aliases:     ['mc', 'cmd'],
  description: 'Description de ma commande',
  category:    'general',       // general | admin | media

  async execute({ sock, jid, from, args, msg }) {
    await sock.sendMessage(jid, { text: '👋 Ma commande fonctionne !' });
  },
};
```

Options facultatives, appliquées automatiquement par le bot :

```js
  groupOnly:   true,   // refusée hors groupe
  privateOnly: true,   // refusée en groupe
  ownerOnly:   true,   // réservée au propriétaire (OWNER_NUMBER / compte de la session)
  heavy:       true,   // traitement lourd → file limitée (défaut pour category 'media')
  cooldown:    10,     // secondes entre deux utilisations par personne
  timeout:     120,    // secondes avant de prévenir l'utilisateur
  hidden:      true,   // absente de ||help
```

```
✅ Sauvegardez le fichier
✅ Le bot la charge automatiquement au prochain démarrage
✅ Elle apparaît dans ||help automatiquement
✅ Une erreur, un nom déjà pris ou un fichier cassé n'empêche pas le bot de démarrer
✅ Une commande qui plante ou bloque ne gêne ni les autres commandes ni les sessions
✅ Préfixez le fichier par _ pour la désactiver (ex. _test.js)
```

---

## 👤 À propos de l'auteur

<div align="center">

```
╔══════════════════════════════════════════╗
║           👨‍💻  PradSonkeng               ║
║        Développeur & data scientist      ║
║                                          ║
║   Passionné de développement,            ║
║   d'automatisation et de technologie.    ║
║   Fonction d'étude DataScience 😎        ║
║   Créateur d'outils pour                 ║
║   simplifier le quotidien.               ║
╚══════════════════════════════════════════╝
```

</div>

---

## 📜 Licence

```
MIT License — Libre d'utilisation, modification et distribution.
© 2025 PradSonkeng — Tous droits réservés.
```

---

<div align="center">

⭐ **Si ce projet vous a aidé, laissez une étoile sur GitHub !** ⭐

[![Star](https://img.shields.io/github/stars/PradSonkeng/Prad.Bot?style=flat&logo=github&color=yellow)](https://github.com/PradSonkeng/Prad.Bot)

*Fait par PradSonkeng*

</div>
