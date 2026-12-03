const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('dm-say')
    .setDescription('Envoie un message privé (DM) à quelqu\'un via le bot')
    .addUserOption(option =>
      option.setName('utilisateur')
        .setDescription('La personne à qui envoyer le message')
        .setRequired(true))
    .addStringOption(option =>
      option.setName('message')
        .setDescription('Le message à envoyer')
        .setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    const utilisateur = interaction.options.getUser('utilisateur');
    const message = interaction.options.getString('message');

    try {
      await utilisateur.send(message);
      await interaction.reply({ content: `✅ Message envoyé en DM à ${utilisateur.tag}.`, ephemeral: true });
    } catch (error) {
      await interaction.reply({ content: `❌ Impossible d'envoyer un DM à ${utilisateur.tag} (DMs probablement désactivés).`, ephemeral: true });
    }
  },
};