// commands/tempban.js
const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const config = require('../config');
const { sendModLog } = require('../utils/modLog');
const { parseDuration, formatDuration } = require('../utils/duration');
const { addTempban } = require('../utils/tempbanStore');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('tempban')
    .setDescription('Bannit un membre pour une durée limitée (débanni automatiquement ensuite)')
    .addUserOption((opt) =>
      opt.setName('membre').setDescription('Le membre à bannir temporairement').setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName('duree')
        .setDescription('Ex: 30s, 10m, 2h, 1d, 1w')
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt.setName('raison').setDescription('Raison du bannissement').setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers),

  async execute(interaction) {
    const target = interaction.options.getUser('membre');
    const durationInput = interaction.options.getString('duree');
    const reason = interaction.options.getString('raison') || 'Aucune raison fournie';

    const durationMs = parseDuration(durationInput);
    if (!durationMs) {
      return interaction.reply({
        content: '❌ Durée invalide. Utilise un format comme `30s`, `10m`, `2h`, `1d` ou `1w`.',
        ephemeral: true,
      });
    }

    const member = await interaction.guild.members.fetch(target.id).catch(() => null);
    if (member && !member.bannable) {
      return interaction.reply({
        content: '❌ Je ne peux pas bannir ce membre (rôle trop élevé ou permissions insuffisantes).',
        ephemeral: true,
      });
    }

    await interaction.guild.members.ban(target.id, { reason: `[Temp] ${reason}` });

    const unbanAt = Date.now() + durationMs;
    addTempban(interaction.guild.id, target.id, unbanAt);

    const embed = new EmbedBuilder()
      .setColor(config.colors.error)
      .setDescription(
        `⏳ **${target.tag}** a été banni(e) pour **${formatDuration(durationMs)}**.\n**Raison :** ${reason}`,
      );
    await interaction.reply({ embeds: [embed] });

    await sendModLog(interaction.client, {
      guildId: interaction.guild.id,
      action: '⏳ Bannissement temporaire (tempban)',
      target: `${target.tag} (${target.id})`,
      moderator: interaction.user.tag,
      reason: `${reason} — durée : ${formatDuration(durationMs)}`,
      color: config.colors.error,
    });
  },
};
