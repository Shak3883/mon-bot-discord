// commands/suggestion.js
const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const config = require('../config');
const { getSettings } = require('../utils/settingsStore');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('suggestion')
    .setDescription('Propose une idée pour le serveur ou le jeu')
    .addStringOption((opt) => opt.setName('texte').setDescription('Ta suggestion').setRequired(true)),

  async execute(interaction) {
    const text = interaction.options.getString('texte');
    const settings = getSettings(interaction.guild.id);
    const channel = settings.suggestionsChannelId
      ? await interaction.guild.channels.fetch(settings.suggestionsChannelId).catch(() => null)
      : interaction.channel;

    if (!channel) {
      return interaction.reply({ content: '❌ Le salon des suggestions est introuvable (vérifie `/configall` (catégorie Liens/Salons)).', ephemeral: true });
    }

    const embed = new EmbedBuilder()
      .setColor(config.colors.info)
      .setAuthor({ name: interaction.user.tag, iconURL: interaction.user.displayAvatarURL() })
      .setTitle('💡 Nouvelle suggestion')
      .setDescription(text)
      .setTimestamp();

    const message = await channel.send({ embeds: [embed] });
    await message.react('👍');
    await message.react('👎');

    await interaction.reply({ content: `✅ Ta suggestion a été postée dans ${channel} !`, ephemeral: true });
  },
};
