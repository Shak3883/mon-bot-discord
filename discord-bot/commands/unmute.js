// commands/unmute.js
const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const config = require('../config');
const { sendModLog } = require('../utils/modLog');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('unmute')
    .setDescription('Retire le mute (timeout) d\'un membre')
    .addUserOption((opt) =>
      opt.setName('membre').setDescription('Le membre à démuter').setRequired(true),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),

  async execute(interaction) {
    const target = interaction.options.getUser('membre');
    const member = await interaction.guild.members.fetch(target.id).catch(() => null);
    if (!member) {
      return interaction.reply({ content: '❌ Membre introuvable.', ephemeral: true });
    }

    await member.timeout(null);

    const embed = new EmbedBuilder()
      .setColor(config.colors.success)
      .setDescription(`🔊 **${target.tag}** peut de nouveau parler.`);
    await interaction.reply({ embeds: [embed] });

    await sendModLog(interaction.client, {
      guildId: interaction.guild.id,
      action: '🔊 Unmute',
      target: `${target.tag} (${target.id})`,
      moderator: interaction.user.tag,
      color: config.colors.success,
    });
  },
};
