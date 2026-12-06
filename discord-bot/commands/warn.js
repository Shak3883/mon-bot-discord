// commands/warn.js
const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const config = require('../config');
const { sendModLog } = require('../utils/modLog');
const { addWarning, clearWarnings } = require('../utils/warnStore');

const TIMEOUT_AT_3_MS = 10 * 60 * 1000; // 10 minutes de timeout au 3e avertissement

module.exports = {
  data: new SlashCommandBuilder()
    .setName('warn')
    .setDescription('Donne un avertissement à un membre (mute automatique au 3e)')
    .addUserOption((opt) => opt.setName('membre').setDescription('Le membre à avertir').setRequired(true))
    .addStringOption((opt) => opt.setName('raison').setDescription('Raison de l\'avertissement').setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),

  async execute(interaction) {
    const target = interaction.options.getUser('membre');
    const reason = interaction.options.getString('raison');

    const member = await interaction.guild.members.fetch(target.id).catch(() => null);
    if (!member) {
      return interaction.reply({ content: '❌ Ce membre est introuvable sur ce serveur.', ephemeral: true });
    }

    const warnings = addWarning(interaction.guild.id, target.id, reason, interaction.user.tag);
    const count = warnings.length;

    const embed = new EmbedBuilder()
      .setColor(config.colors.warning)
      .setDescription(`⚠️ **${target.tag}** a reçu un avertissement (**${count}**/3).\n**Raison :** ${reason}`);
    await interaction.reply({ embeds: [embed] });

    await sendModLog(interaction.client, {
      guildId: interaction.guild.id,
      action: `⚠️ Avertissement (${count}/3)`,
      target: `${target.tag} (${target.id})`,
      moderator: interaction.user.tag,
      reason,
      color: config.colors.warning,
    });

    if (count >= 3 && member.moderatable) {
      await member.timeout(TIMEOUT_AT_3_MS, 'Automatique : 3 avertissements atteints').catch(() => null);
      await interaction.channel
        .send(`🔇 ${target} a atteint 3 avertissements et a été mis en sourdine automatiquement pendant 10 minutes.`)
        .catch(() => null);
      clearWarnings(interaction.guild.id, target.id);

      await sendModLog(interaction.client, {
        guildId: interaction.guild.id,
        action: '🔇 Mute automatique (3 avertissements)',
        target: `${target.tag} (${target.id})`,
        moderator: 'Automatique (/warn)',
        reason: 'Compteur remis à zéro après la sanction',
        color: config.colors.error,
      });
    }
  },
};
