const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  EmbedBuilder,
} = require('discord.js');

const SEP = '・';

// ───────────── RÔLES (du plus haut au plus bas) ─────────────
const ROLES = [
  {
    key: 'mod',
    name: '🛡️ Modérateur',
    color: 0xe74c3c,
    hoist: true,
    permissions: [
      PermissionFlagsBits.KickMembers,
      PermissionFlagsBits.BanMembers,
      PermissionFlagsBits.ManageMessages,
      PermissionFlagsBits.ModerateMembers,
    ],
  },
  { key: 'joueur', name: '🎮 Joueur', color: 0x2ecc71, hoist: true },
  { key: 'membre', name: '✅ Membre', color: 0x3498db },
  { key: 'notifs', name: '🔔 Notifications', color: 0xf1c40f, mentionable: true },
];

// ───────────── STRUCTURE ─────────────
// type : 'readonly' (lecture seule), 'staff' (privé modos), 'text' (normal), 'voice' (vocal)
const STRUCTURE = [
  {
    name: '📢 INFOS',
    channels: [
      { name: `📜${SEP}règles`, type: 'readonly', topic: 'Les règles du serveur. Merci de les lire !' },
      { name: `📣${SEP}annonces`, type: 'readonly', topic: 'Les annonces importantes.' },
      { name: `🔄${SEP}mises-à-jour`, type: 'readonly', topic: 'Les nouveautés du jeu et du serveur.' },
    ],
  },
  {
    name: '👋 ACCUEIL',
    channels: [
      { name: `🎉${SEP}bienvenue`, type: 'readonly', topic: 'Bienvenue aux nouveaux !' },
      { name: `🚪${SEP}départs`, type: 'readonly', topic: 'Ceux qui nous quittent...' },
    ],
  },
  {
    name: '💬 GÉNÉRAL',
    channels: [
      { name: `💬${SEP}général`, type: 'text', topic: 'Discutez de tout et de rien !' },
      { name: `😂${SEP}memes`, type: 'text', topic: 'Vos meilleurs memes.' },
      { name: `🤖${SEP}commandes-bot`, type: 'text', topic: 'Testez les commandes du bot ici.' },
      { name: `🗨️${SEP}off-topic`, type: 'text', topic: 'Hors sujet autorisé.' },
    ],
  },
  {
    name: '🎮 BEAT A BEAST',
    channels: [
      { name: `🎮${SEP}discussion-jeu`, type: 'text', topic: 'Parlez de Beat a Beast !' },
      { name: `🐛${SEP}bugs-et-suggestions`, type: 'text', topic: 'Un bug ? Une idée ? C\'est ici.' },
      { name: `📸${SEP}captures-décran`, type: 'text', topic: 'Montrez vos plus belles captures.' },
    ],
  },
  {
    name: '🔊 VOCAL',
    channels: [
      { name: '🔊 Général', type: 'voice' },
      { name: '🎮 Jeu 1', type: 'voice' },
      { name: '🎮 Jeu 2', type: 'voice' },
      { name: '😴 AFK', type: 'voice' },
    ],
  },
  {
    name: '🎫 SUPPORT',
    channels: [
      { name: `🎫${SEP}tickets-info`, type: 'readonly', topic: 'Besoin d\'aide ? Ouvrez un ticket.' },
    ],
  },
  {
    name: '🛡️ STAFF',
    staff: true, // toute la catégorie est privée
    channels: [
      { name: `🛡️${SEP}logs-modération`, type: 'staff', topic: 'Logs du bot (ban, kick, anti-spam...).' },
      { name: `💼${SEP}discussion-staff`, type: 'staff', topic: 'Discussion privée de l\'équipe.' },
    ],
  },
];

