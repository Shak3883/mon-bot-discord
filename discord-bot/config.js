// config.js
// Toutes les valeurs "réglables" du bot sont centralisées ici.
// Ça évite d'avoir à fouiller dans tous les fichiers pour changer un réglage.

require('dotenv').config();

module.exports = {
  token: process.env.DISCORD_TOKEN,
  clientId: process.env.CLIENT_ID,
  // GUILD_ID est conservé pour l'ancien script clear-commands.js.
  // Le déploiement actuel publie les commandes séparément sur chaque serveur et ignore cette valeur.
  guildId: process.env.GUILD_ID || null,

  welcomeChannelId: process.env.WELCOME_CHANNEL_ID || null,
  leaveChannelId: process.env.LEAVE_CHANNEL_ID || process.env.WELCOME_CHANNEL_ID || null,
  modLogChannelId: process.env.MOD_LOG_CHANNEL_ID || null,

  port: process.env.PORT || 3000,

  // --- Réglages de l'anti-spam ---
  antiSpam: {
    // Nombre de messages...
    maxMessages: 5,
    // ...autorisés sur cette fenêtre de temps (en millisecondes)
    windowMs: 7000,
    // Durée du timeout (mute) appliqué si le seuil est dépassé (en millisecondes)
    timeoutMs: 5 * 60 * 1000, // 5 minutes
    // Nombre maximum de mentions (@membre) dans un seul message avant d'être considéré comme spam
    maxMentions: 6,
  },

  // Couleurs utilisées pour les embeds (messages "encadrés")
  colors: {
    success: 0x57f287,
    error: 0xed4245,
    warning: 0xfee75c,
    info: 0x5865f2,
  },
};
