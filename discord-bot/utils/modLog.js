// utils/modLog.js
// Envoie un petit rapport (embed) dans le salon de logs, si configuré.

const { EmbedBuilder } = require('discord.js');
const config = require('../config');
const { getSettings } = require('./settingsStore');

/**
 * @param {import('discord.js').Client} client
 * @param {{guildId?: string, action: string, target: string, moderator: string, reason?: string, color?: number}} data
 */
async function sendModLog(client, { guildId, action, target, moderator, reason, color }) {
  const logChannelId = (guildId && getSettings(guildId).modLogChannelId) || config.modLogChannelId;
  if (!logChannelId) return;

  try {
    const channel = await client.channels.fetch(logChannelId);
    if (!channel || !channel.isTextBased()) return;

    const embed = new EmbedBuilder()
      .setColor(color ?? config.colors.info)
      .setTitle(action)
      .addFields(
        { name: 'Membre', value: target, inline: true },
        { name: 'Modérateur', value: moderator, inline: true },
      )
      .setTimestamp();

    if (reason) embed.addFields({ name: 'Raison', value: reason });

    await channel.send({ embeds: [embed] });
  } catch (err) {
    console.error('[modLog] Impossible d\'envoyer le log :', err.message);
  }
}

module.exports = { sendModLog };
