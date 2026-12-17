// commands/balance.js
const { SlashCommandBuilder } = require('discord.js');
const { getUser } = require('../utils/economyStore');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('balance')
    .setDescription('Affiche ton solde de pièces (ou celui d\'un autre membre)')
    .addUserOption((opt) => opt.setName('membre').setDescription('Le membre à afficher').setRequired(false)),

  async execute(interaction) {
    const target = interaction.options.getUser('membre') || interaction.user;
    const user = getUser(interaction.guild.id, target.id);
    await interaction.reply(`💰 **${target.tag}** possède **${user.balance}** pièce(s).`);
  },
};
