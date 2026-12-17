// utils/tempbanStore.js
// Garde la liste des bans temporaires en cours dans un petit fichier JSON.
// Utile car un hébergeur gratuit peut redémarrer le bot : sans ça, on "oublierait"
// qu'un membre doit être débanni automatiquement.

const fs = require('fs');
const path = require('path');

const FILE_PATH = path.join(__dirname, '..', 'data', 'tempbans.json');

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
 * Enregistre un ban temporaire.
 * @param {string} guildId
 * @param {string} userId
 * @param {number} unbanAtTimestamp  Date.now() + durée, en ms
 */
function addTempban(guildId, userId, unbanAtTimestamp) {
  const data = readAll();
  if (!data[guildId]) data[guildId] = {};
  data[guildId][userId] = unbanAtTimestamp;
  writeAll(data);
}

function removeTempban(guildId, userId) {
  const data = readAll();
  if (data[guildId]) {
    delete data[guildId][userId];
    writeAll(data);
  }
}

/**
 * @returns {{guildId: string, userId: string, unbanAt: number}[]} tous les bans temporaires en cours
 */
function listAll() {
  const data = readAll();
  const result = [];
  for (const guildId of Object.keys(data)) {
    for (const userId of Object.keys(data[guildId])) {
      result.push({ guildId, userId, unbanAt: data[guildId][userId] });
    }
  }
  return result;
}

module.exports = { addTempban, removeTempban, listAll };
