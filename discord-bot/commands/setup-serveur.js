// commands/setup-serveur.js
// Crée une structure de serveur simple avec des rôles et des permissions.
// La commande est conçue pour être relancée sans recréer les éléments déjà présents.

const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
} = require('discord.js');

const REASON = 'Configuration automatique du serveur avec /setup-serveur';

module.exports = {
  data: new SlashCommandBuilder()
    .setName('setup-serveur')
    .setDescription('Crée les rôles, catégories, salons et permissions de base du serveur')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    if (!interaction.inGuild()) {
      return interaction.reply({ content: '❌ Cette commande doit être utilisée dans un serveur.', ephemeral: true });
    }

    if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
      return interaction.reply({ content: '❌ Seuls les administrateurs peuvent utiliser cette commande.', ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });

    const guild = interaction.guild;
    const botMember = guild.members.me || await guild.members.fetchMe().catch(() => null);
    if (!botMember?.permissions.has(PermissionFlagsBits.ManageChannels) || !botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
      return interaction.editReply('❌ Le bot doit avoir les permissions **Gérer les salons** et **Gérer les rôles** pour construire le serveur.');
    }

    await guild.roles.fetch().catch(() => null);
    await guild.channels.fetch().catch(() => null);

    const stats = { rolesCreated: 0, rolesReused: 0, categoriesCreated: 0, categoriesReused: 0, channelsCreated: 0, channelsReused: 0 };

    async function getOrCreateRole(name, options) {
      const existing = guild.roles.cache.find((role) => role.name === name);
      if (existing) {
        stats.rolesReused += 1;
        return existing;
      }
      const role = await guild.roles.create({ ...options, name, reason: REASON });
      stats.rolesCreated += 1;
      return role;
    }

    const adminRole = await getOrCreateRole('Admin', {
      color: 0xf1c40f,
      hoist: true,
      permissions: [PermissionFlagsBits.Administrator],
      mentionable: false,
    });

    const moderatorRole = await getOrCreateRole('Modérateur', {
      color: 0x3498db,
      hoist: true,
      permissions: [
        PermissionFlagsBits.KickMembers,
        PermissionFlagsBits.BanMembers,
        PermissionFlagsBits.ModerateMembers,
        PermissionFlagsBits.ManageMessages,
        PermissionFlagsBits.ViewAuditLog,
      ],
      mentionable: false,
    });

    const memberRole = await getOrCreateRole('Membre', {
      color: 0x2ecc71,
      hoist: false,
      permissions: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AddReactions,
        PermissionFlagsBits.Connect,
        PermissionFlagsBits.Speak,
      ],
      mentionable: false,
    });

    const everyoneId = guild.roles.everyone.id;
    // Autorise explicitement le bot à poster les messages de bienvenue/logs,
    // même si le serveur n'a pas donné la permission Administrateur au bot.
    const botTextOverwrite = {
      id: botMember.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ManageMessages,
        PermissionFlagsBits.EmbedLinks,
        PermissionFlagsBits.AttachFiles,
      ],
    };
    const infoOverwrites = [
      { id: everyoneId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory], deny: [PermissionFlagsBits.SendMessages] },
      { id: moderatorRole.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages] },
      { id: adminRole.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages] },
      botTextOverwrite,
    ];
    const publicOverwrites = [
      { id: everyoneId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages, PermissionFlagsBits.AddReactions] },
      { id: memberRole.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages, PermissionFlagsBits.AddReactions] },
      { id: moderatorRole.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageMessages] },
      { id: adminRole.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageMessages] },
      botTextOverwrite,
    ];
    const voiceOverwrites = [
      { id: everyoneId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak] },
      { id: moderatorRole.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak, PermissionFlagsBits.MuteMembers, PermissionFlagsBits.DeafenMembers] },
      { id: adminRole.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak, PermissionFlagsBits.MuteMembers, PermissionFlagsBits.DeafenMembers] },
      { id: botMember.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak] },
    ];
    const staffOverwrites = [
      { id: everyoneId, deny: [PermissionFlagsBits.ViewChannel] },
      { id: moderatorRole.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages] },
      { id: adminRole.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages] },
      botTextOverwrite,
    ];

    async function getOrCreateCategory(name, permissionOverwrites) {
      let category = guild.channels.cache.find((channel) => channel.type === ChannelType.GuildCategory && channel.name === name);
      if (category) {
        stats.categoriesReused += 1;
        return category;
      }
      category = await guild.channels.create({
        name,
        type: ChannelType.GuildCategory,
        permissionOverwrites,
        reason: REASON,
      });
      stats.categoriesCreated += 1;
      return category;
    }

    async function getOrCreateChannel(category, name, type = ChannelType.GuildText) {
      let channel = guild.channels.cache.find((item) => item.parentId === category.id && item.name === name && item.type === type);
      if (channel) {
        stats.channelsReused += 1;
        return channel;
      }
      channel = await guild.channels.create({ name, type, parent: category.id, reason: REASON });
      await channel.lockPermissions().catch(() => null);
      stats.channelsCreated += 1;
      return channel;
    }

    const info = await getOrCreateCategory('📢 INFORMATIONS', infoOverwrites);
    for (const name of ['bienvenue', 'regles', 'annonces', 'mises-a-jour']) {
      await getOrCreateChannel(info, name);
    }

    const community = await getOrCreateCategory('💬 COMMUNAUTE', publicOverwrites);
    for (const name of ['general', 'media', 'suggestions']) {
      await getOrCreateChannel(community, name);
    }

    const game = await getOrCreateCategory('🎮 JEU', publicOverwrites);
    for (const name of ['discussion-jeu', 'bugs-et-suggestions']) {
      await getOrCreateChannel(game, name);
    }

    const voice = await getOrCreateCategory('🔊 VOCAL', voiceOverwrites);
    await getOrCreateChannel(voice, 'vocal-general', ChannelType.GuildVoice);

    const staff = await getOrCreateCategory('🛡️ STAFF', staffOverwrites);
    for (const name of ['staff', 'logs']) {
      await getOrCreateChannel(staff, name);
    }

    return interaction.editReply(
      '✅ **Configuration terminée !**\n' +
      `Rôles : **${stats.rolesCreated}** créés, **${stats.rolesReused}** déjà présents.\n` +
      `Catégories : **${stats.categoriesCreated}** créées, **${stats.categoriesReused}** déjà présentes.\n` +
      `Salons : **${stats.channelsCreated}** créés, **${stats.channelsReused}** déjà présents.\n\n` +
      'Les rôles Admin, Modérateur et Membre sont prêts, mais aucun membre ne leur a été attribué automatiquement. ' +
      'Attribue les rôles aux bonnes personnes dans les paramètres du serveur.',
    );
  },
};
