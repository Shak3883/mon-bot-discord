// commands/jeu.js
// Carte de présentation de Beat a Beast avec une image et un lien direct vers Roblox.
const path = require('path');
const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  AttachmentBuilder,
} = require('discord.js');

const JEU_URL = 'https://www.roblox.com/fr/games/110334145672077/Beat-a-Beast';
const IMAGE_PATH = path.join(__dirname, '..', 'assets', 'beat-a-beast.webp');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('jeu')
    .setDescription('Affiche Beat a Beast avec son image et le lien Roblox'),

  async execute(interaction) {
    const image = new AttachmentBuilder(IMAGE_PATH, { name: 'beat-a-beast.webp' });

    const embed = new EmbedBuilder()
      .setColor(0xffb52e)
      .setTitle('🎮 Beat a Beast')
      .setURL(JEU_URL)
      .setDescription(`Viens jouer à **Beat a Beast** sur Roblox !\n\nAffronte les monstres, bats les boss et deviens plus puissant.\n\n👉 Clique sur le bouton ci-dessous pour rejoindre le jeu.`)
      .setImage('attachment://beat-a-beast.webp')
      .setFooter({ text: 'Roblox • Beat a Beast' });

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setLabel('Jouer sur Roblox')
        .setStyle(ButtonStyle.Link)
        .setURL(JEU_URL)
        .setEmoji('🎮'),
    );

    await interaction.reply({
      embeds: [embed],
      components: [row],
      files: [image],
    });
  },
};
