// commands/ban.js
const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const config = require('../config');
const { sendModLog } = require('../utils/modLog');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('ban')
    .setDescription('Bannit définitivement un membre du serveur')
    .addUserOption((opt) =>
      opt.setName('membre').setDescription('Le membre à bannir').setRequired(true),
    )
    .addStringOption((opt) =>
      opt.setName('raison').setDescription('Raison du bannissement').setRequired(false),
    )
    .addIntegerOption((opt) =>
      opt
        .setName('supprimer_messages')
        .setDescription('Supprimer les messages des X derniers jours (0 à 7)')
        .setMinValue(0)
        .setMaxValue(7)
        .setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers),

  async execute(interaction) {
    const target = interaction.options.getUser('membre');
    const reason = interaction.options.getString('raison') || 'Aucune raison fournie';
    const days = interaction.options.getInteger('supprimer_messages') || 0;

    const member = await interaction.guild.members.fetch(target.id).catch(() => null);
    if (member && !member.bannable) {
      return interaction.reply({
        content: '❌ Je ne peux pas bannir ce membre (rôle trop élevé ou permissions insuffisantes).',
        ephemeral: true,
      });
    }

    await interaction.guild.members.ban(target.id, {
      reason,
      deleteMessageSeconds: days * 24 * 60 * 60,
    });

    const embed = new EmbedBuilder()
      .setColor(config.colors.error)
      .setDescription(`🔨 **${target.tag}** a été banni(e) définitivement.\n**Raison :** ${reason}`);
    await interaction.reply({ embeds: [embed] });

    await sendModLog(interaction.client, {
      guildId: interaction.guild.id,
      action: '🔨 Bannissement (ban)',
      target: `${target.tag} (${target.id})`,
      moderator: interaction.user.tag,
      reason,
      color: config.colors.error,
    });
  },
};
