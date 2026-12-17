// utils/settingsStore.js
// Stocke les réglages de CHAQUE serveur (un fichier JSON, une entrée par serveur).
// Ça permet de tout configurer depuis Discord avec la commande /config, sans jamais
// avoir à modifier le fichier .env ni à redémarrer le bot.

const fs = require('fs');
const path = require('path');

const FILE_PATH = path.join(__dirname, '..', 'data', 'settings.json');

const DEFAULTS = {
  welcomeChannelId: null,
  leaveChannelId: null,
  modLogChannelId: null,
  ticketCategoryId: null,
  ticketStaffRoleId: null,
  honeypotChannelId: null,
  suggestionsChannelId: null, // où /suggestion poste les suggestions
  bugsChannelId: null, // où /bug envoie les rapports de bug
  minAccountAgeMs: 0, // 0 = désactivé. Sinon, les comptes plus jeunes que ça sont kick à l'arrivée.
  // Deux listes indépendantes pour les liens dans les messages :
  allowedLinks: [], // liste BLANCHE : si elle contient au moins un domaine, SEULS ces domaines sont autorisés (tout le reste est supprimé)
  blockedLinks: [], // liste NOIRE : ces domaines précis sont toujours supprimés, même si la liste blanche est vide/désactivée
  shopRoles: [], // boutique /boutique : [{ roleId, price }]
  aiChannelId: null, // salon où l'IA répond à tous les messages (/ia salon)
  aiPersona: null, // personnalité de l'IA (/ia personnalite), null = normale
  aiMention: true, // l'IA répond quand on mentionne le bot (/ia mention)
  automod: null, // réglages de /configall, catégorie Automod (mots interdits, majuscules, invitations, sanctions)
  tempVoiceTriggerId: null, // salon vocal "➕ Créer" de /vocal-temporaire
};

function readAll() {
  try {
    const raw = fs.readFileSync(FILE_PATH, 'utf8');
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function writeAll(data) {
  fs.mkdirSync(path.dirname(FILE_PATH), { recursive: true });
  fs.writeFileSync(FILE_PATH, JSON.stringify(data, null, 2));
}

/**
 * @param {string} guildId
 * @returns {typeof DEFAULTS} les réglages du serveur (avec valeurs par défaut si jamais configuré)
 */
function getSettings(guildId) {
  const data = readAll();
  return { ...DEFAULTS, ...(data[guildId] || {}) };
}

/**
 * Met à jour un ou plusieurs champs pour un serveur, sans toucher aux autres.
 * @param {string} guildId
 * @param {Partial<typeof DEFAULTS>} patch
 */
function updateSettings(guildId, patch) {
  const data = readAll();
  data[guildId] = { ...DEFAULTS, ...(data[guildId] || {}), ...patch };
  writeAll(data);
  return data[guildId];
}

module.exports = { getSettings, updateSettings, DEFAULTS };
