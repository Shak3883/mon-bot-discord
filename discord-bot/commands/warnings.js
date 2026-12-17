// commands/warnings.js
const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const config = require('../config');
const { getWarnings, clearWarnings } = require('../utils/warnStore');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('warnings')
    .setDescription('Affiche (ou efface) les avertissements d\'un membre')
    .addUserOption((opt) => opt.setName('membre').setDescription('Le membre').setRequired(true))
    .addBooleanOption((opt) =>
      opt.setName('effacer').setDescription('Mettre à true pour effacer tous ses avertissements').setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),

  async execute(interaction) {
    const target = interaction.options.getUser('membre');
    const shouldClear = interaction.options.getBoolean('effacer');

    if (shouldClear) {
      clearWarnings(interaction.guild.id, target.id);
      return interaction.reply({ content: `✅ Les avertissements de **${target.tag}** ont été effacés.`, ephemeral: true });
    }

    const warnings = getWarnings(interaction.guild.id, target.id);
    if (warnings.length === 0) {
      return interaction.reply({ content: `✅ **${target.tag}** n'a aucun avertissement.`, ephemeral: true });
    }

    const embed = new EmbedBuilder()
      .setColor(config.colors.warning)
      .setTitle(`⚠️ Avertissements de ${target.tag} (${warnings.length}/3)`)
      .setDescription(
        warnings
          .map((w, i) => `**${i + 1}.** ${w.reason}\n*par ${w.moderator} — <t:${Math.floor(w.date / 1000)}:R>*`)
          .join('\n\n'),
      );
    await interaction.reply({ embeds: [embed], ephemeral: true });
  },
};
