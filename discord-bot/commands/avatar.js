// commands/avatar.js
const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const config = require('../config');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('avatar')
    .setDescription('Affiche la photo de profil en grand')
    .addUserOption((opt) =>
      opt.setName('membre').setDescription('Le membre (par défaut : toi)').setRequired(false),
    ),

  async execute(interaction) {
    const target = interaction.options.getUser('membre') || interaction.user;

    const embed = new EmbedBuilder()
      .setColor(config.colors.info)
      .setTitle(`🖼️ Avatar de ${target.tag}`)
      .setImage(target.displayAvatarURL({ size: 1024 }));

    await interaction.reply({ embeds: [embed] });
  },
};
