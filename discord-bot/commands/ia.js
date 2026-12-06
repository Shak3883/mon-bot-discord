// commands/ia.js
// Tout ce qui touche à l'IA conversationnelle du bot.
//  - /ia parler       : discuter avec l'IA (tout le monde)
//  - /ia reset        : effacer la mémoire de la conversation dans ce salon (tout le monde)
//  - /ia salon        : (admin) salon où l'IA répond à TOUS les messages, sans commande
//  - /ia personnalite : (admin) change le caractère de l'IA (démon, pirate, sage...)
//  - /ia mention      : (admin) l'IA répond quand on mentionne le bot (@bot ...)

const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const ai = require('../utils/ai');
const { getSettings, updateSettings } = require('../utils/settingsStore');

const ADMIN_ONLY = '❌ Cette sous-commande est réservée aux membres qui ont la permission **Gérer le serveur**.';

module.exports = {
  data: new SlashCommandBuilder()
    .setName('ia')
    .setDescription('Discute avec l\'IA du bot')
    .addSubcommand((sub) =>
      sub
        .setName('parler')
        .setDescription('Pose une question ou discute avec l\'IA')
        .addStringOption((opt) =>
          opt.setName('message').setDescription('Ton message').setRequired(true).setMaxLength(1500),
        ),
    )
    .addSubcommand((sub) =>
      sub.setName('reset').setDescription('Efface la mémoire de la conversation avec l\'IA dans ce salon'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('salon')
        .setDescription('(Admin) Salon où l\'IA répond à tous les messages')
        .addChannelOption((opt) =>
          opt
            .setName('salon')
            .setDescription('Le salon IA (laisse vide pour désactiver)')
            .addChannelTypes(ChannelType.GuildText)
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('personnalite')
        .setDescription('(Admin) Change le caractère de l\'IA')
        .addStringOption((opt) =>
          opt
            .setName('style')
            .setDescription('Un style prédéfini')
            .setRequired(false)
            .addChoices(...Object.entries(ai.PRESETS).map(([value, preset]) => ({ name: preset.label, value }))),
        )
        .addStringOption((opt) =>
          opt
            .setName('texte')
            .setDescription('Ou décris toi-même sa personnalité (ex: "un robot grognon qui adore les chats")')
            .setRequired(false)
            .setMaxLength(500),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('mention')
        .setDescription('(Admin) L\'IA répond quand on mentionne le bot')
        .addBooleanOption((opt) => opt.setName('actif').setDescription('Activer ou désactiver').setRequired(true)),
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;

    // ───── Sous-commandes réservées aux admins ─────
    if (['salon', 'personnalite', 'mention'].includes(sub)) {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
        return interaction.reply({ content: ADMIN_ONLY, ephemeral: true });
      }
    }

    if (sub === 'salon') {
      const channel = interaction.options.getChannel('salon');
      updateSettings(guildId, { aiChannelId: channel ? channel.id : null });
      return interaction.reply({
        content: channel
          ? `✅ L'IA répondra maintenant à **tous les messages** dans ${channel}. (Commence un message par \`//\` pour qu'elle l'ignore.)`
          : '✅ Le salon IA est désactivé. On peut toujours parler à l\'IA avec `/ia parler` ou en mentionnant le bot.',
        ephemeral: true,
      });
    }

    if (sub === 'personnalite') {
      const style = interaction.options.getString('style');
      const texte = interaction.options.getString('texte');

      if (!style && !texte) {
        const current = getSettings(guildId).aiPersona;
        return interaction.reply({
          content: current
            ? `🎭 Personnalité actuelle :\n> ${current}\n\nChoisis un \`style\` ou écris un \`texte\` pour la changer (style **Normal** pour revenir à la normale).`
            : '🎭 Personnalité actuelle : **Normal**. Choisis un `style` (ex: Démon 😈) ou écris un `texte`.',
          ephemeral: true,
        });
      }

      const persona = texte || ai.PRESETS[style].text; // null si "Normal"
      updateSettings(guildId, { aiPersona: persona });
      ai.clearHistory(guildId, interaction.channelId);

      return interaction.reply({
        content: persona ? `🎭 Personnalité mise à jour :\n> ${persona}` : '🎭 L\'IA est revenue à sa personnalité **normale**.',
        ephemeral: true,
      });
    }

    if (sub === 'mention') {
      const actif = interaction.options.getBoolean('actif');
      updateSettings(guildId, { aiMention: actif });
      return interaction.reply({
        content: actif
          ? '✅ L\'IA répondra quand on mentionne le bot (`@bot ta question`).'
          : '✅ L\'IA ne répondra plus aux mentions du bot.',
        ephemeral: true,
      });
    }

    // ───── Sous-commandes pour tout le monde ─────
    if (sub === 'reset') {
      ai.clearHistory(guildId, interaction.channelId);
      return interaction.reply({ content: '🧹 Mémoire de la conversation effacée dans ce salon.', ephemeral: true });
    }

    // /ia parler
    if (!ai.isConfigured()) {
      return interaction.reply({
        content: '⚠️ L\'IA n\'est pas encore configurée : il manque une clé API sur Render (par exemple `GROQ_API_KEY`).',
        ephemeral: true,
      });
    }

    if (ai.cooldownLeft(guildId, interaction.user.id) > 0) {
      return interaction.reply({ content: '⏳ Doucement ! Attends quelques secondes entre deux messages.', ephemeral: true });
    }

    if (!ai.consumeDaily(guildId).ok) {
      return interaction.reply({
        content: '🛑 La limite de messages IA pour aujourd\'hui est atteinte sur ce serveur. Reviens demain !',
        ephemeral: true,
      });
    }

    ai.markUsed(guildId, interaction.user.id);
    await interaction.deferReply();

    try {
      const question = interaction.options.getString('message');
      const reply = await ai.askAi({
        guild: interaction.guild,
        channelId: interaction.channelId,
        authorName: interaction.member?.displayName || interaction.user.username,
        text: question,
        persona: getSettings(guildId).aiPersona,
        botName: interaction.client.user.username,
      });

      const [first, ...others] = ai.splitMessage(reply);
      await interaction.editReply({ content: first, allowedMentions: { parse: [] } });
      for (const chunk of others) {
        await interaction.followUp({ content: chunk, allowedMentions: { parse: [] } });
      }
    } catch (err) {
      if (err instanceof ai.AiError) {
        return interaction.editReply(err.userMessage);
      }
      throw err; // interactionCreate.js affichera un message d'erreur générique
    }
  },
};
