// commands/embed.js
const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder, ChannelType } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('embed')
    .setDescription('Crée un message encadré (embed) personnalisé')
    .addStringOption((opt) => opt.setName('titre').setDescription('Titre').setRequired(true))
    .addStringOption((opt) => opt.setName('description').setDescription('Texte principal').setRequired(true))
    .addStringOption((opt) =>
      opt.setName('couleur').setDescription('Couleur hexadécimale (ex: #5865F2)').setRequired(false),
    )
    .addStringOption((opt) => opt.setName('image').setDescription('URL d\'une image à afficher').setRequired(false))
    .addChannelOption((opt) =>
      opt.setName('salon').setDescription('Salon où poster (par défaut : le salon actuel)').addChannelTypes(ChannelType.GuildText).setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),

  async execute(interaction) {
    const title = interaction.options.getString('titre');
    const description = interaction.options.getString('description');
    const colorInput = interaction.options.getString('couleur');
    const image = interaction.options.getString('image');
    const channel = interaction.options.getChannel('salon') || interaction.channel;

    let color = 0x5865f2;
    if (colorInput) {
      const hex = colorInput.replace('#', '');
      if (/^[0-9a-fA-F]{6}$/.test(hex)) color = parseInt(hex, 16);
    }

    const embed = new EmbedBuilder().setColor(color).setTitle(title).setDescription(description);
    if (image && /^https?:\/\//.test(image)) embed.setImage(image);

    await channel.send({ embeds: [embed] });
    await interaction.reply({ content: `✅ Embed envoyé dans ${channel}.`, ephemeral: true });
  },
};
