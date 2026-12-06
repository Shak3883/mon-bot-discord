// /avatar — affiche l'avatar d'un membre en grand format.
const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('avatar')
    .setDescription('Affiche ton avatar ou celui d’un membre en grand format')
    .addUserOption((option) =>
      option
        .setName('membre')
        .setDescription('Le membre dont tu veux voir l’avatar (facultatif)')
        .setRequired(false),
    ),

  async execute(interaction) {
    const user = interaction.options.getUser('membre') || interaction.user;
    const avatarUrl = user.displayAvatarURL({ size: 1024 });
    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle(`🖼️ Avatar de ${user.username}`)
      .setImage(avatarUrl)
      .setDescription(`[Ouvrir l’avatar en taille réelle](${avatarUrl})`)
      .setFooter({ text: `Demandé par ${interaction.user.username}` });

    return interaction.reply({ embeds: [embed] });
  },
};
