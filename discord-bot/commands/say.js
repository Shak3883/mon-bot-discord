// commands/say.js
// Fait publier un message par le bot dans le salon actuel ou dans un salon choisi.
// Commande séparée de /dm-say et /role-say : aucun de ces fichiers n'est modifié.

const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
} = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('say')
    .setDescription('Fait envoyer un message par le bot dans un salon')
    .addStringOption((option) =>
      option
        .setName('message')
        .setDescription('Le message que le bot doit publier')
        .setMaxLength(2000)
        .setRequired(true),
    )
    .addChannelOption((option) =>
      option
        .setName('salon')
        .setDescription('Le salon où publier (par défaut : ce salon)')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    if (!interaction.inGuild()) {
      return interaction.reply({
        content: '❌ Cette commande doit être utilisée dans un serveur.',
        ephemeral: true,
      });
    }

    if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
      return interaction.reply({
        content: '❌ Seuls les administrateurs peuvent utiliser cette commande.',
        ephemeral: true,
      });
    }

    const message = interaction.options.getString('message', true);
    const salon = interaction.options.getChannel('salon') || interaction.channel;
    const botMember = interaction.guild.members.me || await interaction.guild.members.fetchMe().catch(() => null);

    if (!salon || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(salon.type)) {
      return interaction.reply({
        content: '❌ Choisis un salon textuel valide.',
        ephemeral: true,
      });
    }

    if (!botMember) {
      return interaction.reply({ content: '❌ Je n’arrive pas à vérifier mes permissions sur ce serveur.', ephemeral: true });
    }

    const botPermissions = salon.permissionsFor(botMember);
    if (!botPermissions?.has(PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages)) {
      return interaction.reply({
        content: `❌ Je n'ai pas la permission d'écrire dans ${salon}.`,
        ephemeral: true,
      });
    }

    try {
      await salon.send({
        content: message,
        // Évite les mentions involontaires de @everyone, @here ou de rôles.
        allowedMentions: { parse: ['users', 'roles'] },
      });
      return interaction.reply({
        content: `✅ Message publié dans ${salon}.`,
        ephemeral: true,
      });
    } catch (error) {
      console.error(`[say] Impossible de publier dans ${salon.id} :`, error);
      return interaction.reply({
        content: `❌ Je n'ai pas réussi à publier dans ${salon}. Vérifie mes permissions.`,
        ephemeral: true,
      });
    }
  },
};
