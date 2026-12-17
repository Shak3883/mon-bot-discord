// utils/economyStore.js
// Stocke, pour chaque membre de chaque serveur : son solde d'argent, son XP/niveau,
// et la dernière fois qu'il a touché sa récompense quotidienne ou gagné de l'XP.
// Un fichier JSON, comme les autres "Store" du projet.

const fs = require('fs');
const path = require('path');

const FILE_PATH = path.join(__dirname, '..', 'data', 'economy.json');

const DEFAULT_USER = {
  balance: 0,
  xp: 0,
  level: 0,
  lastDaily: 0,
  lastXpGain: 0,
};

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

function getUser(guildId, userId) {
  const data = readAll();
  return { ...DEFAULT_USER, ...(data[guildId]?.[userId] || {}) };
}

function updateUser(guildId, userId, patch) {
  const data = readAll();
  if (!data[guildId]) data[guildId] = {};
  data[guildId][userId] = { ...DEFAULT_USER, ...(data[guildId][userId] || {}), ...patch };
  writeAll(data);
  return data[guildId][userId];
}

/**
 * XP nécessaire pour atteindre un niveau donné (courbe qui monte progressivement).
 */
function xpForLevel(level) {
  return 5 * level * level + 50 * level + 100;
}

/**
 * Ajoute de l'XP et fait monter le niveau si besoin.
 * @returns {{user: object, leveledUp: boolean}}
 */
function addXp(guildId, userId, amount) {
  const user = getUser(guildId, userId);
  let xp = user.xp + amount;
  let level = user.level;
  let leveledUp = false;

  while (xp >= xpForLevel(level)) {
    xp -= xpForLevel(level);
    level += 1;
    leveledUp = true;
  }

  const updated = updateUser(guildId, userId, { xp, level });
  return { user: updated, leveledUp };
}

/**
 * Classement d'un serveur, trié par XP ou par argent.
 * @param {'xp'|'balance'} type
 * @param {number} limit
 */
function getLeaderboard(guildId, type = 'xp', limit = 10) {
  const data = readAll();
  const guildData = data[guildId] || {};
  return Object.entries(guildData)
    .map(([userId, user]) => ({ userId, ...DEFAULT_USER, ...user }))
    .sort((a, b) => b[type] - a[type])
    .slice(0, limit);
}

module.exports = { getUser, updateUser, addXp, xpForLevel, getLeaderboard, DEFAULT_USER };
