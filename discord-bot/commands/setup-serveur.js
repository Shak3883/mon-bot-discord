// commands/setup-serveur.js
// Construit un serveur communautaire complet : rôles hiérarchisés, catégories,
// salons avec emojis et permissions adaptées. La commande peut être relancée :
// elle réutilise et met à jour les éléments de ce modèle au lieu de les dupliquer.

const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
} = require('discord.js');

const REASON = 'Configuration du serveur avec /setup-serveur';

const ROLE_DEFINITIONS = [
  {
    key: 'owner',
    name: '👑・Owner',
    aliases: ['Owner', '👑 Owner'],
    color: 0xE74C3C,
    hoist: true,
    permissions: [PermissionFlagsBits.Administrator],
  },
  {
    key: 'admin',
    name: '🛡️・Admin',
    aliases: ['Admin', '🛡️ Admin'],
    color: 0xE67E22,
    hoist: true,
    permissions: [PermissionFlagsBits.Administrator],
  },
  {
    key: 'headstaff',
    name: '💎・Head Staff',
    aliases: ['Head Staff', 'HeadStaff', 'Responsable staff'],
    color: 0x9B59B6,
    hoist: true,
    permissions: [
      PermissionFlagsBits.ManageChannels,
      PermissionFlagsBits.ManageRoles,
      PermissionFlagsBits.ManageMessages,
      PermissionFlagsBits.ManageThreads,
      PermissionFlagsBits.ViewAuditLog,
      PermissionFlagsBits.KickMembers,
      PermissionFlagsBits.BanMembers,
      PermissionFlagsBits.ModerateMembers,
      PermissionFlagsBits.ManageNicknames,
      PermissionFlagsBits.ManageEvents,
    ],
  },
  {
    key: 'staff',
    name: '🛡️・Staff',
    aliases: ['Staff', 'Équipe'],
    color: 0x3498DB,
    hoist: true,
    permissions: [
      PermissionFlagsBits.ManageMessages,
      PermissionFlagsBits.ManageThreads,
      PermissionFlagsBits.ViewAuditLog,
      PermissionFlagsBits.ModerateMembers,
    ],
  },
  {
    key: 'moderator',
    name: '🔨・Modérateur',
    aliases: ['Modérateur', 'Moderator', 'Modo'],
    color: 0x1ABC9C,
    hoist: true,
    permissions: [
      PermissionFlagsBits.ManageMessages,
      PermissionFlagsBits.KickMembers,
      PermissionFlagsBits.ModerateMembers,
    ],
  },
  {
    key: 'support',
    name: '🎫・Support',
    aliases: ['Support', 'Aide'],
    color: 0x2ECC71,
    hoist: true,
    permissions: [PermissionFlagsBits.ReadMessageHistory],
  },
  {
    key: 'vip',
    name: '⭐・VIP',
    aliases: ['VIP', 'V.I.P'],
    color: 0xF1C40F,
    hoist: true,
    permissions: [
      PermissionFlagsBits.EmbedLinks,
      PermissionFlagsBits.AttachFiles,
      PermissionFlagsBits.UseExternalEmojis,
      PermissionFlagsBits.UseExternalStickers,
    ],
  },
  {
    key: 'member',
    name: '👥・Membres',
    aliases: ['Membre', 'Membres', '👤・Membre'],
    color: 0x95A5A6,
    hoist: false,
    permissions: [
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.ReadMessageHistory,
      PermissionFlagsBits.AddReactions,
      PermissionFlagsBits.Connect,
      PermissionFlagsBits.Speak,
    ],
  },
  {
    key: 'newbie',
    name: '🌱・Nouveau',
    aliases: ['Nouveau', 'Nouveaux'],
    color: 0xAAB7B8,
    hoist: false,
    permissions: [
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.ReadMessageHistory,
      PermissionFlagsBits.AddReactions,
    ],
  },
];

