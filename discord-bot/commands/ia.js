// commands/ia.js
// Conversation unifiée : /ia parler, /ia stop ou mention de C0dBot.
// La coupure d'urgence globale est réservée au propriétaire de l'application.

const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const ai = require('../utils/ai');
const aiControl = require('../utils/aiControl');
const aiActions = require('../utils/aiActions');
const { getSettings, updateSettings } = require('../utils/settingsStore');

const ADMIN_ONLY = '❌ Cette option est réservée aux membres qui ont la permission **Gérer le serveur**.';

module.exports = {
  data: new SlashCommandBuilder()
    .setName('ia')
    .setDescription('Gérer la conversation avec C0dBot')
    .addSubcommand((sub) => sub.setName('parler').setDescription('Activer la conversation avec C0dBot dans ce salon'))
    .addSubcommand((sub) => sub.setName('stop').setDescription('Arrêter la conversation avec C0dBot dans ce salon'))
    .addSubcommand((sub) =>
      sub
        .setName('urgence')
        .setDescription('(Propriétaire uniquement) Activer ou désactiver toute l’IA du bot')
        .addBooleanOption((opt) => opt.setName('actif').setDescription('Oui pour activer, non pour couper toute l’IA').setRequired(true)),
    )
    .addSubcommand((sub) => sub.setName('statut').setDescription('(Admin) Voir l’état des modèles d’IA et des quotas'))
    .addSubcommand((sub) => sub.setName('reset').setDescription('Effacer la mémoire de conversation de ce salon'))
    .addSubcommand((sub) =>
      sub
        .setName('personnalite')
        .setDescription('(Admin) Changer la personnalité de C0dBot')
        .addStringOption((opt) =>
          opt.setName('style').setDescription('Style prédéfini').setRequired(false)
            .addChoices(...Object.entries(ai.PRESETS).map(([value, preset]) => ({ name: preset.label, value }))),
        )
        .addStringOption((opt) =>
          opt.setName('texte').setDescription('Décris une personnalité personnalisée').setRequired(false).setMaxLength(500),
        ),
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild?.id;

    if (sub === 'urgence') {
      const isOwner = await aiControl.isApplicationOwner(interaction.client, interaction.user.id);
      if (!isOwner) {
        return interaction.reply({ content: '⛔ Seul le propriétaire de l’application C0dBot peut utiliser cette commande.', ephemeral: true });
      }
      const enabled = interaction.options.getBoolean('actif');
      aiControl.setGlobalEnabled(enabled);
      if (!enabled) aiActions.clearPending();
      return interaction.reply({
        content: enabled
          ? '✅ **IA globale réactivée.** Les membres peuvent de nouveau démarrer une conversation en te mentionnant ou avec `/ia parler`.'
          : '🛑 **IA globale désactivée en urgence.** C0dBot ne répondra plus aux mentions ni aux sessions dans aucun serveur. Les autres commandes Discord du bot restent actives.',
        ephemeral: true,
      });
    }

    if (sub === 'statut') {
      const isOwner = await aiControl.isApplicationOwner(interaction.client, interaction.user.id);
      if (!isOwner && !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
        return interaction.reply({ content: ADMIN_ONLY, ephemeral: true });
      }
      const rows = ai.getStatus();
      if (!rows.length) {
        return interaction.reply({
          content: '⚠️ Aucune clé API d’IA n’est configurée sur Render (par exemple `GROQ_API_KEY` ou `MISTRAL_API_KEY`).',
          ephemeral: true,
        });
      }
      const ago = (timestamp) => {
        const seconds = Math.round((Date.now() - timestamp) / 1000);
        return seconds < 90 ? `il y a ${seconds} s` : `il y a ${Math.round(seconds / 60)} min`;
      };
      const lines = rows.map((row) => {
        let state;
        if (row.blockedForMs > 0) state = `⏳ en pause encore ${Math.ceil(row.blockedForMs / 1000)} s${row.lastError ? ` (${row.lastError.code})` : ''}`;
        else if (row.lastError) state = `⚠️ dernière erreur : ${row.lastError.code} (${ago(row.lastError.at)})`;
        else if (row.lastOkAt) state = `✅ OK (dernier succès ${ago(row.lastOkAt)})`;
        else state = '🟦 prêt (pas encore utilisé)';
        const usage = row.lastUsage ? ` — dernier message : ${row.lastUsage.tokensIn} tokens envoyés` : '';
        return `• \`${row.id}\` : ${state}${usage}`;
      });
      return interaction.reply({
        content: `🤖 **État de l’IA** (dans l’ordre d’essai)\n${lines.join('\n')}\n\nCodes : \`rate\` = quota du fournisseur atteint, \`auth\` = clé refusée, \`model\` = modèle retiré.`,
        ephemeral: true,
      });
    }

    if (sub === 'stop') {
      const stopped = aiControl.stopSession(guildId, interaction.channelId);
      return interaction.reply({
        content: stopped ? '🛑 Conversation arrêtée dans ce salon. Une nouvelle mention ou `/ia parler` la relancera.' : 'ℹ️ Aucune conversation active dans ce salon.',
        ephemeral: true,
      });
    }

    if (!aiControl.isGloballyEnabled()) {
      return interaction.reply({ content: '🛑 L’IA est actuellement désactivée par le propriétaire de C0dBot.', ephemeral: true });
    }

    if (sub === 'parler') {
      if (!ai.isConfigured()) {
        return interaction.reply({ content: '⚠️ L’IA n’est pas configurée : ajoute une clé API sur Render (par exemple `GROQ_API_KEY`).', ephemeral: true });
      }
      aiControl.startSession(guildId, interaction.channelId, interaction.user.id);
      return interaction.reply({
        content: `✅ **C0dBot est à l’écoute dans ${interaction.channel}.** Tu peux maintenant écrire normalement : il répondra à chaque message dans ce salon sans que tu répètes son nom. Utilise \`/ia stop\` pour arrêter la conversation.`,
        ephemeral: true,
      });
    }

    if (sub === 'reset') {
      ai.clearHistory(guildId, interaction.channelId);
      return interaction.reply({ content: '🧹 Mémoire de la conversation effacée dans ce salon.', ephemeral: true });
    }

    if (sub === 'personnalite') {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
        return interaction.reply({ content: ADMIN_ONLY, ephemeral: true });
      }
      const style = interaction.options.getString('style');
      const customText = interaction.options.getString('texte');
      if (!style && !customText) {
        const current = getSettings(guildId).aiPersona;
        return interaction.reply({
          content: current ? `🎭 Personnalité actuelle :\n> ${current}` : '🎭 Personnalité actuelle : **Normale**. Choisis un style ou indique un texte.',
          ephemeral: true,
        });
      }
      const persona = customText || ai.PRESETS[style]?.text || null;
      updateSettings(guildId, { aiPersona: persona });
      ai.clearHistory(guildId, interaction.channelId);
      return interaction.reply({ content: persona ? `🎭 Personnalité mise à jour :\n> ${persona}` : '🎭 C0dBot est revenu à sa personnalité normale.', ephemeral: true });
    }
  },
};
