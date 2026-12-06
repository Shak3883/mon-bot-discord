// utils/warnStore.js
// Stocke les avertissements (/warn) de chaque membre, par serveur, dans un fichier JSON.

const fs = require('fs');
const path = require('path');

const FILE_PATH = path.join(__dirname, '..', 'data', 'warnings.json');

function readAll() {
  try {
    return JSON.parse(fs.readFileSync(FILE_PATH, 'utf8'));
  } catch {
    return {};
  }
}

function writeAll(data) {
  fs.mkdirSync(path.dirname(FILE_PATH), { recursive: true });
  fs.writeFileSync(FILE_PATH, JSON.stringify(data, null, 2));
}

/**
 * @returns {Array<{reason: string, moderator: string, date: number}>}
 */
function getWarnings(guildId, userId) {
  const data = readAll();
  return data[guildId]?.[userId] || [];
}

/**
 * Ajoute un avertissement et renvoie la liste à jour.
 */
function addWarning(guildId, userId, reason, moderatorTag) {
  const data = readAll();
  if (!data[guildId]) data[guildId] = {};
  if (!data[guildId][userId]) data[guildId][userId] = [];
  data[guildId][userId].push({ reason, moderator: moderatorTag, date: Date.now() });
  writeAll(data);
  return data[guildId][userId];
}

/**
 * Efface tous les avertissements d'un membre (ex: après une sanction ou une remise à zéro).
 */
function clearWarnings(guildId, userId) {
  const data = readAll();
  if (data[guildId]) delete data[guildId][userId];
  writeAll(data);
}

module.exports = { getWarnings, addWarning, clearWarnings };
