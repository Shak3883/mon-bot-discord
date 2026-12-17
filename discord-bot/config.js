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
  // Tous les fournisseurs dont une clé est présente sur Render sont utilisés : si l'un est saturé
  // ou en panne, le bot passe automatiquement au suivant. AI_PROVIDER choisit celui qu'on essaie en premier.
  const wanted = (process.env.AI_PROVIDER || '').toLowerCase();
  const names = [...(AI_PROVIDERS[wanted] ? [wanted] : []), ...Object.keys(AI_PROVIDERS).filter((n) => n !== wanted)];

  const candidates = [];
  for (const name of names) {
    const def = AI_PROVIDERS[name];
    const apiKey = process.env[def.keyEnv];
    if (!apiKey) continue;

    // AI_MODEL (sur Render) passe en premier chez le premier fournisseur.
    const models = [...new Set([...(candidates.length === 0 ? [process.env.AI_MODEL] : []), ...def.models].filter(Boolean))];
    for (const model of models) {
      candidates.push({ id: `${name}/${model}`, provider: name, format: def.format, url: def.url, keyEnv: def.keyEnv, apiKey, model });
    }
  }

  return {
    candidates,
    provider: candidates[0]?.provider || 'groq',
    keyEnv: candidates[0]?.keyEnv || 'GROQ_API_KEY',
    maxTokens: 1500, // longueur maximale d'une réponse (les modèles "gpt-oss" comptent aussi leur réflexion dedans)
    // Limite de messages IA par jour et par serveur. 0 = aucune limite de la part du bot
    // (seules restent celles du fournisseur gratuit). Mets AI_DAILY_LIMIT=300 sur Render pour en fixer une.
    dailyLimitPerGuild: parseInt(process.env.AI_DAILY_LIMIT, 10) || 0,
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

  // --- Vocal : voix de synthèse gratuite (Edge TTS) ---
  // VOICE_TTS_VOICE change la voix (ex. fr-FR-HenriNeural). Si tu n'entends rien en vocal, mets VOICE_TTS_MODE=mp3.
  voice: {
    // Voix française standard masculine par défaut ; modifiable avec VOICE_TTS_VOICE sur Render.
    voice: process.env.VOICE_TTS_VOICE || 'fr-FR-HenriNeural',
    mode: process.env.VOICE_TTS_MODE === 'mp3' ? 'mp3' : 'opus',
    // La même clé Groq suffit pour transcrire la voix et pour l'IA.
    speechApiKey: process.env.GROQ_API_KEY || process.env.GROQ_SPEECH_API_KEY || null,
    speechModel: process.env.GROQ_STT_MODEL || 'whisper-large-v3-turbo',
  },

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
