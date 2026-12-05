# 📖 Manuel d'utilisation — PRAD$BOT

> Guide complet pour les utilisateurs et les connexions multi-sessions

---

## 🚀 Comment démarrer

### Option A — Contacter le bot (session principale)

Cliquez sur ce lien depuis votre téléphone :

```
https://wa.me/672039320?text=||menu
```

Ou enregistrez le numéro du bot dans vos contacts et envoyez :
```
||menu
```

### Option B — Connecter **votre** WhatsApp (mode user)

1. Ouvrez la page **connexion utilisateur** de l'application (URL `/user` fournie par l'admin).
2. Choisissez **QR Code** ou **Code Pairing**.
3. Scannez / saisissez le code dans WhatsApp → **Appareils liés**.
4. Quand « WhatsApp connecté ! » s'affiche, votre compte peut utiliser les commandes du bot.

Vos conversations restent normales. Le bot s'ajoute comme « appareil lié ».

---

## 👥 Mode multi-sessions (utilisateur)

Plusieurs personnes peuvent connecter **leur propre** numéro via `/user`, chacune avec une session indépendante.

### Boutons sur la page user (après connexion)

| Bouton | À quoi ça sert |
|--------|----------------|
| **Nouvelle connexion** | Démarre une **nouvelle** session sur cet appareil (nouveau QR). L'ancienne session peut rester active côté serveur jusqu'à suppression par l'admin. |
| **Déconnecter cette session** | Supprime **cette** session sur le serveur et sur le navigateur, puis propose une nouvelle connexion. |

### Comportement par appareil

- **Même téléphone / même navigateur** : en rafraîchissant la page, la session déjà liée est reprise (stockage local du navigateur).
- **Autre appareil** : le navigateur n'a pas la session → une **nouvelle** connexion est proposée.

Si la page affiche toujours « connecté » alors que vous voulez un autre numéro : utilisez **Nouvelle connexion** ou **Déconnecter cette session**.

---

## 📋 Liste complète des commandes

Préfixe : **`||`**

---

### 🌐 COMMANDES GÉNÉRALES

Disponibles en privé et en groupe (session bot ou session user).

---

#### `||menu`

**Aliases :** `||start` `||accueil`

Présentation du bot (logo, version, infos).


---

## 📋 Liste complète des commandes

---

### 🌐 COMMANDES GÉNÉRALES
> Disponibles partout — en privé et en groupe

---

#### `||menu`
**Aliases :** `||start` `||accueil`

Affiche la présentation du bot avec son logo, sa version et les infos de l'auteur.

```
Vous        → ||menu
Bot         → 🖼️ [Logo] + présentation complète
```

---

#### `||help`
**Aliases :** `||aide` `||h`

Affiche la liste complète de toutes les commandes disponibles avec leur description.

```
Vous  → ||help
Bot   → 📋 Liste de toutes les commandes
```

---

#### `||pp`
**Aliases :** `||photo` `||profilepic`

Affiche la photo de profil d'un utilisateur en haute résolution.

```
# Votre propre photo
||pp

# Photo d'un autre membre (en le mentionnant)
||pp @membre

# Photo par numéro
||pp 237XXXXXXXXX
```

> ⚠️ Si la photo est privée, le bot l'indiquera.

---

#### `||logo`
**Aliases :** `||3dlogo` `||makelogo`

Crée un logo carré (1024×1024) avec votre texte et, si vous voulez, un slogan.

```
# Style choisi au hasard
||logo Prad Bot

# Style au choix + slogan (après la barre |)
||logo or Café Élégance | Depuis 1998

# Liste des styles
||logo styles
```

Styles : `neon`, `or`, `chrome`, `feu`, `graffiti`, `pop`, `minimal`, `elegant`.

> Texte : 40 caractères max, slogan : 50 max. Les emoji sont retirés (les polices du logo ne les contiennent pas).

---

### 🎬 COMMANDES MÉDIAS
> Disponibles partout — en privé et en groupe

---

#### `||stick`
**Aliases :** `||sticker` `||s`

Convertit une photo ou vidéo en sticker WhatsApp.

```
Méthode :
1. Envoyez ou transférez une photo / vidéo
2. Répondez à ce message avec : ||stick
3. Le bot envoie le sticker ✅
```

> 💡 Pour les vidéos, ffmpeg doit être installé sur le serveur.
> La vidéo est limitée à 7 secondes.

---

#### `||unstick`
**Aliases :** `||desticker` `||toimage`

Convertit un sticker en image (PNG). Si le sticker est animé, le bot renvoie une vidéo.

```
Méthode :
1. Recevez ou trouvez un sticker
2. Répondez au sticker avec : ||unstick
3. Le bot envoie l'image (ou la vidéo, pour un sticker animé) ✅
```

---

#### `||extract`
**Aliases :** `||save` `||extraire`

Extrait un média envoyé en **vue unique** (photo, vidéo ou audio / note vocale).

```
Méthode :
1. Recevez un média en vue unique 👁️ — NE L'OUVREZ PAS
2. Répondez à ce message avec : ||extract
3. Le bot vous renvoie le média ✅
```

> ⚠️ Dès qu'une vue unique est **ouverte** sur le téléphone, WhatsApp efface sa clé :
> elle n'est alors plus récupérable. Répondez-y toujours *avant* de l'ouvrir.
>
> 💡 Fonctionne aussi sur les médias normaux.
>
> Le média extrait est **visible par tous** les membres de la discussion.
> Pour une extraction discrète, utilisez la réaction ❇️ ci-dessous.

---

#### Réaction ❇️ — extraction discrète d'une vue unique

Réagissez avec **❇️** à une vue unique (photo, vidéo ou audio) : le média vous est
envoyé **en privé**, lisible normalement. Rien n'est envoyé dans la discussion d'origine.

