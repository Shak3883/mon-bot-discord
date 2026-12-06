// commands/lockdown.js
const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const { sendModLog } = require('../utils/modLog');
const config = require('../config');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('lockdown')
    .setDescription('Verrouille TOUS les salons textuels du serveur (urgence / raid en cours)')
    .addStringOption((opt) =>
      opt
        .setName('action')
        .setDescription('Verrouiller ou déverrouiller tout le serveur')
        .setRequired(true)
        .addChoices({ name: 'Verrouiller', value: 'lock' }, { name: 'Déverrouiller', value: 'unlock' }),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    const action = interaction.options.getString('action');
    const everyone = interaction.guild.roles.everyone;

    await interaction.deferReply();

    const textChannels = interaction.guild.channels.cache.filter((c) => c.type === ChannelType.GuildText);
    let count = 0;

    for (const channel of textChannels.values()) {
      const edited = await channel.permissionOverwrites
        .edit(everyone, { SendMessages: action === 'lock' ? false : null })
        .catch(() => null);
      if (edited) count += 1;
    }

    const message =
      action === 'lock'
        ? `🚨 **Verrouillage total du serveur** : ${count} salon(s) verrouillé(s) par ${interaction.user}.`
        : `✅ **Déverrouillage du serveur** : ${count} salon(s) déverrouillé(s) par ${interaction.user}.`;

    await interaction.editReply(message);

    await sendModLog(interaction.client, {
      guildId: interaction.guild.id,
      action: action === 'lock' ? '🚨 Lockdown activé' : '✅ Lockdown désactivé',
      target: `${count} salon(s)`,
      moderator: interaction.user.tag,
      color: action === 'lock' ? config.colors.error : config.colors.success,
    });
  },
};
