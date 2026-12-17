// commands/8ball.js
const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const config = require('../config');

const REPONSES = [
  'Oui, clairement.',
  'C\'est certain.',
  'Sans aucun doute.',
  'Tout porte à croire que oui.',
  'Probablement.',
  'Les signes sont bons.',
  'Demande à nouveau plus tard.',
  'Je ne peux pas prédire ça pour le moment.',
  'Concentre-toi et redemande.',
  'N\'y compte pas trop.',
  'Ma réponse est non.',
  'Mes sources disent non.',
  'Les perspectives ne sont pas bonnes.',
  'Très douteux.',
];

module.exports = {
  data: new SlashCommandBuilder()
    .setName('8ball')
    .setDescription('Pose une question à la boule magique')
    .addStringOption((opt) => opt.setName('question').setDescription('Ta question').setRequired(true)),

  async execute(interaction) {
    const question = interaction.options.getString('question');
    const reponse = REPONSES[Math.floor(Math.random() * REPONSES.length)];

    const embed = new EmbedBuilder()
      .setColor(config.colors.info)
      .setTitle('🎱 Boule magique')
      .addFields({ name: 'Question', value: question }, { name: 'Réponse', value: reponse });

    await interaction.reply({ embeds: [embed] });
  },
};
