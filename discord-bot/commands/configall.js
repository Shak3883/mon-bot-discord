// commands/configall.js
// Tableau de bord UNIQUE pour configurer le bot : remplace les anciennes commandes
// /config (15 sous-commandes) et /automod (7 sous-commandes) par UN SEUL panneau
// à boutons et menus déroulants, qui se met à jour dans le même message à chaque clic.
// Les sélections de salon/rôle utilisent les vrais menus Discord (ChannelSelectMenu,
// RoleSelectMenu) : plus besoin de taper le nom d'un salon ou de mentionner un rôle.
// Seuls les champs vraiment libres (liste de liens, mots interdits, nombres) passent
// par un petit formulaire (modal), pré-rempli avec la valeur actuelle.

const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  RoleSelectMenuBuilder,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChannelType,
} = require('discord.js');
const config = require('../config');
const { getSettings, updateSettings } = require('../utils/settingsStore');
const { readAutomod } = require('../utils/automod');
const { parseDuration } = require('../utils/duration');

const PREFIX = 'cfgall';
const MAX_WORDS = 200;
const MAX_TIMEOUT_MS = 28 * 24 * 60 * 60 * 1000; // limite de Discord : 28 jours

const cid = (...parts) => [PREFIX, ...parts].join('::');

// --- Champs "salon", gérés par menu déroulant de salon ---
const CHANNEL_FIELDS = {
  welcome: { key: 'welcomeChannelId', label: 'Bienvenue', emoji: '🎉', types: [ChannelType.GuildText] },
  depart: { key: 'leaveChannelId', label: 'Départ', emoji: '👋', types: [ChannelType.GuildText] },
  logs: { key: 'modLogChannelId', label: 'Logs modération', emoji: '📜', types: [ChannelType.GuildText] },
  suggestions: { key: 'suggestionsChannelId', label: 'Suggestions', emoji: '💡', types: [ChannelType.GuildText] },
  bugs: { key: 'bugsChannelId', label: 'Bugs', emoji: '🐛', types: [ChannelType.GuildText] },
  honeypot: { key: 'honeypotChannelId', label: 'Honeypot (piège anti-bot)', emoji: '🍯', types: [ChannelType.GuildText] },
  ticketcat: { key: 'ticketCategoryId', label: 'Catégorie tickets', emoji: '📁', types: [ChannelType.GuildCategory] },
};

const fmtChannel = (id) => (id ? `<#${id}>` : '❌ non configuré');

function clampInt(raw, min, max, fallback) {
  const n = parseInt(String(raw ?? '').trim(), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function normalizeDomain(d) {
  return String(d || '').toLowerCase().trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
}

function parseDomainList(text) {
  const seen = new Set();
  for (const part of String(text || '').split(/[,\n]+/)) {
    const d = normalizeDomain(part);
    if (d) seen.add(d);
  }
  return [...seen];
}

function msToShort(ms) {
  const DAY = 86400000, HOUR = 3600000, MIN = 60000, SEC = 1000;
  if (ms % DAY === 0) return `${ms / DAY}d`;
  if (ms % HOUR === 0) return `${ms / HOUR}h`;
  if (ms % MIN === 0) return `${ms / MIN}m`;
  return `${Math.round(ms / SEC)}s`;
}

function backRow(target) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(cid('nav', target)).setLabel('Retour').setEmoji('◀️').setStyle(ButtonStyle.Secondary),
  );
}

// ---------- ÉCRANS ----------

function screenMain() {
  const embed = new EmbedBuilder()
    .setColor(config.colors.info)
    .setTitle('⚙️ Configuration du bot')
    .setDescription('Choisis une catégorie ci-dessous. Tout se règle avec des boutons et des menus : rien à écrire, sauf quelques champs libres (listes de liens, mots interdits...).');

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(cid('nav', 'salons')).setLabel('Salons').setEmoji('📋').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(cid('nav', 'tickets')).setLabel('Tickets').setEmoji('🎫').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(cid('nav', 'liens')).setLabel('Liens').setEmoji('🔗').setStyle(ButtonStyle.Primary),
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(cid('nav', 'antiraid')).setLabel('Anti-raid').setEmoji('🛡️').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(cid('nav', 'boutique')).setLabel('Boutique').setEmoji('🛒').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(cid('nav', 'automod')).setLabel('Automod').setEmoji('🤖').setStyle(ButtonStyle.Primary),
  );

  return { embeds: [embed], components: [row1, row2] };
}

