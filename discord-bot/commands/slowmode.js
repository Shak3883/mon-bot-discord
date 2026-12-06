// commands/slowmode.js
const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('slowmode')
    .setDescription('Active le mode lent sur ce salon (0 pour désactiver)')
    .addIntegerOption((opt) =>
      opt
        .setName('secondes')
        .setDescription('Délai entre deux messages, en secondes (0 à 21600)')
        .setMinValue(0)
        .setMaxValue(21600)
        .setRequired(true),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),

  async execute(interaction) {
    const seconds = interaction.options.getInteger('secondes');
    await interaction.channel.setRateLimitPerUser(seconds);

    if (seconds === 0) {
      return interaction.reply(`✅ Mode lent désactivé dans ${interaction.channel}.`);
    }
    return interaction.reply(`🐌 Mode lent activé dans ${interaction.channel} : **${seconds} seconde(s)** entre chaque message.`);
  },
};
