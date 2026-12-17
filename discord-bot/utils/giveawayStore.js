// utils/giveawayStore.js
// Garde la trace des giveaways en cours (et terminés), indexés par l'ID du message
// du giveaway. Persisté en JSON pour survivre à un redémarrage du bot.

const fs = require('fs');
const path = require('path');

const FILE_PATH = path.join(__dirname, '..', 'data', 'giveaways.json');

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

function createGiveaway(messageId, data) {
  const all = readAll();
  all[messageId] = { participants: [], ended: false, winners: [], ...data };
  writeAll(all);
}

function getGiveaway(messageId) {
  return readAll()[messageId] || null;
}

/**
 * @returns {boolean} true si le membre vient d'être ajouté, false s'il participait déjà
 */
function addParticipant(messageId, userId) {
  const all = readAll();
  const giveaway = all[messageId];
  if (!giveaway || giveaway.ended) return false;
  if (giveaway.participants.includes(userId)) return false;
  giveaway.participants.push(userId);
  writeAll(all);
  return true;
}

function markEnded(messageId, winners) {
  const all = readAll();
  if (!all[messageId]) return;
  all[messageId].ended = true;
  all[messageId].winners = winners;
  writeAll(all);
}

/**
 * @returns {{messageId: string, ...}[]} tous les giveaways encore actifs (non terminés)
 */
function listActive() {
  const all = readAll();
  return Object.entries(all)
    .filter(([, g]) => !g.ended)
    .map(([messageId, g]) => ({ messageId, ...g }));
}

module.exports = { createGiveaway, getGiveaway, addParticipant, markEnded, listActive };
