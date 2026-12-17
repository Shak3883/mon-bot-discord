// commands/lock.js
const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('lock')
    .setDescription('Verrouille ce salon (les membres ne peuvent plus écrire)')
    .addStringOption((opt) => opt.setName('raison').setDescription('Raison du verrouillage').setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),

  async execute(interaction) {
    const reason = interaction.options.getString('raison') || 'Aucune raison fournie';
    const everyone = interaction.guild.roles.everyone;

    await interaction.channel.permissionOverwrites.edit(everyone, { SendMessages: false }, { reason });
    await interaction.reply(`🔒 Salon verrouillé par ${interaction.user}.\n**Raison :** ${reason}`);
  },
};
