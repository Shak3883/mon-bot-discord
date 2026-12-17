// commands/dm-say.js
// Envoie un message privé à un seul utilisateur, sans modifier /say ni /role-say.

const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('dm-say')
    .setDescription('Envoie un message privé à un utilisateur via le bot')
    .addUserOption((option) =>
      option
        .setName('utilisateur')
        .setDescription('La personne qui recevra le message')
        .setRequired(true),
    )
    .addStringOption((option) =>
      option
        .setName('message')
        .setDescription('Le message à envoyer')
        .setMaxLength(2000)
        .setRequired(true),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    if (!interaction.inGuild()) {
      return interaction.reply({ content: '❌ Cette commande doit être utilisée dans un serveur.', ephemeral: true });
    }

    if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
      return interaction.reply({ content: '❌ Seuls les administrateurs peuvent utiliser cette commande.', ephemeral: true });
    }

    const user = interaction.options.getUser('utilisateur');
    const message = interaction.options.getString('message', true);

    try {
      await user.send({
        content: message,
        allowedMentions: { parse: [] },
      });
      return interaction.reply({
        content: `✅ Message privé envoyé à **${user.tag}**.`,
        ephemeral: true,
      });
    } catch (error) {
      console.error(`[dm-say] Échec d'envoi à ${user.id} :`, error.message);
      return interaction.reply({
        content: `❌ Je n'ai pas pu envoyer de DM à **${user.tag}**. La personne a peut-être désactivé les messages privés ou bloqué le bot.`,
        ephemeral: true,
      });
    }
  },
};
