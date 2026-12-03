const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('setup-serveur')
    .setDescription('Crée automatiquement la structure de base du serveur (catégories + salons)')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    await interaction.deferReply({ ephemeral: true });
    const guild = interaction.guild;
    const everyone = guild.roles.everyone;

    // Structure : [nom catégorie, [salons...]]
    const structure = [
      ['📢 INFOS', ['règles', 'annonces', 'mises-à-jour']],
      ['💬 GÉNÉRAL', ['général', 'off-topic', 'memes']],
      ['🎮 BEAT A BEAST', ['discussion-jeu', 'bugs-et-suggestions', 'captures-décran']],
      ['🎫 SUPPORT', ['tickets-info']],
    ];

    // Salons qui doivent être en lecture seule pour les membres normaux
    const readOnly = ['règles', 'annonces', 'mises-à-jour'];

    for (const [nomCategorie, salons] of structure) {
      const categorie = await guild.channels.create({
        name: nomCategorie,
        type: ChannelType.GuildCategory,
      });

      for (const nomSalon of salons) {
        await guild.channels.create({
          name: nomSalon,
          type: ChannelType.GuildText,
          parent: categorie.id,
          permissionOverwrites: readOnly.includes(nomSalon)
            ? [{ id: everyone.id, deny: [PermissionFlagsBits.SendMessages] }]
            : [],
        });
      }
    }

    await interaction.editReply('✅ Serveur configuré ! Catégories et salons créés.');
  },
};