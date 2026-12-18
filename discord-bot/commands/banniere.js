const { SlashCommandBuilder } = require('discord.js');
module.exports = {
  data: new SlashCommandBuilder().setName('banniere').setDescription('Affiche la bannière de profil d’un membre')
    .addUserOption((o) => o.setName('membre').setDescription('Le membre')),
  async execute(interaction) {
    const cible = interaction.options.getUser('membre') || interaction.user;
    const user = await cible.fetch(true);
    const url = user.bannerURL({ size: 1024 });
    await interaction.reply(url || `${user.username} n’a pas de bannière.`);
  },
};
