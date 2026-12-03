// commands/calin.js
const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const config = require('../config');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('calin')
    .setDescription('Fait un câlin à quelqu\'un')
    .addUserOption((opt) => opt.setName('membre').setDescription('À qui faire un câlin').setRequired(true)),

  async execute(interaction) {
    const target = interaction.options.getUser('membre');

    if (target.id === interaction.user.id) {
      return interaction.reply(`🤗 ${interaction.user} se fait un auto-câlin... un peu seul(e) non ?`);
    }

    const embed = new EmbedBuilder()
      .setColor(config.colors.success)
      .setDescription(`🤗 ${interaction.user} fait un gros câlin à ${target} !`);
    await interaction.reply({ embeds: [embed] });
  },
};
