// config.js
// Toutes les valeurs "réglables" du bot sont centralisées ici.
// Ça évite d'avoir à fouiller dans tous les fichiers pour changer un réglage.

require('dotenv').config();

// ───── Choix du fournisseur d'IA ─────
const AI_PROVIDERS = {
  groq: {
    keyEnv: 'GROQ_API_KEY',
    // Groq a retiré llama-3.3-70b-versatile le 16/08/2026 : on utilise les modèles gpt-oss (le 2e sert de secours).
    models: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'],
    url: 'https://api.groq.com/openai/v1/chat/completions',
    format: 'openai',
  },
  mistral: {
    keyEnv: 'MISTRAL_API_KEY',
    models: ['mistral-small-latest'],
    url: 'https://api.mistral.ai/v1/chat/completions',
    format: 'openai',
  },
  anthropic: {
    keyEnv: 'ANTHROPIC_API_KEY',
    models: ['claude-haiku-5-5'],
    url: 'https://api.anthropic.com/v1/messages',
    format: 'anthropic',
  },
};

function aiSettings() {
  // AI_PROVIDER force un choix ; sinon on prend le premier fournisseur dont la clé est renseignée.
  const wanted = (process.env.AI_PROVIDER || '').toLowerCase();
  const provider =
    AI_PROVIDERS[wanted] ? wanted : Object.keys(AI_PROVIDERS).find((name) => process.env[AI_PROVIDERS[name].keyEnv]) || 'groq';
  const def = AI_PROVIDERS[provider];

  return {
    provider,
    format: def.format,
    url: def.url,
    keyEnv: def.keyEnv,
    apiKey: process.env[def.keyEnv] || null,
    // AI_MODEL (sur Render) passe en premier ; si un modèle est retiré, le bot essaie automatiquement le suivant.
    models: [...new Set([process.env.AI_MODEL, ...def.models].filter(Boolean))],
    maxTokens: 1500, // longueur maximale d'une réponse (les modèles "gpt-oss" comptent aussi leur réflexion dedans)
    // Garde-fou : nombre maximum de messages IA par jour et par serveur.
    dailyLimitPerGuild: parseInt(process.env.AI_DAILY_LIMIT, 10) || 150,
  };
}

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

  // --- IA conversationnelle (voir /ia) ---
  // Fournisseurs gratuits (sans carte bancaire) : Groq ou Mistral. Payant : Anthropic (Claude).
  // Il suffit de mettre UNE clé sur Render (Environment) : GROQ_API_KEY, MISTRAL_API_KEY ou ANTHROPIC_API_KEY.
  ai: aiSettings(),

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
