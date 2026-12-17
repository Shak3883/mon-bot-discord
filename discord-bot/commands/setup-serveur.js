// commands/setup-serveur.js
// Construit un serveur communautaire complet : rôles hiérarchisés, catégories,
// salons avec emojis et permissions adaptées. La commande peut être relancée :
// elle réutilise et met à jour les éléments de ce modèle au lieu de les dupliquer.

const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  EmbedBuilder,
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
      ['👋・bienvenue', ['bienvenue'], 'Les informations d’accueil des nouveaux membres.'],
      ['👋・arrivées', ['arrivees', 'arrivée', 'arrivee'], 'Salon prévu pour les notifications automatiques lorsqu’un membre rejoint le serveur.'],
      ['🚪・départs', ['departs', 'depart', 'départ'], 'Salon prévu pour les notifications automatiques lorsqu’un membre quitte le serveur.'],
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


function buildRulesEmbed(marker, guildName) {
  return new EmbedBuilder()
    .setColor(0xE74C3C)
    .setTitle('📜 RÈGLEMENT DU SERVEUR')
    .setDescription(
      `Bienvenue sur **${guildName}** ! En restant ici, tu acceptes les règles suivantes.\n\n` +
      '**1. Respect** — respecte les autres. Les insultes répétées, le harcèlement, les menaces et les discriminations sont interdits.\n' +
      '**2. Pas de spam** — évite le flood, les messages répétés, le spam de mentions et les abus d’emojis.\n' +
      '**3. Contenu approprié** — pas de contenu pornographique, choquant, violent ou illégal.\n' +
      '**4. Pas de publicité sauvage** — pas de publicité, de liens d’invitation ou de promotion sans autorisation du staff.\n' +
      '**5. Utilise les bons salons** — poste tes messages dans le salon adapté et respecte son sujet.\n' +
      '**6. Sécurité** — ne partage jamais tes mots de passe, tokens ou informations personnelles. Méfie-toi des liens suspects et des faux cadeaux.\n' +
      '**7. Jeu et communauté** — les triches, exploits utilisés pour nuire, arnaques et comportements visant à gâcher l’expérience des autres sont interdits.\n' +
      '**8. Staff** — suis les consignes raisonnables de l’équipe. En cas de problème, ouvre un ticket ou contacte le staff calmement.\n\n' +
      '⚠️ Selon la gravité, le non-respect du règlement peut entraîner un avertissement, un mute, une expulsion ou un bannissement.'
    )
    .addFields({
      name: '✅ Avant de participer',
      value: 'Lis les règles, vérifie les explications en haut des salons et garde une attitude respectueuse. Bon séjour parmi nous !',
    })
    .setFooter({ text: marker })
    .setTimestamp();
}

function buildChannelGuideEmbed({ marker, guildName, channel, category, topic }) {
  const channelDescription = topic || 'Utilise ce salon pour échanger avec la communauté.';
  const extraTips = getChannelTips(channel.name, category.key);

  return new EmbedBuilder()
    .setColor(0x5865F2)
    .setTitle(`📌 Comment utiliser ${channel.name}`)
    .setDescription(
      `Bienvenue dans **${channel.name}** de **${guildName}** !\n\n` +
      `**À quoi sert ce salon ?**\n${channelDescription}\n\n` +
      `**À retenir :**\n${extraTips}\n\n` +
      'Merci de rester dans le sujet, de respecter les autres membres et le règlement du serveur.'
    )
    .setFooter({ text: marker })
    .setTimestamp();
}