```
Méthode :
1. Recevez un média en vue unique 👁️ — NE L'OUVREZ PAS
2. Appuyez longuement dessus et réagissez avec ❇️
3. Le média arrive :
   • dans votre discussion « Moi » si c'est vous qui avez réagi ;
   • dans la discussion privée avec le bot pour un autre participant.
```

> ⚠️ La réaction reste visible dans la discussion (comme toute réaction WhatsApp),
> mais le média n'est envoyé qu'à la personne qui a réagi.
> L'emoji se change avec la variable `VIEW_ONCE_EMOJI`.

---

### 🛡️ COMMANDES ADMIN
> Réservées aux administrateurs du groupe uniquement

---

#### `||admin`
**Aliases :** `||admins` `||listadmin`

Affiche la liste de tous les administrateurs du groupe.

```
||admin

→ 🛡️ Admins du groupe "Nom du groupe"
   1. @Admin1 👑
   2. @Admin2 🛡️
```

---

#### `||upadmin`
**Aliases :** `||promouvoir` `||makeadmin`

Promeut un membre au rang d'administrateur.

```
Méthode :
1. Mentionnez le membre à promouvoir
   ||upadmin @membre

→ ✅ @membre est maintenant admin du groupe !
```

> ⚠️ Le bot doit être admin du groupe pour exécuter cette commande.

---

#### `||downadmin`
**Aliases :** `||destituer` `||demote`

Destituie un administrateur et le rend simple membre.

```
||downadmin @admin

→ ⬇️ @admin a été retiré des admins.
```

> ⚠️ Le bot doit être admin du groupe.

---

#### `||add`
**Aliases :** `||ajouter`

Ajoute un nouveau membre dans le groupe.

```
||add 237XXXXXXXXX

→ ✅ Membre ajouté avec succès.
```

**Codes de réponse possibles :**
```
✅ 200 → Ajouté avec succès
❌ 403 → Ce membre a bloqué les ajouts
❌ 408 → Numéro introuvable sur WhatsApp
```

> ⚠️ Le bot doit être admin du groupe.

---

#### `||det`
**Aliases :** `||kick` `||retirer` `||remove`

Retire un membre du groupe.

```
||det @membre

→ 🚪 @membre a été retiré du groupe.
```

> ⚠️ Le bot doit être admin du groupe.

---

#### `||all`
**Aliases :** `||tagall` `||everyone` `||touslemonde`

Mentionne tous les membres du groupe avec un message.

```
# Sans message
||all

# Avec message personnalisé
||all Réunion importante dans 10 minutes !

→ 📢 Réunion importante dans 10 minutes !
   @Membre1 @Membre2 @Membre3 ...
```

> ⚠️ Réservé aux admins — utilisez avec modération.

---

#### `||antilien`
**Aliases :** `||antilink` `||antiliens`

Interdit l'envoi de liens aux membres du groupe. Les admins peuvent toujours en envoyer.

```
||antilien on 5        → active avec 5 avertissements (choix : 3, 5 ou 7 ; 3 par défaut)
||antilien off         → désactive et efface les avertissements
||antilien reset @membre → efface les avertissements d'un membre
||antilien             → affiche l'état actuel
```

Quand un membre envoie un lien (texte, légende de photo/vidéo/document, ou message modifié pour y ajouter un lien) :
```
1. Le message est supprimé
2. Le membre reçoit un avertissement : ⚠️ Avertissement 1/5
3. Au dernier avertissement (5/5), il est prévenu que la prochaine fois sera la dernière
4. À l'infraction suivante, il est retiré du groupe
```

> ⚠️ Le bot doit être admin du groupe.

---

#### `||antistatus`
**Aliases :** `||antistory` `||antistatut`

Interdit aux membres de publier des statuts (stories) dans le groupe, ou de mentionner le groupe dans leur statut. Les admins ne sont pas concernés.

```
||antistatus on 3        → active avec 3 avertissements (choix : 3, 5 ou 7)
||antistatus off         → désactive et efface les avertissements
||antistatus reset @membre → efface les avertissements d'un membre
||antistatus             → affiche l'état actuel
```

Même fonctionnement que `||antilien` : suppression, avertissements, puis retrait du groupe.

> ⚠️ Le bot doit être admin du groupe.

---

## ❓ Questions fréquentes

**Q : Le bot ne répond pas, que faire ?**
```
→ Vérifiez que vous utilisez le bon préfixe : ||
→ Vérifiez votre connexion internet
→ Réessayez dans quelques secondes
```

**Q : J'essaie une commande admin mais le bot dit "Réservé aux admins"**
```
→ Vous devez être administrateur du groupe
→ Le bot doit aussi être administrateur du groupe
→ Demandez au créateur du groupe de vous/le promouvoir
```

**Q : ||stick ne fonctionne pas sur ma vidéo**
```
→ La vidéo doit faire moins de 7 secondes
→ Répondez bien directement à la vidéo
→ Formats supportés : MP4, AVI, MOV
```

**Q : La photo de profil avec ||pp est introuvable**
```
→ L'utilisateur a sa photo en privé
→ Vous devez être dans ses contacts pour la voir
```

**Q : Comment savoir si le bot est en ligne ?**
```
→ Envoyez ||menu
→ Si pas de réponse après 30s → bot hors ligne
→ Contactez l'administrateur du bot
```

---

## 📞 Support

Pour toute question ou problème :

```
👨‍💻 Développeur  : PradSonkeng
🐙 GitHub       : https://github.com/PradSonkeng
💬 WhatsApp     : https://wa.me/658130830
```

---

<div align="center">

*Manuel d'utilisation — PRAD\$BOT v2.0.0*
*Fait par PradSonkeng*

</div>
