// events/guildMemberAdd.js
// Se déclenche quand un membre rejoint le serveur.

const { EmbedBuilder } = require('discord.js');
const config = require('../config');
const { getSettings } = require('../utils/settingsStore');
const { sendModLog } = require('../utils/modLog');

module.exports = {
  name: 'guildMemberAdd',
  once: false,

  async execute(member) {
    const settings = getSettings(member.guild.id);

    // --- Anti-raid : kick automatique si le compte est trop récent ---
    if (settings.minAccountAgeMs > 0) {
      const accountAge = Date.now() - member.user.createdTimestamp;
      if (accountAge < settings.minAccountAgeMs) {
        await member.kick('Anti-raid : compte Discord trop récent').catch(() => null);
        await sendModLog(member.client, {
          guildId: member.guild.id,
          action: '🛡️ Anti-raid : compte trop récent',
          target: `${member.user.tag} (${member.id})`,
          moderator: 'Automatique (anti-raid)',
          reason: `Compte créé il y a ${Math.round(accountAge / 86400000)} jour(s), minimum requis : ${Math.round(settings.minAccountAgeMs / 86400000)} jour(s)`,
          color: config.colors.error,
        });
        return; // pas de message de bienvenue pour un membre qu'on vient d'exclure
      }
    }

    const welcomeChannelId = settings.welcomeChannelId || config.welcomeChannelId;
    if (!welcomeChannelId) return;

    try {
      const channel = await member.guild.channels.fetch(welcomeChannelId);
      if (!channel || !channel.isTextBased()) return;

      const embed = new EmbedBuilder()
        .setColor(config.colors.success)
        .setTitle('👋 Bienvenue !')
        .setDescription(`${member} vient de rejoindre **${member.guild.name}** !\nNous sommes maintenant **${member.guild.memberCount}** membres.`)
        .setThumbnail(member.user.displayAvatarURL({ size: 256 }))
        .setTimestamp();

      await channel.send({ content: `${member}`, embeds: [embed] });
    } catch (err) {
      console.error('[guildMemberAdd] Erreur :', err.message);
    }
  },
};
