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
    .setName('supprimer-tout')
    .setDescription('⚠️ Réinitialise le serveur : supprime TOUS les salons, rôles et webhooks')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    const guild = interaction.guild;

    // Sécurité : seul le propriétaire du serveur peut lancer le reset
    if (interaction.user.id !== guild.ownerId) {
      return interaction.reply({
        content: '❌ Seul le **propriétaire du serveur** peut utiliser cette commande.',
        ephemeral: true,
      });
    }

    // ───── 1. Demande de confirmation ─────
    const idOui = `reset-oui-${interaction.id}`;
    const idNon = `reset-non-${interaction.id}`;

    const boutons = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(idOui).setLabel('Oui, tout supprimer').setEmoji('🗑️').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId(idNon).setLabel('Annuler').setEmoji('❌').setStyle(ButtonStyle.Secondary),
    );

    const reponse = await interaction.reply({
      content:
        '⚠️ **Es-tu sûr(e) ?**\n' +
        `Ça va supprimer **TOUS les salons, TOUS les rôles et TOUS les webhooks** de **${guild.name}**.\n` +
        '**C\'est irréversible.** (Le salon où tu as lancé la commande est gardé.)',
      components: [boutons],
      ephemeral: true,
    });

    let clic;
    try {
      clic = await reponse.awaitMessageComponent({
        filter: i => i.user.id === interaction.user.id && [idOui, idNon].includes(i.customId),
        time: 30_000,
      });
    } catch {
      return interaction.editReply({ content: '⏱️ Temps écoulé, rien n\'a été supprimé.', components: [] });
    }

    if (clic.customId === idNon) {
      return clic.update({ content: '✅ Annulé, rien n\'a été supprimé.', components: [] });
    }

    // ───── 2. Suppression ─────
    await clic.update({ content: '🧹 Suppression en cours... (ça peut prendre un moment)', components: [] });

    const stats = { webhooks: 0, salons: 0, categories: 0, roles: 0, echecs: 0 };
    const salonGarde = guild.channels.cache.get(interaction.channelId);

    // Webhooks
    try {
      const webhooks = await guild.fetchWebhooks();
      for (const wh of webhooks.values()) {
        try {
          await wh.delete('Reset du serveur');
          stats.webhooks++;
        } catch {
          stats.echecs++;
        }
      }
    } catch (err) {
      console.error('Erreur webhooks :', err);
    }

    // Salons (hors catégories), sauf celui où la commande a été lancée
    await guild.channels.fetch();
    const salons = guild.channels.cache.filter(
      c => c.type !== ChannelType.GuildCategory && c.id !== interaction.channelId
    );
    for (const salon of salons.values()) {
      try {
        await salon.delete('Reset du serveur');
        stats.salons++;
      } catch {
        stats.echecs++;
      }
    }

    // On sort le salon gardé de sa catégorie pour pouvoir supprimer toutes les catégories
    try {
      if (salonGarde && salonGarde.parentId && typeof salonGarde.setParent === 'function') {
        await salonGarde.setParent(null);
      }
    } catch (err) {
      console.error('Erreur setParent :', err);
    }

    // Catégories
    await guild.channels.fetch();
    const categories = guild.channels.cache.filter(c => c.type === ChannelType.GuildCategory);
    for (const cat of categories.values()) {
      try {
        await cat.delete('Reset du serveur');
        stats.categories++;
      } catch {
        stats.echecs++;
      }
    }

    // Rôles (pas @everyone, pas les rôles de bots/intégrations, seulement ceux sous le rôle du bot)
    await guild.roles.fetch();
    const roles = guild.roles.cache.filter(r => r.id !== guild.id && !r.managed && r.editable);
    for (const role of roles.values()) {
      try {
        await role.delete('Reset du serveur');
        stats.roles++;
      } catch {
        stats.echecs++;
      }
    }

    // ───── 3. Résumé ─────
    const resume =
      '✅ **Serveur réinitialisé !**\n' +
      `• Salons supprimés : **${stats.salons}**\n` +
      `• Catégories supprimées : **${stats.categories}**\n` +
      `• Rôles supprimés : **${stats.roles}**\n` +
      `• Webhooks supprimés : **${stats.webhooks}**\n` +
      (stats.echecs > 0
        ? `• ⚠️ Éléments impossibles à supprimer : **${stats.echecs}** (salons obligatoires d'un serveur Communauté, ou rôles au-dessus du bot)\n`
        : '') +
      '\nTu peux maintenant lancer `/setup-serveur` pour tout recréer proprement. ' +
      'Le salon actuel est gardé : tu peux le supprimer à la main ensuite.';

    try {
      await interaction.editReply({ content: resume, components: [] });
    } catch {
      // Si le salon a disparu entre-temps, on ne peut plus répondre : pas grave.
    }
  },
};