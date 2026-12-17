// commands/automod.js
// Réglages de la modération automatique (voir utils/automod.js) : mots interdits, majuscules,
// invitations Discord, et sanctions progressives (avertissement => mute => expulsion).

const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const config = require('../config');
const { getSettings, updateSettings } = require('../utils/settingsStore');
const { readAutomod } = require('../utils/automod');
const { parseDuration, formatDuration } = require('../utils/duration');

const MAX_WORDS = 200;
const MAX_TIMEOUT_MS = 28 * 24 * 60 * 60 * 1000; // limite de Discord : 28 jours

function save(guildId, automod) {
  updateSettings(guildId, { automod });
  return automod;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('automod')
    .setDescription('Modération automatique : mots interdits, majuscules, invitations, sanctions')
    .addSubcommand((sub) => sub.setName('statut').setDescription('Affiche les réglages actuels de l\'automod'))
    .addSubcommand((sub) =>
      sub
        .setName('mot-ajouter')
        .setDescription('Ajoute un mot interdit (un * à la fin = tous les mots qui commencent ainsi)')
        .addStringOption((opt) => opt.setName('mot').setDescription('Le mot ou l\'expression à interdire').setRequired(true).setMaxLength(40)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('mot-retirer')
        .setDescription('Retire un mot de la liste des mots interdits')
        .addStringOption((opt) => opt.setName('mot').setDescription('Le mot à retirer').setRequired(true).setMaxLength(40)),
    )
    .addSubcommand((sub) => sub.setName('mots').setDescription('Affiche la liste des mots interdits (visible par toi seul)'))
    .addSubcommand((sub) =>
      sub
        .setName('majuscules')
        .setDescription('Supprime les messages écrits presque entièrement en MAJUSCULES')
        .addBooleanOption((opt) => opt.setName('actif').setDescription('Activer ou désactiver').setRequired(true))
        .addIntegerOption((opt) => opt.setName('pourcentage').setDescription('Part de majuscules à partir de laquelle on supprime (50-100, défaut 70)').setMinValue(50).setMaxValue(100))
        .addIntegerOption((opt) => opt.setName('lettres_min').setDescription('Nombre de lettres minimum du message (5-100, défaut 12)').setMinValue(5).setMaxValue(100)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('invitations')
        .setDescription('Supprime les invitations vers d\'autres serveurs Discord')
        .addBooleanOption((opt) => opt.setName('actif').setDescription('Activer ou désactiver').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('sanctions')
        .setDescription('Chaque infraction compte comme un avertissement, avec mute puis expulsion')
        .addBooleanOption((opt) => opt.setName('actif').setDescription('Activer ou désactiver les sanctions').setRequired(true))
        .addIntegerOption((opt) => opt.setName('mute_apres').setDescription('Mute à partir de combien d\'infractions (1-20, défaut 3)').setMinValue(1).setMaxValue(20))
        .addStringOption((opt) => opt.setName('duree_mute').setDescription('Durée du mute (ex: 10m, 1h, 1d, défaut 10m)'))
        .addIntegerOption((opt) => opt.setName('expulser_apres').setDescription('Expulsion à partir de combien d\'infractions (0 = jamais, défaut 0)').setMinValue(0).setMaxValue(50)),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  async execute(interaction) {
    const guildId = interaction.guild.id;
    const sub = interaction.options.getSubcommand();
    const cfg = readAutomod(getSettings(guildId));

    if (sub === 'statut') {
      const sanctions = cfg.sanctions.enabled
        ? `✅ mute après **${cfg.sanctions.muteAfter}** infraction(s) pendant **${formatDuration(cfg.sanctions.muteMs)}**${cfg.sanctions.kickAfter > 0 ? `, expulsion après **${cfg.sanctions.kickAfter}**` : ', pas d\'expulsion'}`
        : '❌ désactivées (le message est simplement supprimé)';
      const embed = new EmbedBuilder()
        .setColor(config.colors.info)
        .setTitle('🤖 Automod')
        .addFields(
          { name: 'Mots interdits', value: cfg.words.length ? `${cfg.words.length} mot(s) — voir \`/automod mots\`` : '❌ aucun', inline: true },
          { name: 'Majuscules', value: cfg.caps.enabled ? `✅ à partir de ${cfg.caps.percent}% (min. ${cfg.caps.minLetters} lettres)` : '❌ désactivé', inline: true },
          { name: 'Invitations Discord', value: cfg.invites ? '✅ supprimées' : '❌ autorisées', inline: true },
          { name: 'Sanctions', value: sanctions },
        )
        .setFooter({ text: 'Les modérateurs (permission « Gérer les messages ») ne sont jamais concernés.' });
      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    if (sub === 'mots') {
      return interaction.reply({
        content: cfg.words.length ? `🚫 **Mots interdits (${cfg.words.length})**\n||${cfg.words.join(', ')}||` : 'Aucun mot interdit pour le moment. Ajoute-en avec `/automod mot-ajouter`.',
        ephemeral: true,
      });
    }

    if (sub === 'mot-ajouter') {
      const word = interaction.options.getString('mot').trim();
      if (!word) return interaction.reply({ content: '❌ Le mot est vide.', ephemeral: true });
      if (cfg.words.some((w) => w.toLowerCase() === word.toLowerCase())) {
        return interaction.reply({ content: 'ℹ️ Ce mot est déjà dans la liste.', ephemeral: true });
      }
      if (cfg.words.length >= MAX_WORDS) {
        return interaction.reply({ content: `❌ La liste est pleine (${MAX_WORDS} mots maximum).`, ephemeral: true });
      }
      save(guildId, { ...cfg, words: [...cfg.words, word] });
      return interaction.reply({
        content: `✅ Mot ajouté (${cfg.words.length + 1} au total). Astuce : tape cette commande dans un salon réservé au staff, car les options d'une commande sont visibles dans le salon.`,
        ephemeral: true,
      });
    }

    if (sub === 'mot-retirer') {
      const word = interaction.options.getString('mot').trim().toLowerCase();
      const remaining = cfg.words.filter((w) => w.toLowerCase() !== word);
      if (remaining.length === cfg.words.length) {
        return interaction.reply({ content: '❌ Ce mot n\'est pas dans la liste.', ephemeral: true });
      }
      save(guildId, { ...cfg, words: remaining });
      return interaction.reply({ content: `✅ Mot retiré (${remaining.length} restant(s)).`, ephemeral: true });
    }

    if (sub === 'majuscules') {
      const enabled = interaction.options.getBoolean('actif');
      const caps = {
        enabled,
        percent: interaction.options.getInteger('pourcentage') ?? cfg.caps.percent,
        minLetters: interaction.options.getInteger('lettres_min') ?? cfg.caps.minLetters,
      };
      save(guildId, { ...cfg, caps });
      return interaction.reply({
        content: enabled
          ? `✅ Les messages d'au moins ${caps.minLetters} lettres écrits à plus de ${caps.percent}% en majuscules seront supprimés.`
          : '✅ Filtre des majuscules désactivé.',
        ephemeral: true,
      });
    }

    if (sub === 'invitations') {
      const enabled = interaction.options.getBoolean('actif');
      save(guildId, { ...cfg, invites: enabled });
      return interaction.reply({
        content: enabled ? '✅ Les invitations Discord seront supprimées.' : '✅ Les invitations Discord sont de nouveau autorisées.',
        ephemeral: true,
      });
    }

    if (sub === 'sanctions') {
      const enabled = interaction.options.getBoolean('actif');
      let muteMs = cfg.sanctions.muteMs;
      const durationInput = interaction.options.getString('duree_mute');
      if (durationInput) {
        muteMs = parseDuration(durationInput);
        if (!muteMs || muteMs > MAX_TIMEOUT_MS) {
          return interaction.reply({ content: '❌ Durée invalide. Exemples : `10m`, `1h`, `1d` (28 jours maximum).', ephemeral: true });
        }
      }
      const muteAfter = interaction.options.getInteger('mute_apres') ?? cfg.sanctions.muteAfter;
      const kickAfter = interaction.options.getInteger('expulser_apres') ?? cfg.sanctions.kickAfter;
      if (kickAfter > 0 && kickAfter <= muteAfter) {
        return interaction.reply({ content: '❌ L\'expulsion doit venir après le mute : mets un nombre plus grand que celui du mute.', ephemeral: true });
      }
      save(guildId, { ...cfg, sanctions: { enabled, muteAfter, muteMs, kickAfter } });
      return interaction.reply({
        content: enabled
          ? `✅ Sanctions activées : mute de ${formatDuration(muteMs)} après ${muteAfter} infraction(s)${kickAfter > 0 ? `, expulsion après ${kickAfter}` : ''}. Les infractions comptent dans \`/warnings\`.`
          : '✅ Sanctions désactivées : le message fautif est simplement supprimé.',
        ephemeral: true,
      });
    }
  },
};
