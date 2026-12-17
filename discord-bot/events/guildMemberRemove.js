// events/guildMemberRemove.js
// Se déclenche quand un membre quitte le serveur (ou est expulsé/banni).

const { EmbedBuilder } = require('discord.js');
const config = require('../config');
const { getSettings } = require('../utils/settingsStore');

module.exports = {
  name: 'guildMemberRemove',
  once: false,

  async execute(member) {
    const settings = getSettings(member.guild.id);
    const leaveChannelId = settings.leaveChannelId || config.leaveChannelId;
    if (!leaveChannelId) return;

    try {
      const channel = await member.guild.channels.fetch(leaveChannelId);
      if (!channel || !channel.isTextBased()) return;

      const embed = new EmbedBuilder()
        .setColor(config.colors.warning)
        .setTitle('👋 Départ')
        .setDescription(`**${member.user.tag}** a quitté **${member.guild.name}**.\nNous sommes maintenant **${member.guild.memberCount}** membres.`)
        .setThumbnail(member.user.displayAvatarURL({ size: 256 }))
        .setTimestamp();

      await channel.send({ embeds: [embed] });
    } catch (err) {
      console.error('[guildMemberRemove] Erreur :', err.message);
    }
  },
};