function screenSalons(settings) {
  const entries = Object.entries(CHANNEL_FIELDS).filter(([k]) => k !== 'ticketcat');
  const embed = new EmbedBuilder()
    .setColor(config.colors.info)
    .setTitle('📋 Salons')
    .addFields(entries.map(([, f]) => ({ name: `${f.emoji} ${f.label}`, value: fmtChannel(settings[f.key]), inline: true })));

  const row1 = new ActionRowBuilder().addComponents(
    entries.slice(0, 3).map(([k, f]) => new ButtonBuilder().setCustomId(cid('pick', k)).setLabel(f.label).setEmoji(f.emoji).setStyle(ButtonStyle.Secondary)),
  );
  const row2 = new ActionRowBuilder().addComponents(
    entries.slice(3, 6).map(([k, f]) => new ButtonBuilder().setCustomId(cid('pick', k)).setLabel(f.label).setEmoji(f.emoji).setStyle(ButtonStyle.Secondary)),
  );

  return { embeds: [embed], components: [row1, row2, backRow('main')] };
}

function screenTickets(settings) {
  const embed = new EmbedBuilder()
    .setColor(config.colors.info)
    .setTitle('🎫 Tickets')
    .addFields(
      { name: '📁 Catégorie', value: fmtChannel(settings.ticketCategoryId), inline: true },
      { name: '🧑‍💼 Rôle staff', value: settings.ticketStaffRoleId ? `<@&${settings.ticketStaffRoleId}>` : '❌ non configuré', inline: true },
    );

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(cid('pick', 'ticketcat')).setLabel('Catégorie').setEmoji('📁').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(cid('pick', 'ticketstaff')).setLabel('Rôle staff').setEmoji('🧑‍💼').setStyle(ButtonStyle.Secondary),
  );

  return { embeds: [embed], components: [row, backRow('main')] };
}

function screenLiens(settings) {
  const embed = new EmbedBuilder()
    .setColor(config.colors.info)
    .setTitle('🔗 Liens')
    .addFields(
      {
        name: 'Liste blanche',
        value: settings.allowedLinks.length
          ? `Seuls ces domaines sont autorisés : ${settings.allowedLinks.join(', ')}`
          : 'Désactivée (tous les liens sont autorisés, sauf liste noire ci-dessous)',
      },
      { name: 'Liste noire', value: settings.blockedLinks.length ? settings.blockedLinks.join(', ') : 'Vide' },
    );

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(cid('modal', 'liens')).setLabel('Modifier les listes').setEmoji('✏️').setStyle(ButtonStyle.Secondary),
  );

  return { embeds: [embed], components: [row, backRow('main')] };
}

function screenAntiraid(settings) {
  const embed = new EmbedBuilder()
    .setColor(config.colors.info)
    .setTitle('🛡️ Anti-raid')
    .setDescription(
      settings.minAccountAgeMs
        ? `Les comptes Discord créés il y a moins de **${Math.round(settings.minAccountAgeMs / 86400000)} jour(s)** sont expulsés automatiquement à l'arrivée.`
        : '❌ Vérification de l\'âge du compte désactivée.',
    );

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(cid('modal', 'antiraid')).setLabel('Modifier').setEmoji('✏️').setStyle(ButtonStyle.Secondary),
  );

  return { embeds: [embed], components: [row, backRow('main')] };
}

function screenBoutique(settings, guild) {
  const embed = new EmbedBuilder()
    .setColor(config.colors.info)
    .setTitle('🛒 Boutique')
    .setDescription(
      settings.shopRoles.length
        ? settings.shopRoles.map((r) => `<@&${r.roleId}> — ${r.price} 🪙`).join('\n')
        : 'Aucun rôle en vente pour le moment.',
    );

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(cid('pick', 'shopadd')).setLabel('Ajouter un rôle').setEmoji('➕').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(cid('pick', 'shopremove')).setLabel('Retirer un rôle').setEmoji('➖').setStyle(ButtonStyle.Danger),
  );

  return { embeds: [embed], components: [row, backRow('main')] };
}

