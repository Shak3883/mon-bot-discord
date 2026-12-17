// utils/duration.js
// Transforme une durée écrite par un humain (ex: "10m", "2h", "1d") en millisecondes.

const UNITS = {
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
  w: 7 * 24 * 60 * 60 * 1000,
};

/**
 * @param {string} input ex: "10m", "2h", "1d", "30s"
 * @returns {number|null} la durée en ms, ou null si le format est invalide
 */
function parseDuration(input) {
  if (!input) return null;
  const match = /^(\d+)\s*(s|m|h|d|w)$/i.exec(input.trim());
  if (!match) return null;

  const amount = parseInt(match[1], 10);
  const unit = match[2].toLowerCase();
  return amount * UNITS[unit];
}

/**
 * Formate des millisecondes en texte lisible (ex: "5 minutes")
 */
function formatDuration(ms) {
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds} seconde(s)`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} minute(s)`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} heure(s)`;
  const days = Math.round(hours / 24);
  return `${days} jour(s)`;
}

module.exports = { parseDuration, formatDuration };