function getChannelTips(channelName, categoryKey) {
  const name = channelName.toLowerCase();
  if (name.includes('bienvenue')) return '• Accueille les nouveaux membres.\n• Consulte le règlement avant de participer.\n• Choisis tes rôles si un message de sélection est disponible.';
  if (name.includes('annonces')) return '• Consulte ici les informations officielles.\n• Ce salon est réservé aux annonces de l’équipe.';
  if (name.includes('mise') || name.includes('updates')) return '• Retrouve ici les changements et nouveautés.\n• Vérifie les dates des publications.';
  if (name.includes('rôle') || name.includes('role')) return '• Consulte les rôles disponibles.\n• Utilise les boutons de sélection lorsqu’ils sont proposés.';
  if (name.includes('commande')) return '• Essaie ici les commandes slash du bot.\n• Tape `/` pour voir les commandes disponibles.';
  if (name.includes('suggestion')) return '• Explique ton idée clairement.\n• Utilise `/suggestion` si la commande est activée.';
  if (name.includes('sondage')) return '• Vote en utilisant les réactions ou boutons du sondage.\n• Respecte les avis différents du tien.';
  if (name.includes('bug')) return '• Décris le problème et les étapes pour le reproduire.\n• Ajoute une capture si elle peut aider.\n• Utilise `/bug` si disponible.';
  if (name.includes('patch')) return '• Consulte les notes de mise à jour de Beat a Beast.\n• Les nouveautés importantes sont détaillées ici.';
  if (name.includes('ticket')) return '• Ouvre un ticket pour contacter le support.\n• Décris ton problème sans ouvrir plusieurs demandes identiques.';
  if (name.includes('logs')) return '• Salon technique réservé à l’équipe.\n• Les membres ne doivent pas y publier.';
  if (name.includes('staff') || name.includes('organisation') || name.includes('signalement')) return '• Espace réservé à l’équipe.\n• Partage uniquement les informations utiles à la gestion du serveur.';
  if (name.includes('admin') || name.includes('configuration')) return '• Salon privé réservé aux administrateurs.\n• Utilise-le pour organiser et configurer le serveur.';
  if (categoryKey === 'game') return '• Garde les discussions liées à Beat a Beast.\n• Évite le spam et les spoilers sans prévenir.';
  if (categoryKey === 'voice') return '• Respecte les personnes présentes.\n• Évite les sons forts et les interruptions.';
  if (categoryKey === 'community') return '• Discute tranquillement avec les autres membres.\n• Évite le flood et respecte le sujet du salon.';
  if (categoryKey === 'support') return '• Explique clairement ta question.\n• Ne partage aucune information personnelle ou mot de passe.';
  return '• Poste des messages en rapport avec le sujet du salon.\n• Respecte les autres membres et les consignes du staff.';
}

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
    const configuredTextChannels = [];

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
        const channel = await getOrCreateChannel(category, channelDefinition);
        if (channel.type === ChannelType.GuildText) {
          // Les salons arrivées/départs sont réservés aux notifications des
          // commandes de configuration existantes : /setup-serveur ne publie
          // pas de guide dedans et ne modifie aucun réglage de bienvenue/départ.
          const normalizedChannelName = channel.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
          const isArrivalDepartureChannel = normalizedChannelName.includes('arrivee') || normalizedChannelName.includes('depart');
          if (!isArrivalDepartureChannel) {
            configuredTextChannels.push({ channel, definition: channelDefinition, category: definition });
          }
        }
      }
      categoriesDone += 1;
      await interaction.editReply(`🏗️ Création des catégories et salons… (${categoriesDone}/${CATEGORY_DEFINITIONS.length})`);
    }

    // Publie un guide lisible dans chaque salon textuel et le règlement complet
    // dans #règlement. Les marqueurs permettent de modifier les anciens guides
    // lors d'une nouvelle exécution au lieu d'envoyer des doublons.
    let guidesCreated = 0;
    let guidesUpdated = 0;
    let guideErrors = 0;
    let rulesPublished = false;

    await interaction.editReply('📚 Publication du règlement et des explications dans les salons…');

    for (const item of configuredTextChannels) {
      const { channel, definition, category } = item;
      const [channelName, aliases, topic] = definition;
      const isRulesChannel = /r[eè]glement|r[eè]gles/i.test(channelName) ||
        aliases.some((alias) => /^(regles|règles|reglement)$/i.test(alias));

      const marker = isRulesChannel
        ? `setup-guide:rules:${channel.id}`
        : `setup-guide:channel:${channel.id}`;

      const embed = isRulesChannel
        ? buildRulesEmbed(marker, guild.name)
        : buildChannelGuideEmbed({ marker, guildName: guild.name, channel, category, topic });

      try {
        const recentMessages = await channel.messages.fetch({ limit: 30 });
        const oldGuide = recentMessages.find((message) =>
          message.author.id === botMember.id &&
          message.embeds.some((existingEmbed) => existingEmbed.footer?.text === marker),
        );

        let postedMessage;
        if (oldGuide) {
          postedMessage = await oldGuide.edit({ embeds: [embed], allowedMentions: { parse: [] } });
          guidesUpdated += 1;
        } else {
          postedMessage = await channel.send({ embeds: [embed], allowedMentions: { parse: [] } });
          guidesCreated += 1;
        }

        if (isRulesChannel) {
          rulesPublished = true;
          await postedMessage.pin().catch(() => null);
        }
      } catch (guideError) {
        guideErrors += 1;
        console.warn(`[setup-serveur] Impossible de publier le guide dans #${channel.name}:`, guideError.message);
      }
    }

    return interaction.editReply(
      '✨ **Ton serveur a été structuré !**\n\n' +
      `**Rôles :** ${stats.rolesCreated} créés · ${stats.rolesUpdated} mis à jour (9 rôles au total)\n` +
      `**Catégories :** ${stats.categoriesCreated} créées · ${stats.categoriesUpdated} actualisées\n` +
      `**Salons :** ${stats.channelsCreated} créés · ${stats.channelsUpdated} actualisés\n` +
      `**Guides des salons :** ${guidesCreated} publiés · ${guidesUpdated} actualisés · ${guideErrors} erreurs\n` +
      `**Règlement :** ${rulesPublished ? 'publié et épinglé dans le salon règlement' : 'non publié (vérifie les permissions du bot dans le salon règlement)'}\n\n` +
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