module.exports = {
  data: new SlashCommandBuilder()
    .setName('setup-serveur')
    .setDescription('Crée automatiquement les rôles, catégories et salons du serveur')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    await interaction.deferReply({ ephemeral: true });

    const guild = interaction.guild;
    const everyone = guild.roles.everyone;

    // On charge l'état actuel du serveur pour éviter les doublons
    await guild.roles.fetch();
    await guild.channels.fetch();

    let rolesCrees = 0;
    let salonsCrees = 0;
    const roles = {};
    const ids = {};
    const nouveaux = {}; // salons créés pendant CETTE exécution (pour les messages d'accueil)

    // ───── 1. Rôles ─────
    for (const r of ROLES) {
      let role = guild.roles.cache.find(x => x.name === r.name);
      if (!role) {
        role = await guild.roles.create({
          name: r.name,
          color: r.color,
          hoist: r.hoist ?? false,
          mentionable: r.mentionable ?? false,
          permissions: r.permissions ?? [],
          reason: 'Setup automatique du serveur',
        });
        rolesCrees++;
      }
      roles[r.key] = role;
    }

    // ───── 2. Catégories et salons ─────
    const overwritesPour = (type, staffCategorie) => {
      if (type === 'staff' || staffCategorie) {
        return [
          { id: everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
          { id: roles.mod.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] },
        ];
      }
      if (type === 'readonly') {
        return [
          { id: everyone.id, deny: [PermissionFlagsBits.SendMessages] },
          { id: roles.mod.id, allow: [PermissionFlagsBits.SendMessages] },
        ];
      }
      return [];
    };

    for (const cat of STRUCTURE) {
      let categorie = guild.channels.cache.find(
        c => c.type === ChannelType.GuildCategory && c.name === cat.name
      );
      if (!categorie) {
        categorie = await guild.channels.create({
          name: cat.name,
          type: ChannelType.GuildCategory,
          permissionOverwrites: overwritesPour(null, cat.staff),
        });
        salonsCrees++;
      }

      for (const ch of cat.channels) {
        const type = ch.type === 'voice' ? ChannelType.GuildVoice : ChannelType.GuildText;

        let salon = guild.channels.cache.find(
          c => c.parentId === categorie.id && c.name === ch.name
        );

        if (!salon) {
          salon = await guild.channels.create({
            name: ch.name,
            type,
            parent: categorie.id,
            topic: ch.topic,
            permissionOverwrites: overwritesPour(ch.type, cat.staff),
          });
          salonsCrees++;
          nouveaux[ch.name] = salon;
        }
        ids[ch.name] = salon.id;
      }
    }

    // ───── 3. Messages d'accueil (seulement dans les salons nouvellement créés) ─────
    try {
      const regles = nouveaux[`📜${SEP}règles`];
      if (regles) {
        await regles.send({
          embeds: [
            new EmbedBuilder()
              .setTitle('📜 Règles du serveur')
              .setColor(0xe74c3c)
              .setDescription(
                [
                  '**1.** Respecte tout le monde, pas d\'insultes ni de harcèlement.',
                  '**2.** Pas de spam, de pub ou de liens douteux.',
                  '**3.** Pas de contenu choquant ou inapproprié.',
                  '**4.** Écoute les modérateurs 🛡️',
                  '**5.** Amuse-toi, c\'est le plus important ! 🎉',
                ].join('\n')
              ),
          ],
        });
      }

      const general = nouveaux[`💬${SEP}général`];
      if (general) {
        await general.send(`👋 Bienvenue sur le serveur ! Présentez-vous et amusez-vous bien 🎉`);
      }

      const jeu = nouveaux[`🎮${SEP}discussion-jeu`];
      if (jeu) {
        await jeu.send('🎮 Ici on parle de **Beat a Beast** : astuces, builds, défis...');
      }
    } catch (err) {
      console.error('Erreur envoi messages de bienvenue :', err);
    }

    // ───── 4. Résumé + IDs à copier dans Render ─────
    const lignes = [
      '✅ **Serveur configuré !**',
      `• Rôles créés : **${rolesCrees}**`,
      `• Catégories/salons créés : **${salonsCrees}**`,
      '',
      '📋 **À copier dans Render > Environment :**',
      `WELCOME_CHANNEL_ID=${ids[`🎉${SEP}bienvenue`] ?? ''}`,
      `LEAVE_CHANNEL_ID=${ids[`🚪${SEP}départs`] ?? ''}`,
      `MOD_LOG_CHANNEL_ID=${ids[`🛡️${SEP}logs-modération`] ?? ''}`,
    ];

    await interaction.editReply(lignes.join('\n'));
  },
};
