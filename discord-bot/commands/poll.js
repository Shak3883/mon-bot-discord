// commands/poll.js
const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const config = require('../config');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('sondage')
    .setDescription('Crée un sondage rapide Oui/Non')
    .addStringOption((opt) => opt.setName('question').setDescription('La question posée').setRequired(true)),

  async execute(interaction) {
    const question = interaction.options.getString('question');

    const embed = new EmbedBuilder()
      .setColor(config.colors.info)
      .setTitle('📊 Sondage')
      .setDescription(question)
      .setFooter({ text: `Sondage lancé par ${interaction.user.tag}` });

    await interaction.reply({ embeds: [embed] });
    const message = await interaction.fetchReply();
    await message.react('✅');
    await message.react('❌');
  },
};