const CATEGORY_DEFINITIONS = [
  {
    key: 'welcome',
    name: '📌・ACCUEIL',
    aliases: ['📢 INFORMATIONS', 'INFORMATIONS', 'ACCUEIL'],
    access: 'readonly',
    channels: [
      ['👋・bienvenue', ['bienvenue'], 'Les nouveaux membres arrivent ici.'],
      ['📜・règlement', ['regles', 'règles', 'reglement'], 'Les règles à lire avant de participer.'],
      ['📢・annonces', ['annonces'], 'Les annonces importantes du serveur.'],
      ['🆕・mises-à-jour', ['mises-a-jour', 'updates'], 'Les nouveautés et changements du serveur.'],
      ['🎭・rôles', ['roles', 'rôles'], 'Informations pour choisir ses rôles.'],
    ],
  },
  {
    key: 'community',
    name: '💬・COMMUNAUTÉ',
    aliases: ['💬 COMMUNAUTE', 'COMMUNAUTE', 'COMMUNAUTÉ'],
    access: 'public',
    channels: [
      ['💬・général', ['general', 'général'], 'Discute avec les autres membres.'],
      ['🤖・commandes-bot', ['commandes-bot', 'bot-commands'], 'Teste les commandes du bot ici.'],
      ['📸・médias', ['media', 'médias', 'captures'], 'Partage tes images et vidéos.'],
      ['😂・memes', ['memes', 'mèmes'], 'Les memes de la communauté.'],
      ['💡・suggestions', ['suggestions'], 'Propose tes idées pour le serveur.'],
      ['📊・sondages', ['sondages', 'polls'], 'Les votes et sondages communautaires.'],
    ],
  },
  {
    key: 'game',
    name: '🎮・BEAT A BEAST',
    aliases: ['🎮 JEU', 'JEU', 'BEAT A BEAST'],
    access: 'public',
    channels: [
      ['⚔️・discussion-jeu', ['discussion-jeu'], 'Parle de Beat a Beast avec la communauté.'],
      ['📷・captures-décran', ['captures-décran', 'captures-decran'], 'Montre tes meilleurs moments.'],
      ['🐛・bugs', ['bugs-et-suggestions', 'bugs'], 'Signale les bugs rencontrés en jeu.'],
      ['🗞️・patch-notes', ['patch-notes', 'patchnotes'], 'Historique des mises à jour du jeu.'],
    ],
  },
  {
    key: 'support',
    name: '🎫・SUPPORT',
    aliases: ['SUPPORT', 'AIDE'],
    access: 'public',
    channels: [
      ['🆘・aide', ['aide'], 'Demande de l’aide à la communauté.'],
      ['❓・questions', ['questions'], 'Pose tes questions ici.'],
      ['🎟️・ouvrir-un-ticket', ['ouvrir-un-ticket', 'tickets-info', 'tickets'], 'Accède au support privé.'],
    ],
  },
  {
    key: 'voice',
    name: '🔊・VOCAUX',
    aliases: ['🔊 VOCAL', 'VOCAL', 'VOCAUX'],
    access: 'voice',
    channels: [
      ['🔊・Général', ['vocal-general', 'général-vocal'], 'Vocal principal.', 'voice'],
      ['🎮・Gaming', ['gaming', 'vocal-gaming'], 'Vocal pour jouer ensemble.', 'voice'],
      ['💤・AFK', ['afk'], 'Salon pour les membres absents.', 'voice'],
    ],
  },
  {
    key: 'staff',
    name: '🛡️・ÉQUIPE',
    aliases: ['🛡️ STAFF', 'STAFF', 'ÉQUIPE'],
    access: 'staff',
    channels: [
      ['💬・chat-staff', ['staff', 'chat-staff'], 'Discussion réservée à l’équipe.'],
      ['📋・logs', ['logs'], 'Journal interne du serveur.'],
      ['🧠・organisation', ['organisation', 'staff-ideas'], 'Organisation de l’équipe.'],
      ['📨・signalements', ['signalements', 'reports'], 'Suivi des signalements.'],
      ['🔒・Vocal staff', ['vocal-staff'], 'Vocal réservé à l’équipe.', 'voice'],
    ],
  },
  {
    key: 'admin',
    name: '👑・ADMINISTRATION',
    aliases: ['ADMINISTRATION', '👑 ADMIN'],
    access: 'admin',
    channels: [
      ['🔐・admin', ['admin', 'administration'], 'Espace privé des administrateurs.'],
      ['⚙️・configuration', ['configuration', 'config'], 'Organisation et réglages du serveur.'],
    ],
  },
];

