// utils/aiChat.js
// Décide si un message Discord s'adresse à l'IA (salon IA dédié, ou mention du bot)
// et, si oui, envoie la question à l'IA puis poste la réponse.

const ai = require('./ai');

/**
 * @param {import('discord.js').Message} message
 * @param {ReturnType<typeof import('./settingsStore').getSettings>} settings
 */
async function handleAiMessage(message, settings) {
  const client = message.client;
  const botId = client.user.id;

  const inAiChannel = Boolean(settings.aiChannelId) && message.channel.id === settings.aiChannelId;
  const mentionTag = new RegExp(`<@!?${botId}>`, 'g');
  const mentioned = settings.aiMention && mentionTag.test(message.content);
  mentionTag.lastIndex = 0;

  if (!inAiChannel && !mentioned) return;

  // Dans le salon IA, un message qui commence par // est ignoré (pour discuter entre humains).
  if (inAiChannel && message.content.trim().startsWith('//')) return;

  // Un membre en timeout ne peut pas non plus parler à l'IA.
  const member = message.member;
  if (member?.communicationDisabledUntilTimestamp && member.communicationDisabledUntilTimestamp > Date.now()) return;

  const text = message.content.replace(mentionTag, '').trim();
  if (!text) {
    if (mentioned) await message.reply({ content: '👋 Oui ? Écris-moi quelque chose après la mention !', allowedMentions: { parse: [], repliedUser: false } }).catch(() => null);
    return;
  }

  const send = (content) =>
    message.reply({ content, allowedMentions: { parse: [], repliedUser: false } }).catch(() => null);

  if (!ai.isConfigured()) {
    if (ai.cooldownLeft(message.guild.id, message.author.id) === 0) {
      ai.markUsed(message.guild.id, message.author.id);
      await send('⚠️ L\'IA n\'est pas encore configurée : il manque une clé API sur Render (par exemple `GROQ_API_KEY`).');
    }
    return;
  }

  if (ai.cooldownLeft(message.guild.id, message.author.id) > 0) {
    await message.react('⏳').catch(() => null);
    return;
  }

  const daily = ai.consumeDaily(message.guild.id);
  if (!daily.ok) {
    if (daily.firstNotice) await send('🛑 La limite de messages IA pour aujourd\'hui est atteinte sur ce serveur. Reviens demain !');
    return;
  }

  ai.markUsed(message.guild.id, message.author.id);

  // Indicateur "est en train d'écrire..." tant que l'IA réfléchit
  await message.channel.sendTyping().catch(() => null);
  const typing = setInterval(() => message.channel.sendTyping().catch(() => null), 8000);

  try {
    const reply = await ai.askAi({
      guild: message.guild,
      channelId: message.channel.id,
      authorName: member?.displayName || message.author.username,
      text,
      persona: settings.aiPersona,
      botName: client.user.username,
    });

    const [first, ...others] = ai.splitMessage(reply);
    await send(first);
    for (const chunk of others) {
      await message.channel.send({ content: chunk, allowedMentions: { parse: [] } }).catch(() => null);
    }
  } catch (err) {
    if (err instanceof ai.AiError) {
      await send(err.userMessage);
    } else {
      console.error('[ia] Erreur inattendue :', err);
      await send('❌ Une erreur est survenue avec l\'IA.');
    }
  } finally {
    clearInterval(typing);
  }
}

module.exports = { handleAiMessage };