function screenAutomod(settings) {
  const cfg = readAutomod(settings);
  const sanctionsText = cfg.sanctions.enabled
    ? `mute après ${cfg.sanctions.muteAfter} infraction(s) (${msToShort(cfg.sanctions.muteMs)})${cfg.sanctions.kickAfter > 0 ? `, expulsion après ${cfg.sanctions.kickAfter}` : ''}`
    : 'désactivées (message simplement supprimé)';

  const embed = new EmbedBuilder()
    .setColor(config.colors.info)
    .setTitle('🤖 Automod')
    .addFields(
      { name: 'Mots interdits', value: cfg.words.length ? `${cfg.words.length} mot(s)` : '❌ aucun', inline: true },
      { name: 'Majuscules', value: cfg.caps.enabled ? `✅ dès ${cfg.caps.percent}% (min. ${cfg.caps.minLetters} lettres)` : '❌ désactivé', inline: true },
      { name: 'Invitations Discord', value: cfg.invites ? '✅ supprimées' : '❌ autorisées', inline: true },
      { name: 'Sanctions', value: sanctionsText },
    )
    .setFooter({ text: 'Les modérateurs ("Gérer les messages") ne sont jamais concernés par l\'automod.' });

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(cid('modal', 'mots')).setLabel('Mots interdits').setEmoji('🚫').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(cid('toggle', 'caps')).setLabel(`Majuscules : ${cfg.caps.enabled ? 'Activé' : 'Désactivé'}`).setStyle(cfg.caps.enabled ? ButtonStyle.Success : ButtonStyle.Danger),
    new ButtonBuilder().setCustomId(cid('toggle', 'invites')).setLabel(`Invitations : ${cfg.invites ? 'Activé' : 'Désactivé'}`).setStyle(cfg.invites ? ButtonStyle.Success : ButtonStyle.Danger),
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(cid('toggle', 'sanctions')).setLabel(`Sanctions : ${cfg.sanctions.enabled ? 'Activé' : 'Désactivé'}`).setStyle(cfg.sanctions.enabled ? ButtonStyle.Success : ButtonStyle.Danger),
    new ButtonBuilder().setCustomId(cid('modal', 'capscfg')).setLabel('Réglages majuscules').setEmoji('⚙️').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(cid('modal', 'sanctionscfg')).setLabel('Réglages sanctions').setEmoji('⚙️').setStyle(ButtonStyle.Secondary),
  );

  return { embeds: [embed], components: [row1, row2, backRow('main')] };
}

function getScreen(name, settings, guild) {
  switch (name) {
    case 'salons': return screenSalons(settings);
    case 'tickets': return screenTickets(settings);
    case 'liens': return screenLiens(settings);
    case 'antiraid': return screenAntiraid(settings);
    case 'boutique': return screenBoutique(settings, guild);
    case 'automod': return screenAutomod(settings);
    default: return screenMain();
  }
}

// ---------- COMMANDE ----------

