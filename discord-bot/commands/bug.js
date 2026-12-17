// commands/bug.js
// Ouvre un formulaire (modal). La réception et l'envoi du rapport sont gérés
// dans events/interactionCreate.js (customId "bug_modal").
const { SlashCommandBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder().setName('bug').setDescription('Signale un bug du jeu Beat a Beast'),

  async execute(interaction) {
    const modal = new ModalBuilder().setCustomId('bug_modal').setTitle('Signaler un bug');

    const description = new TextInputBuilder()
      .setCustomId('bug_description')
      .setLabel('Décris le bug')
      .setStyle(TextInputStyle.Paragraph)
      .setMaxLength(1000)
      .setRequired(true);

    const steps = new TextInputBuilder()
      .setCustomId('bug_steps')
      .setLabel('Comment le reproduire ? (optionnel)')
      .setStyle(TextInputStyle.Paragraph)
      .setMaxLength(500)
      .setRequired(false);

    modal.addComponents(
      new ActionRowBuilder().addComponents(description),
      new ActionRowBuilder().addComponents(steps),
    );

    await interaction.showModal(modal);
  },
};
