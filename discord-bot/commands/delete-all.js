// commands/delete-all.js
// Supprime les salons/catégories et les rôles que le bot a le droit de gérer.
// Rien n'est supprimé avant le clic explicite sur le bouton de confirmation.

const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
} = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('delete-all')
    .setDescription('Supprime tous les salons et les rôles gérables après confirmation')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    if (!interaction.inGuild()) {
      return interaction.reply({ content: '❌ Cette commande doit être utilisée dans un serveur.', ephemeral: true });
    }

    if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
      return interaction.reply({ content: '❌ Seuls les administrateurs peuvent utiliser cette commande.', ephemeral: true });
    }

    const botMember = interaction.guild.members.me || await interaction.guild.members.fetchMe().catch(() => null);
    if (!botMember?.permissions.has(PermissionFlagsBits.ManageChannels) || !botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
      return interaction.reply({
        content: '❌ Le bot doit avoir les permissions **Gérer les salons** et **Gérer les rôles** pour effectuer cette opération.',
        ephemeral: true,
      });
    }

    await interaction.guild.channels.fetch().catch(() => null);
    await interaction.guild.roles.fetch().catch(() => null);

    const channelCount = interaction.guild.channels.cache.size;
    const deletableRoles = interaction.guild.roles.cache.filter(
      (role) => role.id !== interaction.guild.id && !role.managed && role.editable,
    );

    const confirmButton = new ButtonBuilder()
      .setCustomId(`delete_all_confirm:${interaction.user.id}`)
      .setLabel('Oui, supprimer')
      .setStyle(ButtonStyle.Danger);
    const cancelButton = new ButtonBuilder()
      .setCustomId(`delete_all_cancel:${interaction.user.id}`)
      .setLabel('Annuler')
      .setStyle(ButtonStyle.Secondary);

    return interaction.reply({
      content:
        '⚠️ **ATTENTION : opération destructive**\n' +
        `Cette action va supprimer jusqu'à **${channelCount} salon(s)/catégorie(s)** et **${deletableRoles.size} rôle(s)** gérables.\n\n` +
        'Les rôles @everyone, les rôles gérés par des intégrations et les rôles au-dessus du bot ne peuvent pas être supprimés. ' +
        'Le serveur Discord lui-même ne sera pas supprimé.\n\n' +
        '**Confirme uniquement si tu es certain de vouloir vider la structure du serveur.**',
      components: [new ActionRowBuilder().addComponents(confirmButton, cancelButton)],
      ephemeral: true,
    });
  },

  async handleButton(interaction) {
    const [action, ownerId] = interaction.customId.split(':');
    if (ownerId !== interaction.user.id) {
      return interaction.reply({ content: '❌ Seule la personne qui a lancé `/delete-all` peut utiliser ces boutons.', ephemeral: true });
    }

    if (action === 'delete_all_cancel') {
      return interaction.update({ content: '✅ Suppression annulée. Rien n’a été supprimé.', components: [] });
    }

    if (action !== 'delete_all_confirm') return;

    if (!interaction.inGuild() || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
      return interaction.update({ content: '❌ Confirmation refusée : droits administrateur requis.', components: [] });
    }

    const guild = interaction.guild;
    const botMember = guild.members.me || await guild.members.fetchMe().catch(() => null);
    if (!botMember?.permissions.has(PermissionFlagsBits.ManageChannels) || !botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
      return interaction.update({ content: '❌ Le bot n’a plus les permissions nécessaires. Rien n’a été supprimé.', components: [] });
    }

    await interaction.update({ content: '🧹 Suppression en cours… Ne quitte pas le serveur pendant l’opération.', components: [] });

    await guild.channels.fetch().catch(() => null);
    await guild.roles.fetch().catch(() => null);

    let deletedChannels = 0;
    let failedChannels = 0;
    const channels = [...guild.channels.cache.values()].sort((a, b) => {
      // Supprime les salons avant les catégories.
      return Number(a.type === ChannelType.GuildCategory) - Number(b.type === ChannelType.GuildCategory);
    });

    for (const channel of channels) {
      try {
        await channel.delete('Commande /delete-all confirmée par un administrateur');
        deletedChannels += 1;
      } catch (error) {
        failedChannels += 1;
        console.warn(`[delete-all] Impossible de supprimer le salon ${channel.id}: ${error.message}`);
      }
    }

    let deletedRoles = 0;
    let failedRoles = 0;
    const roles = [...guild.roles.cache.values()].filter(
      (role) => role.id !== guild.id && !role.managed && role.editable,
    );

    for (const role of roles) {
      try {
        await role.delete('Commande /delete-all confirmée par un administrateur');
        deletedRoles += 1;
      } catch (error) {
        failedRoles += 1;
        console.warn(`[delete-all] Impossible de supprimer le rôle ${role.id}: ${error.message}`);
      }
    }

    return interaction.followUp({
      content:
        '✅ **Opération terminée.**\n' +
        `Salons/catégories supprimés : **${deletedChannels}** (échecs : ${failedChannels}).\n` +
        `Rôles supprimés : **${deletedRoles}** (échecs : ${failedRoles}).\n` +
        'Le serveur et son rôle @everyone existent toujours.',
      ephemeral: true,
    });
  },
};
