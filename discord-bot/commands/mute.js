// commands/mute.js
// Utilise le "timeout" natif de Discord (le membre ne peut plus parler ni réagir).
// Limite de Discord : 28 jours maximum.

const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const config = require('../config');
const { sendModLog } = require('../utils/modLog');
const { parseDuration, formatDuration } = require('../utils/duration');

const MAX_TIMEOUT_MS = 28 * 24 * 60 * 60 * 1000;

module.exports = {
  data: new SlashCommandBuilder()
    .setName('mute')
    .setDescription('Rend un membre muet temporairement (timeout)')
    .addUserOption((opt) =>
      opt.setName('membre').setDescription('Le membre à muter').setRequired(true),
    )
    .addStringOption((opt) =>
      opt.setName('duree').setDescription('Ex: 30s, 10m, 2h, 1d (max 28j)').setRequired(true),
    )
    .addStringOption((opt) =>
      opt.setName('raison').setDescription('Raison du mute').setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),

  async execute(interaction) {
    const target = interaction.options.getUser('membre');
    const durationInput = interaction.options.getString('duree');
    const reason = interaction.options.getString('raison') || 'Aucune raison fournie';

    const durationMs = parseDuration(durationInput);
    if (!durationMs || durationMs > MAX_TIMEOUT_MS) {
      return interaction.reply({
        content: '❌ Durée invalide (max 28 jours). Utilise un format comme `10m`, `2h`, `1d`.',
        ephemeral: true,
      });
    }

    const member = await interaction.guild.members.fetch(target.id).catch(() => null);
    if (!member) {
      return interaction.reply({ content: '❌ Membre introuvable.', ephemeral: true });
    }
    if (!member.moderatable) {
      return interaction.reply({
        content: '❌ Je ne peux pas muter ce membre (rôle trop élevé ou permissions insuffisantes).',
        ephemeral: true,
      });
    }

    await member.timeout(durationMs, reason);

    const embed = new EmbedBuilder()
      .setColor(config.colors.warning)
      .setDescription(
        `🔇 **${target.tag}** est maintenant muet(te) pour **${formatDuration(durationMs)}**.\n**Raison :** ${reason}`,
      );
    await interaction.reply({ embeds: [embed] });

    await sendModLog(interaction.client, {
      guildId: interaction.guild.id,
      action: '🔇 Mute (timeout)',
      target: `${target.tag} (${target.id})`,
      moderator: interaction.user.tag,
      reason: `${reason} — durée : ${formatDuration(durationMs)}`,
      color: config.colors.warning,
    });
  },
};
