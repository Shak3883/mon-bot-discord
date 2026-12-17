// utils/aiControl.js
// Contrôle global de l'IA et sessions de conversation par serveur/salon.
// La coupure d'urgence est persistée dans data/ai-control.json.

const fs = require('fs');
const path = require('path');

const STATE_FILE = path.join(__dirname, '..', 'data', 'ai-control.json');
const SESSION_TTL_MS = 60 * 60 * 1000; // 1 h sans activité => session terminée
const sessions = new Map(); // "guildId-channelId" -> { startedBy, updatedAt }

function readGlobalState() {
  try {
    const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    return typeof parsed.enabled === 'boolean' ? parsed.enabled : true;
  } catch {
    return true;
  }
}

let globallyEnabled = readGlobalState();

function saveGlobalState() {
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify({ enabled: globallyEnabled, updatedAt: new Date().toISOString() }, null, 2));
}

function isGloballyEnabled() {
  return globallyEnabled;
}

function setGlobalEnabled(enabled) {
  globallyEnabled = Boolean(enabled);
  saveGlobalState();
  if (!globallyEnabled) stopAllSessions();
  return globallyEnabled;
}

function sessionKey(guildId, channelId) {
  return `${guildId}-${channelId}`;
}

function startSession(guildId, channelId, startedBy) {
  sessions.set(sessionKey(guildId, channelId), { startedBy, updatedAt: Date.now() });
}

function stopSession(guildId, channelId) {
  return sessions.delete(sessionKey(guildId, channelId));
}

function stopAllSessions() {
  sessions.clear();
}

function isSessionActive(guildId, channelId) {
  const key = sessionKey(guildId, channelId);
  const session = sessions.get(key);
  if (!session) return false;
  if (Date.now() - session.updatedAt > SESSION_TTL_MS) {
    sessions.delete(key);
    return false;
  }
  return true;
}

function touchSession(guildId, channelId) {
  const key = sessionKey(guildId, channelId);
  const session = sessions.get(key);
  if (!session) return false;
  if (Date.now() - session.updatedAt > SESSION_TTL_MS) {
    sessions.delete(key);
    return false;
  }
  session.updatedAt = Date.now();
  return true;
}

async function isApplicationOwner(client, userId) {
  // Réutilise l'OWNER_ID déjà présent dans l'environnement du bot.
  // BOT_OWNER_ID reste accepté comme alias de compatibilité.
  const configuredOwnerId = process.env.OWNER_ID || process.env.BOT_OWNER_ID;
  if (configuredOwnerId) return userId === configuredOwnerId.trim();

  try {
    let application = client.application;
    if (!application?.owner && typeof application?.fetch === 'function') {
      application = await application.fetch();
    }
    const owner = application?.owner;
    const ownerId = owner?.id || owner?.ownerId || null;
    return Boolean(ownerId && ownerId === userId);
  } catch (error) {
    console.error('[ia] Impossible de vérifier le propriétaire de l’application :', error.message);
    return false;
  }
}

module.exports = {
  isGloballyEnabled,
  setGlobalEnabled,
  startSession,
  stopSession,
  stopAllSessions,
  isSessionActive,
  touchSession,
  isApplicationOwner,
};
