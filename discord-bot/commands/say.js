// commands/say.js
const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('say')
    .setDescription('Fait dire un message au bot')
    .addStringOption((opt) =>
      opt.setName('message').setDescription('Le texte à envoyer').setRequired(true),
    )
    .addChannelOption((opt) =>
      opt
        .setName('salon')
        .setDescription('Le salon où envoyer le message (par défaut : le salon actuel)')
        .addChannelTypes(ChannelType.GuildText)
        .setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),

  async execute(interaction) {
    const text = interaction.options.getString('message');
    const channel = interaction.options.getChannel('salon') || interaction.channel;

    const botMember = interaction.guild.members.me;
    const perms = channel.permissionsFor(botMember);
    if (!perms?.has(PermissionFlagsBits.SendMessages) || !perms?.has(PermissionFlagsBits.ViewChannel)) {
      return interaction.reply({
        content: `❌ Je n'ai pas la permission d'envoyer de message dans ${channel}.`,
        ephemeral: true,
      });
    }

    await channel.send({ content: text, allowedMentions: { parse: [] } });
    await interaction.reply({ content: `✅ Message envoyé dans ${channel}.`, ephemeral: true });
  },
};
