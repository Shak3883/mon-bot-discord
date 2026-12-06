// commands/purge.js
const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { sendModLog } = require('../utils/modLog');
const config = require('../config');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('purge')
    .setDescription('Supprime les derniers messages du salon')
    .addIntegerOption((opt) =>
      opt.setName('nombre').setDescription('Nombre de messages à supprimer (1 à 100)').setMinValue(1).setMaxValue(100).setRequired(true),
    )
    .addUserOption((opt) =>
      opt.setName('membre').setDescription('Ne supprimer que les messages de ce membre').setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),

  async execute(interaction) {
    const amount = interaction.options.getInteger('nombre');
    const targetUser = interaction.options.getUser('membre');

    await interaction.deferReply({ ephemeral: true });

    // Discord ne permet de supprimer en masse que des messages de moins de 14 jours.
    const messages = await interaction.channel.messages.fetch({ limit: 100 });
    let toDelete = [...messages.values()].filter((m) => Date.now() - m.createdTimestamp < 14 * 24 * 60 * 60 * 1000);
    if (targetUser) toDelete = toDelete.filter((m) => m.author.id === targetUser.id);
    toDelete = toDelete.slice(0, amount);

    if (toDelete.length === 0) {
      return interaction.editReply('❌ Aucun message à supprimer (trop vieux ou aucun message trouvé).');
    }

    const deleted = await interaction.channel.bulkDelete(toDelete, true).catch(() => null);
    const count = deleted ? deleted.size : 0;

    await interaction.editReply(`🧹 **${count}** message(s) supprimé(s)${targetUser ? ` de ${targetUser.tag}` : ''}.`);

    await sendModLog(interaction.client, {
      guildId: interaction.guild.id,
      action: '🧹 Purge de messages',
      target: targetUser ? `${targetUser.tag} (${targetUser.id})` : `Salon #${interaction.channel.name}`,
      moderator: interaction.user.tag,
      reason: `${count} message(s) supprimé(s)`,
      color: config.colors.info,
    });
  },
};
