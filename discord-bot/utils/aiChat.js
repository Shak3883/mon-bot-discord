// utils/aiChat.js
// Gère l'unique mode de conversation de C0dBot : mention, nom ou réponse à son message.

const ai = require('./ai');
const aiControl = require('./aiControl');
const aiActions = require('./aiActions');

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasBotName(content, botName) {
  if (!content || !botName) return false;
  const escaped = escapeRegex(botName);
  const pattern = new RegExp(`(^|[^\\p{L}\\p{N}_])${escaped}(?=$|[^\\p{L}\\p{N}_])`, 'iu');
  return pattern.test(content);
}

function removeBotAddressing(content, botId, botName) {
  const mention = new RegExp(`<@!?${botId}>`, 'g');
  const name = new RegExp(`(^|[^\\p{L}\\p{N}_])${escapeRegex(botName)}(?=$|[^\\p{L}\\p{N}_])`, 'giu');
  return String(content || '').replace(mention, ' ').replace(name, '$1 ').replace(/\s+/g, ' ').trim().replace(/^[,;:!?.-]+\s*/, '');
}

async function isReplyToBot(message, botId) {
  if (!message.reference?.messageId) return false;
  try {
    const referenced = await message.fetchReference();
    return referenced.author?.id === botId;
  } catch {
    return false;
  }
}

function isStopPhrase(text) {
  return /^(stop|arr[eê]te(?:[- ]toi| de parler)?|tais[- ]toi|ne r[eé]ponds plus|fin de conversation|on arr[eê]te)[.!\s]*$/i.test(String(text || '').trim());
}

async function handleAiMessage(message, settings) {
  if (!message.guild || message.author.bot || !message.client.user) return;
  if (!aiControl.isGloballyEnabled()) return;

  const client = message.client;
  const botId = client.user.id;
  const botName = client.user.username || 'C0dBot';
  const content = message.content || '';
  const directMention = message.mentions.users.has(botId) || new RegExp(`<@!?${botId}>`).test(content);
  const sessionActive = aiControl.isSessionActive(message.guild.id, message.channel.id);
  const nameCalled = sessionActive && hasBotName(content, botName);
  const replyToBot = sessionActive && await isReplyToBot(message, botId);

  // Une mention démarre une session ; sinon, le nom / une réponse ne déclenche la réponse
  // que si /ia parler a déjà activé la conversation dans ce salon.
  if (directMention) aiControl.startSession(message.guild.id, message.channel.id, message.author.id);
  const activeAfterMention = directMention || sessionActive;
  if (!directMention && !(activeAfterMention && (nameCalled || replyToBot))) return;

  // Si quelqu'un adresse explicitement un ordre d'arrêt à C0dBot, la session se ferme.
  const addressedText = removeBotAddressing(content, botId, botName);
  if (isStopPhrase(addressedText)) {
    aiControl.stopSession(message.guild.id, message.channel.id);
    await message.reply({ content: '🛑 D’accord, je me tais dans ce salon. Mentionne-moi à nouveau ou utilise `/ia parler` pour reprendre.', allowedMentions: { parse: [], repliedUser: false } }).catch(() => null);
    return;
  }

  const member = message.member;
  if (member?.communicationDisabledUntilTimestamp && member.communicationDisabledUntilTimestamp > Date.now()) return;

  const text = directMention || nameCalled ? addressedText : content.trim();
  const send = (payload) => message.reply({ ...payload, allowedMentions: { parse: [], repliedUser: false } }).catch(() => null);

  if (!text) {
    await send({ content: `👋 Oui, je suis là ! Adresse-moi un message en utilisant **${botName}** dans ta phrase.` });
    return;
  }

  if (!ai.isConfigured()) {
    if (ai.cooldownLeft(message.guild.id, message.author.id) === 0) {
      ai.markUsed(message.guild.id, message.author.id);
      await send({ content: '⚠️ L’IA n’est pas configurée : ajoute une clé API sur Render (par exemple `GROQ_API_KEY`).' });
    }
    return;
  }

  if (ai.cooldownLeft(message.guild.id, message.author.id) > 0) {
    await message.react('⏳').catch(() => null);
    return;
  }

  const daily = ai.consumeDaily(message.guild.id);
  if (!daily.ok) {
    if (daily.firstNotice) await send({ content: '🛑 La limite de messages IA pour aujourd’hui est atteinte sur ce serveur. Reviens demain !' });
    return;
  }

  ai.markUsed(message.guild.id, message.author.id);
  aiControl.touchSession(message.guild.id, message.channel.id);

  await message.channel.sendTyping().catch(() => null);
  const typing = setInterval(() => message.channel.sendTyping().catch(() => null), 8000);

  try {
    const explicitUserMentions = [...message.mentions.users.values()]
      .filter((user) => user.id !== botId)
      .map((user) => `${user.username} (ID: ${user.id})`);
    const promptText = explicitUserMentions.length
      ? `${text}\n\n[Contexte Discord fiable : utilisateurs explicitement mentionnés par l’auteur : ${explicitUserMentions.join(', ')}]`
      : text;

    const result = await ai.askAiWithActions({
      guild: message.guild,
      channelId: message.channel.id,
      authorName: member?.displayName || message.author.username,
      text: promptText,
      persona: settings.aiPersona,
      botName,
    });

    if (result.action) {
      const mentionedUserIds = [...message.mentions.users.keys()].filter((id) => id !== botId);
      const confirmation = aiActions.createConfirmation({
        action: result.action,
        guildId: message.guild.id,
        channelId: message.channel.id,
        requestedBy: message.author.id,
        mentionedUserIds,
        replyText: result.reply,
      });
      if (confirmation) {
        await send(confirmation);
      } else {
        await send({ content: result.reply || 'Je n’ai pas pu préparer cette action. Reformule ta demande.' });
      }
    } else {
      const [first, ...others] = ai.splitMessage(result.reply);
      await send({ content: first || 'Je n’ai pas de réponse pour le moment.' });
      for (const chunk of others) {
        await message.channel.send({ content: chunk, allowedMentions: { parse: [] } }).catch(() => null);
      }
    }
  } catch (err) {
    if (err instanceof ai.AiError) {
      await send({ content: err.userMessage });
    } else {
      console.error('[ia] Erreur inattendue :', err);
      await send({ content: '❌ Une erreur est survenue avec l’IA.' });
    }
  } finally {
    clearInterval(typing);
  }
}

module.exports = { handleAiMessage };
