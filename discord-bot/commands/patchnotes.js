// commands/patchnotes.js
const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder, ChannelType } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('patchnotes')
    .setDescription('Poste les notes de mise à jour du jeu')
    .addStringOption((opt) => opt.setName('version').setDescription('Ex: v1.4.0').setRequired(true))
    .addStringOption((opt) => opt.setName('texte').setDescription('Liste des changements').setRequired(true))
    .addChannelOption((opt) =>
      opt.setName('salon').setDescription('Salon où poster (par défaut : le salon actuel)').addChannelTypes(ChannelType.GuildText).setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),

  async execute(interaction) {
    const version = interaction.options.getString('version');
    const text = interaction.options.getString('texte');
    const channel = interaction.options.getChannel('salon') || interaction.channel;

    const embed = new EmbedBuilder()
      .setColor(0x57f287)
      .setTitle(`🆕 Beat a Beast — ${version}`)
      .setDescription(text)
      .setTimestamp();

    await channel.send({ embeds: [embed] });
    await interaction.reply({ content: `✅ Patchnotes postées dans ${channel}.`, ephemeral: true });
  },
};
