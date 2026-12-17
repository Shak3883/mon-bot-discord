// events/voiceStateUpdate.js
// Se déclenche quand quelqu'un rejoint, quitte ou change de salon vocal (vocaux temporaires).

const { handleVoiceUpdate } = require('../utils/tempVoice');
const { onVoiceStateUpdate } = require('../utils/voiceChat');

module.exports = {
  name: 'voiceStateUpdate',
  once: false,

  async execute(oldState, newState) {
    try {
      onVoiceStateUpdate(oldState, newState);
      await handleVoiceUpdate(oldState, newState);
    } catch (err) {
      console.error('[vocal-temporaire] Erreur :', err);
    }
  },
};
