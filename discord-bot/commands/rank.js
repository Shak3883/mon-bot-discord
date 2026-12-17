// commands/rank.js
const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const config = require('../config');
const { getUser, xpForLevel } = require('../utils/economyStore');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('rank')
    .setDescription('Affiche ton niveau et ton XP (ou celui d\'un autre membre)')
    .addUserOption((opt) => opt.setName('membre').setDescription('Le membre à afficher').setRequired(false)),

  async execute(interaction) {
    const target = interaction.options.getUser('membre') || interaction.user;
    const user = getUser(interaction.guild.id, target.id);
    const needed = xpForLevel(user.level);
    const barLength = 20;
    const filled = Math.round((user.xp / needed) * barLength);
    const bar = '🟦'.repeat(filled) + '⬜'.repeat(barLength - filled);

    const embed = new EmbedBuilder()
      .setColor(config.colors.info)
      .setAuthor({ name: target.tag, iconURL: target.displayAvatarURL() })
      .setTitle(`Niveau ${user.level}`)
      .setDescription(`${bar}\n**${user.xp} / ${needed}** XP\n💰 **${user.balance}** pièce(s)`);

    await interaction.reply({ embeds: [embed] });
  },
};
