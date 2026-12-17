// commands/ping.js
// Commande simple pour vérifier que le bot répond bien.
const { SlashCommandBuilder } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder().setName('ping').setDescription('Vérifie que le bot est en ligne'),

  async execute(interaction) {
    const sent = Date.now() - interaction.createdTimestamp;
    await interaction.reply(`🏓 Pong ! Latence : ${sent}ms | API Discord : ${Math.round(interaction.client.ws.ping)}ms`);
  },
};
