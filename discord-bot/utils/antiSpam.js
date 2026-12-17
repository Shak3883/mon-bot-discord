// utils/antiSpam.js
// Garde en mémoire, pour chaque membre, les derniers horodatages de messages envoyés.
// Si un membre dépasse "maxMessages" messages dans la fenêtre "windowMs", on considère
// que c'est du spam.

const config = require('../config');

// Map<"guildId-userId", number[]>  → liste des timestamps des derniers messages
const history = new Map();

/**
 * À appeler à chaque nouveau message d'un membre (hors bots).
 * @returns {boolean} true si ce message déclenche l'anti-spam
 */
function registerMessageAndCheckSpam(guildId, userId) {
  const key = `${guildId}-${userId}`;
  const now = Date.now();

  const timestamps = (history.get(key) || []).filter(
    (t) => now - t < config.antiSpam.windowMs,
  );
  timestamps.push(now);
  history.set(key, timestamps);

  return timestamps.length > config.antiSpam.maxMessages;
}

/**
 * Oublie l'historique d'un membre (ex: après l'avoir sanctionné, pour ne pas le
 * re-sanctionner immédiatement en boucle).
 */
function resetHistory(guildId, userId) {
  history.delete(`${guildId}-${userId}`);
}

module.exports = { registerMessageAndCheckSpam, resetHistory };
