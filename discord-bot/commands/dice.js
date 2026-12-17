// commands/dice.js
const { SlashCommandBuilder } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('de')
    .setDescription('Lance un dé')
    .addIntegerOption((opt) =>
      opt.setName('faces').setDescription('Nombre de faces (défaut : 6)').setMinValue(2).setMaxValue(1000).setRequired(false),
    ),

  async execute(interaction) {
    const faces = interaction.options.getInteger('faces') || 6;
    const result = Math.floor(Math.random() * faces) + 1;
    await interaction.reply(`🎲 Tu as fait **${result}** sur un dé à ${faces} faces !`);
  },
};