module.exports = {
  data: new SlashCommandBuilder()
    .setName('setup-serveur')
    .setDescription('Crée un serveur complet avec 9 rôles, catégories, salons et permissions')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    // Accuse réception immédiatement : Discord n'affichera pas « L'application ne répond plus ».
    await interaction.deferReply({ ephemeral: true });

    if (!interaction.inGuild()) {
      return interaction.editReply('❌ Cette commande doit être utilisée dans un serveur.');
    }

    if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
      return interaction.editReply('❌ Seuls les administrateurs peuvent utiliser cette commande.');
    }

    try {
    await interaction.editReply('⏳ Préparation de la structure du serveur…');
    const guild = interaction.guild;
    const botMember = await guild.members.fetchMe().catch(() => null);
    if (!botMember?.permissions.has(PermissionFlagsBits.ManageChannels) || !botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
      return interaction.editReply('❌ Le bot doit avoir les permissions **Gérer les salons** et **Gérer les rôles** pour construire le serveur.');
    }

    await guild.roles.fetch().catch(() => null);
    await guild.channels.fetch().catch(() => null);

    const stats = {
      rolesCreated: 0,
      rolesUpdated: 0,
      categoriesCreated: 0,
      categoriesUpdated: 0,
      channelsCreated: 0,
      channelsUpdated: 0,
    };
    const roles = {};

    // Création ou mise à niveau des 9 rôles du modèle.
    await interaction.editReply('👑 Création et réglage des 9 rôles…');
    for (const definition of ROLE_DEFINITIONS) {
      let role = guild.roles.cache.find((candidate) =>
        candidate.name === definition.name || definition.aliases.includes(candidate.name),
      );

      const roleOptions = {
        name: definition.name,
        color: definition.color,
        hoist: definition.hoist,
        mentionable: false,
        permissions: definition.permissions,
      };

      if (role) {
        await role.edit(roleOptions, REASON);
        stats.rolesUpdated += 1;
      } else {
        role = await guild.roles.create({ ...roleOptions, reason: REASON });
        stats.rolesCreated += 1;
      }
      roles[definition.key] = role;
    }

    // Place les rôles dans une hiérarchie cohérente, du plus bas au plus haut.
    // Les rôles existants qui ne font pas partie du modèle ne sont pas repositionnés.
    let hierarchyMessage = 'Hiérarchie des rôles organisée.';
    try {
      await guild.roles.fetch();
      const refreshedBot = await guild.members.fetchMe();
      const hierarchy = ['newbie', 'member', 'vip', 'support', 'moderator', 'staff', 'headstaff', 'admin', 'owner'];
      const highestPosition = refreshedBot.roles.highest.position;
      if (highestPosition - 1 >= hierarchy.length) {
        const startPosition = highestPosition - hierarchy.length;
        await guild.roles.setPositions(hierarchy.map((key, index) => ({
          role: roles[key].id,
          position: startPosition + index,
        })));
      } else {
        hierarchyMessage = 'Rôles créés, mais la hiérarchie automatique a été limitée par la position du rôle du bot. Place le rôle du bot au-dessus des rôles du modèle dans Paramètres du serveur → Rôles.';
      }
    } catch (error) {
      console.warn('[setup-serveur] Hiérarchie des rôles non réorganisée :', error.message);
      hierarchyMessage = 'Rôles créés, mais Discord n’a pas autorisé leur réorganisation. Vérifie que le rôle du bot est au-dessus des rôles du modèle.';
    }

    await interaction.editReply('🛡️ Rôles prêts. Configuration des permissions…');

    const everyoneId = guild.roles.everyone.id;
    const ownerAdmin = [roles.owner.id, roles.admin.id];
    const leadership = [...ownerAdmin, roles.headstaff.id];
    const staffRoles = [...leadership, roles.staff.id, roles.moderator.id, roles.support.id];

    const botOverwrite = {
      id: botMember.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ManageMessages,
        PermissionFlagsBits.EmbedLinks,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.ManageChannels,
      ],
    };

    const everyoneCanChat = {
      id: everyoneId,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.AddReactions,
        PermissionFlagsBits.EmbedLinks,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.UseApplicationCommands,
      ],
    };

    const roleCanPost = [roles.owner.id, roles.admin.id, roles.headstaff.id, roles.staff.id].map((id) => ({
      id,
      allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages],
    }));

    function categoryPermissions(access) {
      if (access === 'readonly') {
        return [
          {
            id: everyoneId,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.UseApplicationCommands],
            deny: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.AddReactions],
          },
          ...roleCanPost,
          botOverwrite,
        ];
      }

      if (access === 'staff') {
        return [
          { id: everyoneId, deny: [PermissionFlagsBits.ViewChannel] },
          ...staffRoles.map((id) => ({
            id,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages],
          })),
          botOverwrite,
        ];
      }

      if (access === 'admin') {
        return [
          { id: everyoneId, deny: [PermissionFlagsBits.ViewChannel] },
          ...ownerAdmin.map((id) => ({
            id,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages],
          })),
          botOverwrite,
        ];
      }

      if (access === 'voice') {
        return [
          {
            id: everyoneId,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak, PermissionFlagsBits.UseVAD],
          },
          ...staffRoles.map((id) => ({
            id,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak, PermissionFlagsBits.MuteMembers, PermissionFlagsBits.DeafenMembers, PermissionFlagsBits.MoveMembers],
          })),
          botOverwrite,
        ];
      }

      return [
        everyoneCanChat,
        ...staffRoles.map((id) => ({
          id,
          allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageMessages],
        })),
        botOverwrite,
      ];
    }

    async function getOrCreateCategory(definition) {
      let category = guild.channels.cache.find((channel) =>
        channel.type === ChannelType.GuildCategory &&
        (channel.name === definition.name || definition.aliases.includes(channel.name)),
      );

      if (category) {
        if (category.name !== definition.name) await category.setName(definition.name, REASON);
        await category.permissionOverwrites.set(categoryPermissions(definition.access), REASON);
        stats.categoriesUpdated += 1;
      } else {
        category = await guild.channels.create({
          name: definition.name,
          type: ChannelType.GuildCategory,
          permissionOverwrites: categoryPermissions(definition.access),
          reason: REASON,
        });
        stats.categoriesCreated += 1;
      }
      return category;
    }

    async function getOrCreateChannel(category, definition) {
      const [name, aliases, topic, typeName] = definition;
      const type = typeName === 'voice' ? ChannelType.GuildVoice : ChannelType.GuildText;
      let channel = guild.channels.cache.find((candidate) =>
        candidate.parentId === category.id &&
        candidate.type === type &&
        (candidate.name === name || aliases.includes(candidate.name)),
      );

      if (channel) {
        if (channel.name !== name) await channel.setName(name, REASON);
        if (type === ChannelType.GuildText && topic) await channel.setTopic(topic, REASON).catch(() => null);
        await channel.lockPermissions().catch(() => null);
        stats.channelsUpdated += 1;
      } else {
        channel = await guild.channels.create({
          name,
          type,
          parent: category.id,
          ...(type === ChannelType.GuildText && topic ? { topic } : {}),
          reason: REASON,
        });
        await channel.lockPermissions().catch(() => null);
        stats.channelsCreated += 1;
      }
      return channel;
    }

    let categoriesDone = 0;
    for (const definition of CATEGORY_DEFINITIONS) {
      const category = await getOrCreateCategory(definition);
      for (const channelDefinition of definition.channels) {
        await getOrCreateChannel(category, channelDefinition);
      }
      categoriesDone += 1;
      await interaction.editReply(`🏗️ Création des catégories et salons… (${categoriesDone}/${CATEGORY_DEFINITIONS.length})`);
    }

    return interaction.editReply(
      '✨ **Ton serveur a été structuré !**\n\n' +
      `**Rôles :** ${stats.rolesCreated} créés · ${stats.rolesUpdated} mis à jour (9 rôles au total)\n` +
      `**Catégories :** ${stats.categoriesCreated} créées · ${stats.categoriesUpdated} actualisées\n` +
      `**Salons :** ${stats.channelsCreated} créés · ${stats.channelsUpdated} actualisés\n\n` +
      `**Hiérarchie :** ${hierarchyMessage}\n\n` +
      '👑 Les rôles **Owner** et **Admin** ont les permissions administrateur. Attribue-les uniquement aux personnes de confiance. ' +
      'Le bot ne distribue pas automatiquement les rôles Owner, Admin ou Membres : attribue-les aux bonnes personnes dans les paramètres du serveur.'
    );
    } catch (error) {
      console.error(`[setup-serveur] Échec sur le serveur ${interaction.guildId} :`, error);
      return interaction.editReply(
        '❌ La configuration a été interrompue. Vérifie que le rôle du bot est assez haut et qu’il possède **Gérer les rôles** et **Gérer les salons**. ' +
        `Détail : ${String(error.message || error).slice(0, 300)}`,
      );
    }
  },
};
