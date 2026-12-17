// utils/ticketStore.js
// Garde la trace des tickets ouverts : quel salon appartient à quel membre.
// Sert à (1) empêcher un membre d'ouvrir 2 tickets en même temps, et
// (2) savoir qui est le propriétaire d'un ticket quand on le ferme.

const fs = require('fs');
const path = require('path');

const FILE_PATH = path.join(__dirname, '..', 'data', 'tickets.json');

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
 * @param {string} guildId
 * @param {string} userId
 * @returns {string|null} l'ID du salon de ticket déjà ouvert par ce membre, s'il y en a un
 */
function findOpenTicketChannel(guildId, userId) {
  const data = readAll();
  for (const [channelId, ticket] of Object.entries(data)) {
    if (ticket.guildId === guildId && ticket.userId === userId) return channelId;
  }
  return null;
}

function createTicket(channelId, guildId, userId) {
  const data = readAll();
  data[channelId] = { guildId, userId, openedAt: Date.now() };
  writeAll(data);
}

function getTicket(channelId) {
  const data = readAll();
  return data[channelId] || null;
}

function removeTicket(channelId) {
  const data = readAll();
  delete data[channelId];
  writeAll(data);
}

module.exports = { findOpenTicketChannel, createTicket, getTicket, removeTicket };
