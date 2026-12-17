// commands/gifle.js
const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const config = require('../config');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('gifle')
    .setDescription('Gifle quelqu\'un (pour rire, évidemment)')
    .addUserOption((opt) => opt.setName('membre').setDescription('Qui giflez-vous').setRequired(true)),

  async execute(interaction) {
    const target = interaction.options.getUser('membre');

    if (target.id === interaction.user.id) {
      return interaction.reply(`🤔 ${interaction.user} se gifle tout(e) seul(e)... ça va ?`);
    }

    const embed = new EmbedBuilder()
      .setColor(config.colors.error)
      .setDescription(`👋💥 ${interaction.user} met une grande gifle à ${target} !`);
    await interaction.reply({ embeds: [embed] });
  },
};
