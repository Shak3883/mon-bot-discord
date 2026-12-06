# 🤖 Mon Bot Discord — Modération

Bot de modération Discord fait maison : `/kick`, `/ban`, `/tempban`, `/mute`, `/unmute`,
gestion des rôles (`/role`), anti-spam automatique, et messages d'arrivée/départ.

---

## 1. Créer l'application Discord

1. Va sur https://discord.com/developers/applications et clique sur **"New Application"**.
   Donne-lui un nom (ce sera le nom du bot).
2. Dans le menu de gauche, va dans **"Bot"**.
   - Clique sur **"Reset Token"** pour générer le token, puis **copie-le** (tu ne pourras
     le revoir qu'une fois). C'est ta variable `DISCORD_TOKEN`. **Ne le partage jamais.**
   - Un peu plus bas, active ces deux options (**Privileged Gateway Intents**) :
     - ✅ **Server Members Intent** (nécessaire pour la bienvenue/départ et les rôles)
     - ✅ **Message Content Intent** (nécessaire pour l'anti-spam)
3. Dans **"General Information"**, copie l'**"Application ID"** : c'est ta variable `CLIENT_ID`.

## 2. Inviter le bot sur ton serveur

1. Toujours dans le Developer Portal, va dans **"OAuth2" > "URL Generator"**.
2. Coche les scopes :
   - ✅ `bot`
   - ✅ `applications.commands`
3. Dans **"Bot Permissions"**, coche :
   - Kick Members, Ban Members, Moderate Members (timeout), Manage Roles, Manage Messages,
     Send Messages, Embed Links, Read Message History, View Channels.
   - (Plus simple : coche directement **"Administrator"** si c'est ton propre serveur perso.)
4. Copie l'URL générée en bas de page, ouvre-la dans ton navigateur, choisis ton serveur et
   valide.
5. ⚠️ Important : dans les paramètres de rôles de ton serveur, **monte le rôle du bot le
   plus haut possible** (juste en dessous du tien). Sinon il ne pourra pas bannir/muter/gérer
   les rôles de membres qui ont un rôle plus élevé que lui.

## 3. Configurer le projet

1. Installe [Node.js](https://nodejs.org) (version 18 ou plus) si ce n'est pas déjà fait.
2. Dans le dossier du projet, installe les dépendances :
   ```bash
   npm install
   ```
3. Copie `.env.example` en `.env` :
   ```bash
   cp .env.example .env
   ```
4. Ouvre `.env` et remplis au minimum `DISCORD_TOKEN` et `CLIENT_ID`.
   - `GUILD_ID` (l'ID de ton serveur) est optionnel mais recommandé pendant les tests : les
     commandes apparaissent alors instantanément au lieu d'attendre jusqu'à 1h.
   - Pour récupérer un ID (serveur, salon...) : Discord > Paramètres > Avancés > active le
     **"Mode développeur"**, puis clic droit sur l'élément > **"Copier l'identifiant"**.

## 4. Lancer le bot en local (pour tester)

```bash
npm run deploy   # enregistre les commandes slash auprès de Discord (à refaire si tu en modifies)
npm start        # démarre le bot
```

Sur ton serveur, tape `/ping` : si le bot répond, tout fonctionne. 🎉

---

## 5. Héberger le bot gratuitement (pour qu'il tourne 24h/24)

Tant que ton PC tourne et exécute `npm start`, le bot est en ligne — mais dès que tu l'éteins,
il se déconnecte. Pour qu'il reste en ligne en permanence **sans payer**, voici les options
réalistes (ce domaine change souvent, vérifie les conditions actuelles avant de t'engager) :

### Option recommandée : Render.com (gratuit, sans carte bancaire)

Render offre un plan gratuit pour les "Web Services". Son seul défaut : il se met en veille
après ~15 minutes sans trafic HTTP. Comme notre bot inclut un mini serveur web intégré
(`server.js`), on peut contourner ça avec un "ping" régulier gratuit.

1. **Mets le code sur GitHub** (gratuit) :
   - Crée un compte sur https://github.com si tu n'en as pas.
   - Crée un nouveau dépôt (repository), par exemple `mon-bot-discord`.
   - Depuis le dossier du projet :
     ```bash
     git init
     git add .
     git commit -m "Premier commit"
     git branch -M main
     git remote add origin https://github.com/TON-PSEUDO/mon-bot-discord.git
     git push -u origin main
     ```
   - ⚠️ Vérifie bien que le fichier `.gitignore` est présent avant de pousser : il empêche
     ton `.env` (donc ton token secret) d'être envoyé sur GitHub.

2. **Crée le service sur Render** :
   - Va sur https://render.com, crée un compte gratuit, clique sur **"New +" > "Web Service"**.
   - Connecte ton compte GitHub et choisis le dépôt que tu viens de créer.
   - Render détecte Node.js automatiquement. Renseigne :
     - **Build Command** : `npm install`
     - **Start Command** : `npm start`
     - **Instance Type** : `Free`
   - Dans l'onglet **"Environment"**, ajoute tes variables (les mêmes que dans ton `.env` :
     `DISCORD_TOKEN`, `CLIENT_ID`, `GUILD_ID`, `WELCOME_CHANNEL_ID`, etc.) — **sauf `PORT`**,
     Render la fournit automatiquement.
   - Clique sur **"Create Web Service"**. Au bout de quelques minutes, les logs doivent
     afficher `✅ Connecté en tant que ...`.
   - Pense aussi à lancer `npm run deploy` **une fois** (en local, avec ton `.env` rempli)
     pour enregistrer les commandes slash auprès de Discord.

3. **Empêche le service de s'endormir** (gratuit) :
   - Crée un compte sur https://uptimerobot.com (ou https://cron-job.org).
   - Ajoute un nouveau "monitor" de type HTTP(s), avec l'URL de ton service Render
     (visible en haut de la page Render, du style `https://mon-bot-discord.onrender.com`),
     et un intervalle de vérification de **5 à 10 minutes**.
   - Ce service va "visiter" ton bot régulièrement, ce qui l'empêche de s'endormir.

### Autres options

- **Oracle Cloud Free Tier** : des machines virtuelles réellement gratuites à vie (pas
  d'arrêt automatique), mais l'inscription demande une carte bancaire (non débitée) et la
  configuration est plus technique (tu gères un vrai serveur Linux). Idéal si tu veux
  apprendre et avoir quelque chose de plus robuste.
- **Ton propre ordinateur / un vieux PC / un Raspberry Pi**, allumé en permanence avec
  `npm start` lancé dedans (idéalement via `pm2` pour qu'il redémarre tout seul en cas de
  plantage). 100% gratuit (juste l'électricité), mais le bot est hors ligne si tu éteins
  la machine ou coupes le Wi-Fi/Internet.

Je te conseille de commencer avec **Render + UptimeRobot** : c'est gratuit, sans carte
bancaire, et suffisant pour un serveur Discord perso ou une petite communauté.

---

## 6. Les commandes disponibles

| Commande | Permission requise | Description |
|---|---|---|
| `/ping` | Aucune | Vérifie que le bot répond |
| `/kick membre [raison]` | Expulser des membres | Expulse un membre |
| `/ban membre [raison] [supprimer_messages]` | Bannir des membres | Bannit définitivement |
| `/tempban membre duree [raison]` | Bannir des membres | Bannit X temps puis débannit automatiquement |
| `/mute membre duree [raison]` | Modérer les membres | Timeout (muet) temporaire |
| `/unmute membre` | Modérer les membres | Retire le timeout |
| `/role ajouter membre role` | Gérer les rôles | Ajoute un rôle |
| `/role retirer membre role` | Gérer les rôles | Retire un rôle |

Formats de durée acceptés : `30s`, `10m`, `2h`, `1d`, `1w`.

## 7. Anti-spam (automatique, rien à configurer)

Si un membre (non-modérateur) envoie plus de 5 messages en moins de 7 secondes, ou met plus
de 6 mentions dans un seul message, le bot :
1. supprime le message en trop,
2. le met en timeout 5 minutes,
3. prévient dans le salon et dans le salon de logs (si configuré).

Tu peux ajuster ces réglages dans `config.js`, section `antiSpam`.

## 8. Tout configurer depuis Discord avec `/config`

Plus besoin de toucher au `.env` ni de redéployer pour changer un salon ! Utilise directement
sur ton serveur (réservé aux administrateurs) :

| Commande | Effet |
|---|---|
| `/config voir` | Affiche toute la configuration actuelle |
| `/config bienvenue #salon` | Salon des messages de bienvenue |
| `/config depart #salon` | Salon des messages de départ |
| `/config logs #salon` | Salon où sont loggées toutes les actions de modération |
| `/config ticket-categorie categorie` | Catégorie où seront créés les salons de tickets |
| `/config ticket-staff @role` | Rôle qui peut voir/gérer les tickets |
| `/config honeypot #salon` | Salon piège anti-bot (voir section 10) |
| `/config age-minimum jours` | Anti-raid : kick les comptes Discord trop récents à l'arrivée |
| `/config lien-autoriser domaine.com` | Autorise ce domaine dans les messages |
| `/config lien-retirer domaine.com` | Retire ce domaine de la liste autorisée |

Ces réglages sont sauvegardés dans `data/settings.json` sur Render et survivent aux
redémarrages. ⚠️ Pense bien à activer **"Auto-Deploy"** sur Render si ce n'est pas déjà le
cas, sinon un simple changement de code ne se déploie pas tout seul — mais les réglages
`/config`, eux, n'ont jamais besoin de redéploiement.

## 9. Nouvelles commandes

Le modèle `/setup-serveur` comprend les rôles **Owner**, **Admin**, **Head Staff**, **Staff**, **Modérateur**, **Support**, **VIP**, **Membres** et **Nouveau**, ainsi que des catégories d’accueil, communauté, Beat a Beast, support, vocaux, équipe et administration. Les rôles Owner/Admin ne sont pas attribués automatiquement : réserve-les aux personnes de confiance.

| Commande | Description |
|---|---|
| `/say message [salon]` | Fait dire un message au bot |
| `/dm-say utilisateur message` | Envoie un message privé à un utilisateur via le bot |
| `/setup-serveur` | Crée une structure complète avec 9 rôles, catégories, salons et permissions |
| `/delete-all` | Propose de supprimer les salons et rôles après confirmation explicite |
| `/ticket-setup #salon` | Poste le panneau "Ouvrir un ticket" dans un salon |
| `/giveaway start prix duree [gagnants] [salon]` | Lance un giveaway |
| `/giveaway end message_id` | Termine un giveaway immédiatement |
| `/giveaway reroll message_id` | Retire un nouveau gagnant |
| `/userinfo [membre]` | Infos sur un membre |
| `/serverinfo` | Infos sur le serveur |
| `/avatar [membre]` | Affiche une photo de profil en grand |
| `/pileouface`, `/de`, `/sondage` | Petites commandes fun |

**Pour les tickets**, fais d'abord `/config ticket-categorie` (choisis ou crée une catégorie
dédiée, ex: "📩 Tickets"), optionnellement `/config ticket-staff`, puis `/ticket-setup` dans
le salon de ton choix.

**Pour les giveaways**, le bouton "Participer" fonctionne même si le bot redémarre entre
temps : le tirage au sort se fait automatiquement à l'heure prévue.

## 10. Anti-raid : le honeypot (salon piège)

Un "honeypot" est un salon caché aux membres normaux, mais visible par tout le monde "par
défaut" (donc aussi par les bots/raideurs qui ne respectent pas les permissions fines, ou
par un raid qui spam tous les salons visibles). Si quelqu'un y écrit, il est banni
instantanément.

1. Crée un salon texte, par exemple nommé "verification" ou "regles" (un nom qui donne
   envie d'y écrire).
2. Dans les permissions de ce salon, **retire la permission "Voir le salon"** pour tes rôles
   de membres normaux/vérifiés — seuls `@everyone` (les tout nouveaux arrivants avant
   d'avoir un rôle) et tes rôles d'admin/bot doivent pouvoir le voir.
3. Fais `/config honeypot #ce-salon`.

Résultat : un membre légitime ne verra jamais ce salon une fois vérifié, donc n'y écrira
jamais. Un bot de raid qui spam sans discernement tombera dedans et sera banni aussitôt.

## 12. L'IA conversationnelle (`/ia`)

Le bot embarque une vraie IA : elle comprend ce que tu écris et répond librement, sans
réponses pré-enregistrées. Elle peut fonctionner **gratuitement**, sans carte bancaire.

**Activation gratuite avec Groq (une seule fois)**
1. Crée un compte sur console.groq.com, puis va dans **API Keys → Create API Key** et copie la clé.
2. Sur Render > ton service > **Environment**, ajoute `GROQ_API_KEY` = ta clé.
3. Render redéploie. C'est prêt.

Alternative gratuite : **Mistral** (console.mistral.ai, clé dans `MISTRAL_API_KEY`).
Option payante, plus intelligente : **Anthropic / Claude** (`ANTHROPIC_API_KEY`).
Si tu mets plusieurs clés (par exemple Groq ET Mistral), le bot les utilise toutes : quand l'une est
saturée, il passe automatiquement à l'autre. `AI_PROVIDER` (`groq`, `mistral` ou `anthropic`) choisit celui essayé en premier.

Réglages optionnels : `AI_MODEL` pour imposer un modèle (par défaut sur Groq : `openai/gpt-oss-120b`, avec `openai/gpt-oss-20b` en secours si un modèle est retiré),
`AI_DAILY_LIMIT` si tu veux fixer une limite quotidienne de messages par serveur (aucune par défaut).
Les paliers gratuits ont leurs propres limites et peuvent changer : regarde la page « Limits »
de ta console.

**Utilisation**
| Commande | Qui | Description |
|---|---|---|
| `/ia parler message` | Tout le monde | Discute avec l'IA |
| `@bot ta question` | Tout le monde | Même chose en mentionnant le bot (`/ia mention` pour couper) |
| `/ia salon #salon` | Gérer le serveur | L'IA répond à TOUS les messages de ce salon. Un message qui commence par `//` est ignoré |
| `/ia personnalite style` | Gérer le serveur | Normal, Démon 😈, Pirate, Sage, Humoristique, ou un texte libre |
| `/ia reset` | Tout le monde | Efface la mémoire de la conversation du salon |

L'IA retient les ~20 derniers messages du salon (effacés après 1h d'inactivité ou au redémarrage).
Garde-fou : 3 secondes minimum entre deux messages d'un même membre (anti-spam). Le bot n'impose
aucune limite par jour ; seul le quota du fournisseur peut en poser une.

## 11. Pour aller plus loin

- Toute commande se trouve dans un seul fichier dans `/commands` — tu peux copier-coller
  un fichier existant pour créer la tienne facilement.
- Après avoir modifié ou ajouté une commande (nouveau fichier dans `/commands`, ou
  changement des options d'une commande existante), relance `npm run deploy`.
- Si d'anciennes commandes inconnues traînent dans le menu `/` de Discord (par exemple
  créées avec un autre outil avant), lance `npm run clear-commands` une fois (après avoir
  rempli `GUILD_ID` dans ton `.env`), puis `npm run deploy` pour tout réenregistrer proprement.
