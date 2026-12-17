// commands/recherche-web.js
// Recherche Internet réelle via Browser Search intégré aux modèles Groq GPT-OSS.

const { SlashCommandBuilder } = require('discord.js');
const ai = require('../utils/ai');
const aiControl = require('../utils/aiControl');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('recherche-web')
    .setDescription('Effectuer une vraie recherche sur Internet avec des sources')
    .addStringOption((option) =>
      option
        .setName('question')
        .setDescription('Ce que tu veux rechercher sur le Web')
        .setRequired(true)
        .setMinLength(3)
        .setMaxLength(700),
    ),

  async execute(interaction) {
    if (!interaction.inGuild()) {
      return interaction.reply({ content: 'Cette commande doit être utilisée dans un serveur.', ephemeral: true });
    }
    if (!aiControl.isGloballyEnabled()) {
      return interaction.reply({ content: '🛑 L’IA est actuellement désactivée par le propriétaire de C0dBot.', ephemeral: true });
    }
    if (!ai.isWebSearchConfigured()) {
      return interaction.reply({
        content: '⚠️ La recherche Web nécessite `GROQ_API_KEY` et un modèle Groq `openai/gpt-oss-120b` ou `openai/gpt-oss-20b` dans les variables Render.',
        ephemeral: true,
      });
    }

    const guildId = interaction.guildId;
    const userId = interaction.user.id;
    if (!interaction.isAiAction) {
      const cooldown = ai.cooldownLeft(guildId, userId);
      if (cooldown > 0) {
        return interaction.reply({ content: `⏳ Attends encore ${Math.ceil(cooldown / 1000)} seconde(s) avant une autre demande IA.`, ephemeral: true });
      }
      const daily = ai.consumeDaily(guildId);
      if (!daily.ok) {
        return interaction.reply({ content: '🛑 La limite quotidienne de recherches et messages IA de ce serveur est atteinte. Réessaie demain.', ephemeral: true });
      }
      ai.markUsed(guildId, userId);
    }

    const question = interaction.options.getString('question', true).trim();
    await interaction.deferReply();

    try {
      const answer = await ai.searchWeb({
        query: question,
        botName: interaction.client.user.username || 'C0dBot',
        guildName: interaction.guild.name,
      });
      const chunks = ai.splitMessage(`🔎 **Recherche Web : ${question}**\n\n${answer}`, 1850);
      await interaction.editReply({ content: chunks.shift() || 'Je n’ai trouvé aucun résultat exploitable.', allowedMentions: { parse: [] } });
      for (const chunk of chunks) {
        await interaction.followUp({ content: chunk, allowedMentions: { parse: [] } });
      }
    } catch (error) {
      console.error('[recherche-web] Erreur :', error.message);
      const message = error.userMessage || '❌ La recherche Web a échoué. Vérifie les logs Render et réessaie.';
      await interaction.editReply({ content: message, allowedMentions: { parse: [] } }).catch(() => null);
    }
  },
};
