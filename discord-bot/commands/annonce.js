// commands/annonce.js
const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder, ChannelType } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('annonce')
    .setDescription('Envoie une annonce propre (en embed), avec mention de rôle en option')
    .addStringOption((opt) => opt.setName('titre').setDescription('Titre de l\'annonce').setRequired(true))
    .addStringOption((opt) => opt.setName('texte').setDescription('Contenu de l\'annonce').setRequired(true))
    .addChannelOption((opt) =>
      opt.setName('salon').setDescription('Salon où poster (par défaut : le salon actuel)').addChannelTypes(ChannelType.GuildText).setRequired(false),
    )
    .addRoleOption((opt) => opt.setName('role').setDescription('Rôle à mentionner (ex: 🔔 Notifications)').setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),

  async execute(interaction) {
    const title = interaction.options.getString('titre');
    const text = interaction.options.getString('texte');
    const channel = interaction.options.getChannel('salon') || interaction.channel;
    const role = interaction.options.getRole('role');

    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle(`📣 ${title}`)
      .setDescription(text)
      .setTimestamp()
      .setFooter({ text: `Annonce par ${interaction.user.tag}` });

    await channel.send({
      content: role ? `${role}` : undefined,
      embeds: [embed],
      allowedMentions: { roles: role ? [role.id] : [] },
    });

    await interaction.reply({ content: `✅ Annonce envoyée dans ${channel}.`, ephemeral: true });
  },
};
