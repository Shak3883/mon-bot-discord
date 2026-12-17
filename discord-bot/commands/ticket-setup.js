// commands/ticket-setup.js
const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
} = require('discord.js');
const config = require('../config');
const { getSettings } = require('../utils/settingsStore');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('config-tickets')
    .setDescription('Poste le panneau pour ouvrir des tickets dans un salon')
    .addChannelOption((opt) =>
      opt
        .setName('salon')
        .setDescription('Le salon où poster le panneau')
        .addChannelTypes(ChannelType.GuildText)
        .setRequired(true),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    const settings = getSettings(interaction.guild.id);
    if (!settings.ticketCategoryId) {
      return interaction.reply({
        content: '❌ Configure d\'abord une catégorie pour les tickets avec `/configall` (catégorie Tickets) avant de poster le panneau.',
        ephemeral: true,
      });
    }

    const channel = interaction.options.getChannel('salon');

    const embed = new EmbedBuilder()
      .setColor(config.colors.info)
      .setTitle('🎫 Support')
      .setDescription('Besoin d\'aide ou d\'une question à poser à l\'équipe ? Clique sur le bouton ci-dessous pour ouvrir un ticket privé.');

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('ticket_open').setLabel('Ouvrir un ticket').setStyle(ButtonStyle.Primary).setEmoji('🎫'),
    );

    await channel.send({ embeds: [embed], components: [row] });
    await interaction.reply({ content: `✅ Panneau de tickets posté dans ${channel}.`, ephemeral: true });
  },
};
