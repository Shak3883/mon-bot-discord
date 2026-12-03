// commands/quiz.js
// La correction du clic est gérée dans events/interactionCreate.js (customId "quiz_...").
const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const config = require('../config');

const QUESTIONS = [
  { question: 'Quelle est la capitale de la France ?', options: ['Lyon', 'Paris', 'Marseille', 'Nice'], correct: 1 },
  { question: 'Combien de continents sur Terre ?', options: ['5', '6', '7', '8'], correct: 2 },
  { question: 'Quelle planète est la plus proche du Soleil ?', options: ['Vénus', 'Mercure', 'Mars', 'Terre'], correct: 1 },
  { question: 'En quelle année a eu lieu la Révolution française ?', options: ['1789', '1715', '1804', '1848'], correct: 0 },
  { question: 'Quel est le plus grand océan du monde ?', options: ['Atlantique', 'Indien', 'Arctique', 'Pacifique'], correct: 3 },
  { question: 'Combien de touches a un clavier AZERTY (environ) ?', options: ['60', '105', '150', '200'], correct: 1 },
  { question: 'Qui a peint la Joconde ?', options: ['Van Gogh', 'Picasso', 'Léonard de Vinci', 'Monet'], correct: 2 },
];

module.exports = {
  data: new SlashCommandBuilder().setName('quiz').setDescription('Lance une question de culture générale'),

  async execute(interaction) {
    const index = Math.floor(Math.random() * QUESTIONS.length);
    const q = QUESTIONS[index];
    const letters = ['🇦', '🇧', '🇨', '🇩'];

    const embed = new EmbedBuilder()
      .setColor(config.colors.info)
      .setTitle('🧠 Quiz')
      .setDescription(q.question)
      .addFields(q.options.map((opt, i) => ({ name: letters[i], value: opt, inline: true })));

    const row = new ActionRowBuilder().addComponents(
      q.options.map((_, i) =>
        new ButtonBuilder()
          .setCustomId(`quiz_${index}_${i}_${interaction.user.id}`)
          .setLabel(letters[i])
          .setStyle(ButtonStyle.Primary),
      ),
    );

    await interaction.reply({ embeds: [embed], components: [row] });
  },
  QUESTIONS, // exporté pour que interactionCreate.js puisse vérifier la bonne réponse
};
