const { SlashCommandBuilder } = require('discord.js');
const CHOIX = ['pierre', 'feuille', 'ciseaux'];
module.exports = {
  data: new SlashCommandBuilder().setName('pfc').setDescription('Pierre, feuille, ciseaux contre le bot')
    .addStringOption((o) => o.setName('choix').setDescription('Ton choix').setRequired(true)
      .addChoices(...CHOIX.map((c) => ({ name: c, value: c })))),
  async execute(interaction) {
    const moi = interaction.options.getString('choix');
    const bot = CHOIX[Math.floor(Math.random() * 3)];
    const ecart = (CHOIX.indexOf(moi) - CHOIX.indexOf(bot) + 3) % 3;
    await interaction.reply(`Toi : **${moi}** · Moi : **${bot}** → ${['Égalité 🤝', 'Tu gagnes 🎉', 'J’ai gagné 😎'][ecart]}`);
  },
};
