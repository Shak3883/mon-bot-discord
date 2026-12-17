// commands/coinflip.js
const { SlashCommandBuilder } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder().setName('pileouface').setDescription('Lance une pièce'),

  async execute(interaction) {
    const result = Math.random() < 0.5 ? 'Pile 🪙' : 'Face 🪙';
    await interaction.reply(`🎲 ${result} !`);
  },
};