module.exports = {
  data: new SlashCommandBuilder()
    .setName('configall')
    .setDescription('Ouvre le tableau de bord de configuration du bot (salons, tickets, liens, automod, boutique...)')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    if (!interaction.inGuild()) {
      return interaction.reply({ content: '❌ Cette commande doit être utilisée dans un serveur.', ephemeral: true });
    }
    return interaction.reply({ ...screenMain(), ephemeral: true });
  },

  // --- Boutons ---
  async handleButton(interaction) {
    if (!interaction.customId.startsWith(`${PREFIX}::`)) return;
    const guildId = interaction.guild.id;
    const parts = interaction.customId.split('::');
    const action = parts[1];
    const target = parts[2];

    if (action === 'nav') {
      return interaction.update(getScreen(target, getSettings(guildId), interaction.guild));
    }

    if (action === 'toggle') {
      const cfg = readAutomod(getSettings(guildId));
      if (target === 'caps') cfg.caps.enabled = !cfg.caps.enabled;
      if (target === 'invites') cfg.invites = !cfg.invites;
      if (target === 'sanctions') cfg.sanctions.enabled = !cfg.sanctions.enabled;
      updateSettings(guildId, { automod: cfg });
      return interaction.update(screenAutomod(getSettings(guildId)));
    }

    if (action === 'pick') {
      if (target === 'ticketstaff') {
        const row = new ActionRowBuilder().addComponents(
          new RoleSelectMenuBuilder().setCustomId(cid('rolesel', 'ticketstaff')).setPlaceholder('Choisis le rôle staff'),
        );
        const embed = new EmbedBuilder().setColor(config.colors.info).setTitle('🧑‍💼 Rôle staff tickets');
        return interaction.update({ embeds: [embed], components: [row, backRow('tickets')] });
      }

      if (target === 'shopadd') {
        const row = new ActionRowBuilder().addComponents(
          new RoleSelectMenuBuilder().setCustomId(cid('rolesel', 'shopadd')).setPlaceholder('Choisis le rôle à vendre'),
        );
        const embed = new EmbedBuilder().setColor(config.colors.info).setTitle('➕ Ajouter un rôle à la boutique').setDescription('Choisis le rôle ; le prix sera demandé ensuite.');
        return interaction.update({ embeds: [embed], components: [row, backRow('boutique')] });
      }

      if (target === 'shopremove') {
        const settings = getSettings(guildId);
        if (!settings.shopRoles.length) {
          const embed = new EmbedBuilder().setColor(config.colors.warning).setTitle('🛒 Boutique').setDescription('La boutique est vide, rien à retirer.');
          return interaction.update({ embeds: [embed], components: [backRow('boutique')] });
        }
        const menu = new StringSelectMenuBuilder()
          .setCustomId(cid('strsel', 'shopremove'))
          .setPlaceholder('Choisis le rôle à retirer')
          .addOptions(
            settings.shopRoles.slice(0, 25).map((r) => ({
              label: (interaction.guild.roles.cache.get(r.roleId)?.name || 'Rôle supprimé').slice(0, 100),
              description: `${r.price} 🪙`,
              value: r.roleId,
            })),
          );
        const embed = new EmbedBuilder().setColor(config.colors.info).setTitle('➖ Retirer un rôle de la boutique');
        return interaction.update({ embeds: [embed], components: [new ActionRowBuilder().addComponents(menu), backRow('boutique')] });
      }

      // Champ "salon"
      const field = CHANNEL_FIELDS[target];
      if (!field) return;
      const menu = new ChannelSelectMenuBuilder().setCustomId(cid('chansel', target)).setPlaceholder(`Choisis le salon : ${field.label}`).addChannelTypes(...field.types);
      const embed = new EmbedBuilder().setColor(config.colors.info).setTitle(`${field.emoji} ${field.label}`);
      const backTarget = target === 'ticketcat' ? 'tickets' : 'salons';
      return interaction.update({ embeds: [embed], components: [new ActionRowBuilder().addComponents(menu), backRow(backTarget)] });
    }

    if (action === 'modal') {
      const settings = getSettings(guildId);
      const cfg = readAutomod(settings);

      if (target === 'liens') {
        const modal = new ModalBuilder().setCustomId(cid('modal', 'liens')).setTitle('Liens autorisés / bloqués');
        const allowed = new TextInputBuilder().setCustomId('allowed').setLabel('Liste blanche (vide = tous les liens passent)').setStyle(TextInputStyle.Paragraph).setRequired(false).setValue(settings.allowedLinks.join(', ').slice(0, 4000));
        const blocked = new TextInputBuilder().setCustomId('blocked').setLabel('Liste noire (toujours supprimés)').setStyle(TextInputStyle.Paragraph).setRequired(false).setValue(settings.blockedLinks.join(', ').slice(0, 4000));
        modal.addComponents(new ActionRowBuilder().addComponents(allowed), new ActionRowBuilder().addComponents(blocked));
        return interaction.showModal(modal);
      }

      if (target === 'antiraid') {
        const modal = new ModalBuilder().setCustomId(cid('modal', 'antiraid')).setTitle('Anti-raid : âge minimum du compte');
        const jours = new TextInputBuilder().setCustomId('jours').setLabel('Âge minimum en jours (0 = désactivé)').setStyle(TextInputStyle.Short).setRequired(true).setValue(String(Math.round(settings.minAccountAgeMs / 86400000)));
        modal.addComponents(new ActionRowBuilder().addComponents(jours));
        return interaction.showModal(modal);
      }

      if (target === 'mots') {
        const modal = new ModalBuilder().setCustomId(cid('modal', 'mots')).setTitle('Automod : mots interdits');
        const mots = new TextInputBuilder().setCustomId('mots').setLabel('Mots interdits (séparés par virgule)').setStyle(TextInputStyle.Paragraph).setRequired(false).setValue(cfg.words.join(', ').slice(0, 4000));
        modal.addComponents(new ActionRowBuilder().addComponents(mots));
        return interaction.showModal(modal);
      }

      if (target === 'capscfg') {
        const modal = new ModalBuilder().setCustomId(cid('modal', 'capscfg')).setTitle('Automod : réglages majuscules');
        const pourcentage = new TextInputBuilder().setCustomId('pourcentage').setLabel('Pourcentage de majuscules (50-100)').setStyle(TextInputStyle.Short).setRequired(true).setValue(String(cfg.caps.percent));
        const lettres = new TextInputBuilder().setCustomId('lettres').setLabel('Lettres minimum du message (5-100)').setStyle(TextInputStyle.Short).setRequired(true).setValue(String(cfg.caps.minLetters));
        modal.addComponents(new ActionRowBuilder().addComponents(pourcentage), new ActionRowBuilder().addComponents(lettres));
        return interaction.showModal(modal);
      }

      if (target === 'sanctionscfg') {
        const modal = new ModalBuilder().setCustomId(cid('modal', 'sanctionscfg')).setTitle('Automod : réglages sanctions');
        const muteApres = new TextInputBuilder().setCustomId('muteapres').setLabel('Mute après combien d\'infractions (1-20)').setStyle(TextInputStyle.Short).setRequired(true).setValue(String(cfg.sanctions.muteAfter));
        const dureeMute = new TextInputBuilder().setCustomId('dureemute').setLabel('Durée du mute (ex: 10m, 1h, 1d)').setStyle(TextInputStyle.Short).setRequired(true).setValue(msToShort(cfg.sanctions.muteMs));
        const expulserApres = new TextInputBuilder().setCustomId('expulserapres').setLabel('Expulsion après combien (0 = jamais)').setStyle(TextInputStyle.Short).setRequired(true).setValue(String(cfg.sanctions.kickAfter));
        modal.addComponents(
          new ActionRowBuilder().addComponents(muteApres),
          new ActionRowBuilder().addComponents(dureeMute),
          new ActionRowBuilder().addComponents(expulserApres),
        );
        return interaction.showModal(modal);
      }
    }
  },

  // --- Formulaires (modals) ---
  async handleModal(interaction) {
    if (!interaction.customId.startsWith(`${PREFIX}::modal::`)) return;
    const guildId = interaction.guild.id;
    const parts = interaction.customId.split('::');
    const target = parts[2];
    const extra = parts[3];
    const settings = getSettings(guildId);

    if (target === 'liens') {
      const allowed = parseDomainList(interaction.fields.getTextInputValue('allowed'));
      const blocked = parseDomainList(interaction.fields.getTextInputValue('blocked'));
      updateSettings(guildId, { allowedLinks: allowed, blockedLinks: blocked });
      return interaction.update(screenLiens(getSettings(guildId)));
    }

    if (target === 'antiraid') {
      const days = clampInt(interaction.fields.getTextInputValue('jours'), 0, 365, 0);
      updateSettings(guildId, { minAccountAgeMs: days * 86400000 });
      return interaction.update(screenAntiraid(getSettings(guildId)));
    }

    if (target === 'mots') {
      const cfg = readAutomod(settings);
      const raw = interaction.fields.getTextInputValue('mots');
      const words = [...new Set(raw.split(/[,\n]+/).map((w) => w.trim()).filter(Boolean))].slice(0, MAX_WORDS);
      updateSettings(guildId, { automod: { ...cfg, words } });
      return interaction.update(screenAutomod(getSettings(guildId)));
    }

    if (target === 'capscfg') {
      const cfg = readAutomod(settings);
      const percent = clampInt(interaction.fields.getTextInputValue('pourcentage'), 50, 100, cfg.caps.percent);
      const minLetters = clampInt(interaction.fields.getTextInputValue('lettres'), 5, 100, cfg.caps.minLetters);
      updateSettings(guildId, { automod: { ...cfg, caps: { ...cfg.caps, percent, minLetters } } });
      return interaction.update(screenAutomod(getSettings(guildId)));
    }

    if (target === 'sanctionscfg') {
      const cfg = readAutomod(settings);
      const muteAfter = clampInt(interaction.fields.getTextInputValue('muteapres'), 1, 20, cfg.sanctions.muteAfter);
      let kickAfter = clampInt(interaction.fields.getTextInputValue('expulserapres'), 0, 50, cfg.sanctions.kickAfter);
      if (kickAfter > 0 && kickAfter <= muteAfter) kickAfter = 0;
      const durationRaw = interaction.fields.getTextInputValue('dureemute');
      const parsedMs = parseDuration(durationRaw);
      const muteMs = parsedMs && parsedMs <= MAX_TIMEOUT_MS ? parsedMs : cfg.sanctions.muteMs;
      updateSettings(guildId, { automod: { ...cfg, sanctions: { ...cfg.sanctions, muteAfter, kickAfter, muteMs } } });
      return interaction.update(screenAutomod(getSettings(guildId)));
    }

    if (target === 'shopadd') {
      const roleId = extra;
      const price = clampInt(interaction.fields.getTextInputValue('prix'), 1, 1000000, 1);
      const shopRoles = settings.shopRoles.filter((r) => r.roleId !== roleId);
      shopRoles.push({ roleId, price });
      updateSettings(guildId, { shopRoles });
      return interaction.update(screenBoutique(getSettings(guildId), interaction.guild));
    }
  },

  // --- Menus déroulants de salon ---
  async handleChannelSelect(interaction) {
    if (!interaction.customId.startsWith(`${PREFIX}::chansel::`)) return;
    const guildId = interaction.guild.id;
    const fieldKey = interaction.customId.split('::')[2];
    const field = CHANNEL_FIELDS[fieldKey];
    if (!field) return;
    updateSettings(guildId, { [field.key]: interaction.values[0] });
    const settings = getSettings(guildId);
    const backTarget = fieldKey === 'ticketcat' ? 'tickets' : 'salons';
    return interaction.update(backTarget === 'tickets' ? screenTickets(settings) : screenSalons(settings));
  },

  // --- Menus déroulants de rôle ---
  async handleRoleSelect(interaction) {
    if (!interaction.customId.startsWith(`${PREFIX}::rolesel::`)) return;
    const guildId = interaction.guild.id;
    const target = interaction.customId.split('::')[2];
    const roleId = interaction.values[0];

    if (target === 'ticketstaff') {
      updateSettings(guildId, { ticketStaffRoleId: roleId });
      return interaction.update(screenTickets(getSettings(guildId)));
    }

    if (target === 'shopadd') {
      const modal = new ModalBuilder().setCustomId(cid('modal', 'shopadd', roleId)).setTitle('Prix du rôle');
      const prix = new TextInputBuilder().setCustomId('prix').setLabel('Prix en pièces').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(10);
      modal.addComponents(new ActionRowBuilder().addComponents(prix));
      return interaction.showModal(modal);
    }
  },

  // --- Menus déroulants "texte" (string select) ---
  async handleStringSelect(interaction) {
    if (!interaction.customId.startsWith(`${PREFIX}::strsel::`)) return;
    const guildId = interaction.guild.id;
    const target = interaction.customId.split('::')[2];

    if (target === 'shopremove') {
      const roleId = interaction.values[0];
      const settings = getSettings(guildId);
      updateSettings(guildId, { shopRoles: settings.shopRoles.filter((r) => r.roleId !== roleId) });
      return interaction.update(screenBoutique(getSettings(guildId), interaction.guild));
    }
  },
};
