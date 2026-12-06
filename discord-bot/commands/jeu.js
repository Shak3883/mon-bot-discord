// commands/jeu.js
const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');

const JEU_URL = 'https://www.roblox.com/fr/games/110334145672077/Beat-a-Beast';

module.exports = {
  data: new SlashCommandBuilder().setName('jeu').setDescription('Affiche le lien et la présentation de Beat a Beast'),

  async execute(interaction) {
    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle('🎮 Beat a Beast')
      .setDescription(`Viens jouer à **Beat a Beast** sur Roblox !\n\n👉 [Jouer maintenant](${JEU_URL})`)
      .setURL(JEU_URL);

    await interaction.reply({ embeds: [embed] });
  },
};
