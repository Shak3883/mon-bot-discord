// commands/unlock.js
const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('unlock')
    .setDescription('Déverrouille ce salon (les membres peuvent de nouveau écrire)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),

  async execute(interaction) {
    const everyone = interaction.guild.roles.everyone;
    await interaction.channel.permissionOverwrites.edit(everyone, { SendMessages: null });
    await interaction.reply(`🔓 Salon déverrouillé par ${interaction.user}.`);
  },
};
