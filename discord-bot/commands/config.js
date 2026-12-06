// commands/config.js
// Permet de régler le bot directement depuis Discord, sans toucher au .env ni redéployer.
const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder, ChannelType } = require('discord.js');
const config = require('../config');
const { getSettings, updateSettings } = require('../utils/settingsStore');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('config')
    .setDescription('Configure le bot pour ce serveur')
    .addSubcommand((sub) =>
      sub.setName('voir').setDescription('Affiche la configuration actuelle du bot'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('bienvenue')
        .setDescription('Définit le salon des messages de bienvenue')
        .addChannelOption((opt) =>
          opt.setName('salon').setDescription('Le salon').addChannelTypes(ChannelType.GuildText).setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('depart')
        .setDescription('Définit le salon des messages de départ')
        .addChannelOption((opt) =>
          opt.setName('salon').setDescription('Le salon').addChannelTypes(ChannelType.GuildText).setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('logs')
        .setDescription('Définit le salon des logs de modération')
        .addChannelOption((opt) =>
          opt.setName('salon').setDescription('Le salon').addChannelTypes(ChannelType.GuildText).setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('ticket-categorie')
        .setDescription('Définit la catégorie où seront créés les salons de tickets')
        .addChannelOption((opt) =>
          opt.setName('categorie').setDescription('La catégorie').addChannelTypes(ChannelType.GuildCategory).setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('ticket-staff')
        .setDescription('Définit le rôle qui peut voir et gérer les tickets')
        .addRoleOption((opt) => opt.setName('role').setDescription('Le rôle staff').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('honeypot')
        .setDescription('Définit le salon piège anti-bot (ban instantané si quelqu\'un y écrit)')
        .addChannelOption((opt) =>
          opt.setName('salon').setDescription('Le salon piège').addChannelTypes(ChannelType.GuildText).setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('suggestions-salon')
        .setDescription('Définit le salon où /suggestion poste les suggestions')
        .addChannelOption((opt) =>
          opt.setName('salon').setDescription('Le salon').addChannelTypes(ChannelType.GuildText).setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('bugs-salon')
        .setDescription('Définit le salon où /bug envoie les rapports de bug')
        .addChannelOption((opt) =>
          opt.setName('salon').setDescription('Le salon').addChannelTypes(ChannelType.GuildText).setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('age-minimum')
        .setDescription('Kick automatiquement les comptes Discord trop récents à l\'arrivée (anti-raid)')
        .addIntegerOption((opt) =>
          opt
            .setName('jours')
            .setDescription('Âge minimum du compte en jours (0 pour désactiver)')
            .setMinValue(0)
            .setMaxValue(365)
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('lien-autoriser')
        .setDescription('Autorise un nom de domaine dans les messages (ex: youtube.com)')
        .addStringOption((opt) => opt.setName('domaine').setDescription('ex: youtube.com').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('lien-retirer')
        .setDescription('Retire un nom de domaine de la liste autorisée')
        .addStringOption((opt) => opt.setName('domaine').setDescription('ex: youtube.com').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('lien-bloquer')
        .setDescription('Bloque un nom de domaine précis (toujours supprimé, même sans liste blanche active)')
        .addStringOption((opt) => opt.setName('domaine').setDescription('ex: site-arnaque.com').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('lien-debloquer')
        .setDescription('Retire un domaine de la liste noire')
        .addStringOption((opt) => opt.setName('domaine').setDescription('ex: site-arnaque.com').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('boutique-ajouter')
        .setDescription('Ajoute un rôle achetable avec /boutique')
        .addRoleOption((opt) => opt.setName('role').setDescription('Le rôle à vendre').setRequired(true))
        .addIntegerOption((opt) =>
          opt.setName('prix').setDescription('Prix en pièces').setMinValue(1).setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('boutique-retirer')
        .setDescription('Retire un rôle de la boutique')
        .addRoleOption((opt) => opt.setName('role').setDescription('Le rôle à retirer').setRequired(true)),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;

    if (sub === 'voir') {
      const s = getSettings(guildId);
      const fmt = (id) => (id ? `<#${id}>` : '❌ non configuré');
      const embed = new EmbedBuilder()
        .setColor(config.colors.info)
        .setTitle('⚙️ Configuration actuelle')
        .addFields(
          { name: 'Bienvenue', value: fmt(s.welcomeChannelId), inline: true },
          { name: 'Départ', value: fmt(s.leaveChannelId), inline: true },
          { name: 'Logs modération', value: fmt(s.modLogChannelId), inline: true },
          { name: 'Catégorie tickets', value: s.ticketCategoryId ? `<#${s.ticketCategoryId}>` : '❌ non configuré', inline: true },
          { name: 'Rôle staff tickets', value: s.ticketStaffRoleId ? `<@&${s.ticketStaffRoleId}>` : '❌ non configuré', inline: true },
          { name: 'Salon honeypot', value: fmt(s.honeypotChannelId), inline: true },
          { name: 'Salon suggestions', value: fmt(s.suggestionsChannelId), inline: true },
          { name: 'Salon bugs', value: fmt(s.bugsChannelId), inline: true },
          { name: 'Âge minimum compte', value: s.minAccountAgeMs ? `${Math.round(s.minAccountAgeMs / 86400000)} jour(s)` : '❌ désactivé', inline: true },
          {
            name: 'Liste blanche de liens',
            value: s.allowedLinks.length ? `Seuls ces domaines sont autorisés : ${s.allowedLinks.join(', ')}` : 'Désactivée (tous les liens sont autorisés, sauf liste noire ci-dessous)',
          },
          {
            name: 'Liste noire de liens',
            value: s.blockedLinks.length ? s.blockedLinks.join(', ') : 'Vide',
          },
          {
            name: 'Boutique',
            value: s.shopRoles.length ? s.shopRoles.map((r) => `<@&${r.roleId}> — ${r.price} 🪙`).join('\n') : 'Vide',
          },
        );
      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    if (sub === 'bienvenue') {
      const channel = interaction.options.getChannel('salon');
      updateSettings(guildId, { welcomeChannelId: channel.id });
      return interaction.reply({ content: `✅ Les messages de bienvenue seront envoyés dans ${channel}.`, ephemeral: true });
    }

    if (sub === 'depart') {
      const channel = interaction.options.getChannel('salon');
      updateSettings(guildId, { leaveChannelId: channel.id });
      return interaction.reply({ content: `✅ Les messages de départ seront envoyés dans ${channel}.`, ephemeral: true });
    }

    if (sub === 'logs') {
      const channel = interaction.options.getChannel('salon');
      updateSettings(guildId, { modLogChannelId: channel.id });
      return interaction.reply({ content: `✅ Les logs de modération seront envoyés dans ${channel}.`, ephemeral: true });
    }

    if (sub === 'ticket-categorie') {
      const category = interaction.options.getChannel('categorie');
      updateSettings(guildId, { ticketCategoryId: category.id });
      return interaction.reply({ content: `✅ Les tickets seront créés dans la catégorie **${category.name}**.`, ephemeral: true });
    }

    if (sub === 'ticket-staff') {
      const role = interaction.options.getRole('role');
      updateSettings(guildId, { ticketStaffRoleId: role.id });
      return interaction.reply({ content: `✅ Le rôle ${role} pourra désormais voir et gérer les tickets.`, ephemeral: true });
    }

    if (sub === 'honeypot') {
      const channel = interaction.options.getChannel('salon');
      updateSettings(guildId, { honeypotChannelId: channel.id });
      return interaction.reply({
        content: `✅ ${channel} est maintenant le salon piège. ⚠️ Pense à retirer la permission "Voir le salon" pour tes rôles de confiance (staff, membres vérifiés), pour que seuls les bots/raideurs non filtrés puissent le voir et tombent dedans.`,
        ephemeral: true,
      });
    }

    if (sub === 'suggestions-salon') {
      const channel = interaction.options.getChannel('salon');
      updateSettings(guildId, { suggestionsChannelId: channel.id });
      return interaction.reply({ content: `✅ Les suggestions (/suggestion) seront postées dans ${channel}.`, ephemeral: true });
    }

    if (sub === 'bugs-salon') {
      const channel = interaction.options.getChannel('salon');
      updateSettings(guildId, { bugsChannelId: channel.id });
      return interaction.reply({ content: `✅ Les rapports de bug (/bug) seront envoyés dans ${channel}.`, ephemeral: true });
    }

    if (sub === 'age-minimum') {
      const days = interaction.options.getInteger('jours');
      updateSettings(guildId, { minAccountAgeMs: days * 24 * 60 * 60 * 1000 });
      return interaction.reply({
        content: days === 0
          ? '✅ Vérification de l\'âge du compte désactivée.'
          : `✅ Les comptes Discord créés il y a moins de **${days} jour(s)** seront automatiquement expulsés à l'arrivée.`,
        ephemeral: true,
      });
    }

    if (sub === 'lien-autoriser') {
      const domain = interaction.options.getString('domaine').toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '');
      const s = getSettings(guildId);
      if (!s.allowedLinks.includes(domain)) {
        updateSettings(guildId, { allowedLinks: [...s.allowedLinks, domain] });
      }
      return interaction.reply({ content: `✅ Le domaine **${domain}** est maintenant autorisé dans les messages.`, ephemeral: true });
    }

    if (sub === 'lien-retirer') {
      const domain = interaction.options.getString('domaine').toLowerCase();
      const s = getSettings(guildId);
      updateSettings(guildId, { allowedLinks: s.allowedLinks.filter((d) => d !== domain) });
      return interaction.reply({ content: `✅ Le domaine **${domain}** a été retiré de la liste autorisée.`, ephemeral: true });
    }

    if (sub === 'lien-bloquer') {
      const domain = interaction.options.getString('domaine').toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '');
      const s = getSettings(guildId);
      if (!s.blockedLinks.includes(domain)) {
        updateSettings(guildId, { blockedLinks: [...s.blockedLinks, domain] });
      }
      return interaction.reply({ content: `✅ Le domaine **${domain}** est maintenant bloqué (toujours supprimé des messages).`, ephemeral: true });
    }

    if (sub === 'lien-debloquer') {
      const domain = interaction.options.getString('domaine').toLowerCase();
      const s = getSettings(guildId);
      updateSettings(guildId, { blockedLinks: s.blockedLinks.filter((d) => d !== domain) });
      return interaction.reply({ content: `✅ Le domaine **${domain}** a été retiré de la liste noire.`, ephemeral: true });
    }

    if (sub === 'boutique-ajouter') {
      const role = interaction.options.getRole('role');
      const price = interaction.options.getInteger('prix');
      const s = getSettings(guildId);
      const shopRoles = s.shopRoles.filter((r) => r.roleId !== role.id);
      shopRoles.push({ roleId: role.id, price });
      updateSettings(guildId, { shopRoles });
      return interaction.reply({ content: `✅ ${role} est maintenant en vente pour **${price} 🪙** dans /boutique.`, ephemeral: true });
    }

    if (sub === 'boutique-retirer') {
      const role = interaction.options.getRole('role');
      const s = getSettings(guildId);
      updateSettings(guildId, { shopRoles: s.shopRoles.filter((r) => r.roleId !== role.id) });
      return interaction.reply({ content: `✅ ${role} a été retiré de la boutique.`, ephemeral: true });
    }
  },
};
