// utils/aiChat.js
// Conversation persistante par salon : après une mention ou /ia parler,
// les membres peuvent continuer à écrire sans répéter le nom de C0dBot.
// Les actions ne sont demandées au modèle que si le message ressemble clairement
// à une demande d'action, afin qu'un simple « coucou » reste une conversation normale.

const ai = require('./ai');
const voiceChat = require('./voiceChat');
const aiControl = require('./aiControl');
const aiActions = require('./aiActions');
const aiCommandRunner = require('./aiCommandRunner');

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeText(value) {
  return String(value || '')
    .toLocaleLowerCase('fr')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}#@_-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasWholePhrase(haystack, phrase) {
  const h = ` ${normalizeText(haystack)} `;
  const p = ` ${normalizeText(phrase)} `;
  return Boolean(phrase) && h.includes(p);
}

function hasBotName(content, botName) {
  if (!content || !botName) return false;
  const escaped = escapeRegex(botName);
  return new RegExp(`(^|[^\\p{L}\\p{N}_])${escaped}(?=$|[^\\p{L}\\p{N}_])`, 'iu').test(content);
}

function removeBotAddressing(content, botId, botName) {
  const mention = new RegExp(`<@!?${botId}>`, 'g');
  const name = new RegExp(`(^|[^\\p{L}\\p{N}_])${escapeRegex(botName)}(?=$|[^\\p{L}\\p{N}_])`, 'giu');
  return String(content || '')
    .replace(mention, ' ')
    .replace(name, '$1 ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[,;:!?.-]+\s*/, '');
}

function isStopPhrase(text) {
  return /^(?:stop|arr[eê]te(?:[- ]toi| de parler)?|tais[- ]toi|ne r[eé]ponds plus|fin de conversation|on arr[eê]te|c'est bon)[.!\s]*$/i.test(String(text || '').trim());
}

function isActionRequest(text) {
  const value = normalizeText(text);
  if (!value) return false;

  // Une demande d'information reste une discussion, sauf si l'utilisateur formule
  // malgré tout un ordre clair d'exécution (« crée-moi ... », « fais ... »).
  const asksForExplanation = /\b(comment|explique|expliquer|c'est quoi|qu'est ce que|pourquoi|comment faire|comment on fait|exemple|idee|conseil)\b/.test(value);
  const asksForExample = /\b(donne moi|donne-moi)\s+(?:un|une|des)\s+(?:exemple|idee|conseil|astuce|explication)/.test(value);
  if (asksForExample) return false;

  const actionVerb = /\b(cree|crees|creer|ajoute|ajoutes|ajouter|donne|donnes|donner|attribue|attribues|attribuer|envoie|envoies|envoyer|poste|postes|poster|publie|publies|publier|dis|dire|ecris|ecrire|regle|regles|regler|mets|met|mettre|active|actives|activer|desactive|desactives|desactiver|configure|configures|configurer|change|changes|changer|ouvre|ouvrir|ferme|fermer|lance|lancer|demarre|demarrer|arrete|arreter|verrouille|verrouiller|deverrouille|deverrouiller|rappelle|rappeler|cherche|chercher|trouve|trouver|mute|unmute|avertis|avertir)\b/;
  const actionTarget = /\b(salon|channel|categorie|role|message|texte|annonce|bonjour|salut|bienvenue|mode lent|slowmode|ticket|concours|giveaway|membre|pseudo|rappel|sondage|quiz|mute|unmute|avertissement|warn)\b/;
  const startsWithCommand = /^(?:c0dbot[, ]*)?(?:cree|crees|creer|ajoute|ajoutes|ajouter|donne|donnes|donner|attribue|attribues|attribuer|envoie|envoies|envoyer|poste|postes|poster|publie|publies|publier|dis|dire|ecris|ecrire|regle|regles|regler|mets|mettre|active|actives|activer|desactive|desactives|desactiver|configure|configures|configurer|change|changes|changer)\b/.test(value);
  const politeOrder = /\b(?:peux[- ]tu|pourrais[- ]tu|tu peux|je veux que tu|j'aimerais que tu|je voudrais que tu|est[- ]ce que tu peux)\b.{0,100}\b(?:cree|crees|creer|ajoute|ajoutes|ajouter|donne|donnes|donner|attribue|attribues|attribuer|envoie|envoies|envoyer|poste|postes|poster|publie|publies|publier|dis|dire|ecris|ecrire|regle|regles|regler|mets|mettre|active|actives|activer|desactive|desactives|desactiver|configure|configures|configurer|change|changes|changer)\b/.test(value);
  const explicitExecution = /\b(?:fais moi|fais-moi|execute|effectue|realise)\b.{0,100}\b(?:salon|channel|categorie|role|message|texte|annonce|mode lent|slowmode)\b/.test(value);

  if (asksForExplanation && !startsWithCommand && !explicitExecution) return false;
  return actionVerb.test(value) && actionTarget.test(value) && (startsWithCommand || politeOrder || explicitExecution);
}

// ───── Quel type de message ? ─────
// Une discussion normale reste légère (peu de "tokens", réponses complètes). Seuls les messages qui
// ressemblent à un ordre reçoivent le catalogue des commandes et le contexte du serveur (beaucoup plus lourds).
// Sur un quota gratuit (ex. 8 000 tokens/minute chez Groq), cette différence évite la saturation.
const ORDER_VERBS = '(?:lance|lances|jette|jettes|fais|fait|envoie|envoies|poste|postes|publie|publies|ecris|ecrire|dis|donne|donnes|retire|retires|enleve|enleves|attribue|attribues|ajoute|ajoutes|cree|crees|creer|mets|mettre|change|changes|active|actives|desactive|desactives|configure|configures|montre|montres|affiche|affiches|cherche|cherches|chercher|recherche|recherches|rechercher|trouve|trouves|trouver)';
const ORDER_WORDS = /\b(8[- ]?ball|boule magique|pile[- ]ou[- ]face|pileouface|coinflip|blague|avatar|serverinfo|userinfo|classement|rank|solde|balance|boutique|daily|quiz|giveaway|concours|sondage|suggestion|annonce|embed|patchnotes|slowmode|mode[- ]lent|pseudo|surnom|rappel|rappelle|rappeler|ticket|calin|gifle|mute|unmute|muet|sourdine|avertis|avertir|warn|verrouille|deverrouille|lock|unlock|dm|mp|recherche[- ]web|recherche sur le web|cherche sur le web|recherche sur internet|cherche sur internet|recherche internet|chercher sur internet|recherche web|trouve sur internet|trouve sur le web|va voir sur internet|va chercher sur internet)\b/;
const ORDER_START = new RegExp(`^${ORDER_VERBS}\\b`);
const ORDER_POLITE = new RegExp(`\\b(?:peux tu|pourrais tu|tu peux|je veux que tu|je voudrais que tu|j aimerais que tu|est ce que tu peux)\\b.{0,80}\\b${ORDER_VERBS}\\b`);

function looksLikeOrder(text) {
  const raw = String(text || '');
  if (/(^|\s)\/[a-z][a-z0-9-]+/i.test(raw)) return true;
  const value = normalizeText(raw);
  if (!value) return false;
  return ORDER_WORDS.test(value) || ORDER_START.test(value) || ORDER_POLITE.test(value) || isActionRequest(raw);
}

// La reconnaissance vocale enlève souvent la ponctuation et peut déformer les
// mots de commande. Pour le vocal, on accepte les impératifs parlés explicites,
// mais le modèle doit toujours choisir une commande du catalogue et ses garde-fous.
function looksLikeVoiceOrder(text) {
  const value = normalizeText(text);
  if (!value) return false;
  const verbs = '(?:cree|ajoute|retire|enleve|donne|attribue|envoie|poste|publie|ecris|dis|regle|mets|met|active|desactive|configure|change|ouvre|ferme|lance|demarre|arrete|verrouille|deverrouille|rappelle|cherche|trouve|mute|unmute|avertis|avertir)';
  const target = '(?:salon|channel|categorie|role|membre|message|annonce|ticket|concours|giveaway|rappel|sondage|quiz|pseudo|slowmode|mode lent|vocal|8ball|blague|mute|unmute|warn|avertis|internet|web|8ball|de|pile|face)';
  const imperative = new RegExp(`^(?:c0dbot\\s+)?(?:s il te plait\\s+)?${verbs}\\b`);
  const polite = new RegExp(`\\b(?:je veux que tu|peux tu|pourrais tu|est ce que tu peux|j aimerais que tu|je voudrais que tu)\\b.{0,150}\\b${verbs}\\b`);
  return (imperative.test(value) && new RegExp(target).test(value)) || (polite.test(value) && new RegExp(target).test(value));
}

// Les vraies questions (« pourquoi », « explique », longs messages...) reçoivent une réflexion plus poussée.
function needsDeepThinking(text) {
  const value = normalizeText(text);
  return value.length > 140
    || /\b(pourquoi|comment|explique|expliquer|difference|compare|comparer|code|bug|erreur|calcul|calculer|resume|resumer|conseil|conseils|idee|idees|aide moi|strategie|plan|redige|traduis|traduire|avantages|inconvenients)\b/.test(value);
}

// Après un ordre, les 2 minutes suivantes restent en "mode ordre" (réponse à une question de précision, par ex.).
const recentOrders = new Map();
const ORDER_CONTEXT_MS = 2 * 60 * 1000;
function markOrderMode(message) {
  recentOrders.set(`${message.guild.id}-${message.channel.id}`, Date.now());
}
function inOrderMode(message) {
  const at = recentOrders.get(`${message.guild.id}-${message.channel.id}`);
  return Boolean(at && Date.now() - at < ORDER_CONTEXT_MS);
}

function getTextChannels(guild) {
  return [...guild.channels.cache.values()]
    .filter((channel) => channel.guildId === guild.id && channel.isTextBased?.() && !channel.isThread?.() && typeof channel.send === 'function');
}

function findTargetChannel(message) {
  const content = normalizeText(message.content);
  if (/\b(dans ce salon|dans le salon actuel|ici|ici meme)\b/.test(content)) {
    return { channel: message.channel, ambiguous: false, specified: true };
  }

  const mentioned = [...message.mentions.channels.values()]
    .filter((channel) => channel.guildId === message.guild.id && channel.isTextBased?.() && !channel.isThread?.() && typeof channel.send === 'function');
  if (mentioned.length === 1) return { channel: mentioned[0], ambiguous: false, specified: true };
  if (mentioned.length > 1) return { channel: null, ambiguous: true, specified: true };

  const channels = getTextChannels(message.guild);
  const matches = channels.filter((channel) => {
    const name = normalizeText(channel.name.replace(/-/g, ' '));
    const slug = normalizeText(channel.name);
    if (!name || name.length < 2) return false;
    // Un nom de salon n'est considéré comme une destination que s'il est précédé
    // d'un repère de destination (« dans », « sur », « au salon ») ou d'un #.
    const destinationPhrases = [
      `#${slug}`,
      `dans ${name}`,
      `dans le salon ${name}`,
      `dans la categorie ${name}`,
      `dans le channel ${name}`,
      `au salon ${name}`,
      `sur ${name}`,
      `vers ${name}`,
      `a ${name}`,
    ];
    return destinationPhrases.some((phrase) => content.includes(phrase));
  });

  if (matches.length === 1) return { channel: matches[0], ambiguous: false, specified: true };
  if (matches.length > 1) {
    const longest = Math.max(...matches.map((channel) => normalizeText(channel.name).length));
    const best = matches.filter((channel) => normalizeText(channel.name).length === longest);
    if (best.length === 1) return { channel: best[0], ambiguous: false, specified: true };
    return { channel: null, ambiguous: true, specified: true };
  }

  const specified = /\b(dans|sur|vers|au|dans le|dans la)\s+(?:salon|channel|#)/.test(content)
    || /\b(dans|sur|vers)\s+#/.test(content);
  return { channel: null, ambiguous: false, specified };
}

const memberSnapshotCache = new Map();
const MEMBER_SNAPSHOT_TTL_MS = 10 * 60 * 1000;

async function getGuildMemberSnapshot(guild) {
  const cached = memberSnapshotCache.get(guild.id);
  if (cached && Date.now() - cached.at < MEMBER_SNAPSHOT_TTL_MS) {
    const merged = new Map(cached.members.map((member) => [member.id, member]));
    for (const member of guild.members.cache.values()) {
      if (!member.user.bot) merged.set(member.id, member);
    }
    const currentIds = new Set(guild.members.cache.keys());
    return [...merged.values()].filter((member) => currentIds.has(member.id));
  }

  let members = [...guild.members.cache.values()];
  // Pour les petits serveurs, récupère la liste complète une fois toutes les 10 minutes.
  // Sur les grands serveurs, on évite un fetch massif et on utilise le cache + les mentions.
  if (Number(guild.memberCount || 0) <= 1500 && members.length < Number(guild.memberCount || 0)) {
    try {
      const fetched = await guild.members.fetch();
      members = [...fetched.values()];
    } catch (error) {
      console.warn(`[ia] Liste des membres non récupérée sur ${guild.id} : ${error.message}`);
    }
  }

  members = members.filter((member) => !member.user.bot);
  memberSnapshotCache.set(guild.id, { at: Date.now(), members });
  return members;
}

async function collectMembers(message) {
  const guild = message.guild;
  const content = normalizeText(message.content);
  const members = await getGuildMemberSnapshot(guild);
  const explicitIds = [...message.mentions.users.values()]
    .filter((user) => user.id !== message.client.user.id)
    .map((user) => user.id);

  const matches = [];
  for (const member of members) {
    if (member.id === message.author.id) continue;
    if (explicitIds.includes(member.id)) {
      matches.push({ member, matchedBy: 'mention', length: 1000 });
      continue;
    }

    const fullNames = [member.displayName, member.user.globalName, member.user.username]
      .filter(Boolean)
      .map(normalizeText);
    const firstNames = fullNames.map((name) => name.split(/[\s_.-]+/)[0]);
    const aliases = [...new Set([...fullNames, ...firstNames])]
      .filter((name) => name.length >= 2);
    const matchedAlias = aliases
      .filter((name) => hasWholePhrase(content, name))
      .sort((a, b) => b.length - a.length)[0];
    if (matchedAlias) matches.push({ member, matchedBy: 'name', length: matchedAlias.length });
  }

  const explicit = matches.filter((item) => item.matchedBy === 'mention');
  let targetCandidates = explicit;
  if (!explicit.length && matches.length) {
    const longest = Math.max(...matches.map((item) => item.length));
    targetCandidates = matches.filter((item) => item.length === longest);
  }
  const uniqueTargetIds = [...new Set(targetCandidates.map((item) => item.member.id))];

  // Inclut les personnes pertinentes, l'auteur et quelques membres en cache pour que
  // l'IA reconnaisse les noms réellement présents sur le serveur sans en inventer.
  const relevant = new Map();
  for (const item of matches) relevant.set(item.member.id, item.member);
  const author = guild.members.cache.get(message.author.id);
  if (author) relevant.set(author.id, author);
  if (relevant.size < 25) {
    for (const member of members) {
      if (relevant.size >= 25) break;
      relevant.set(member.id, member);
    }
  }

  const roster = [...relevant.values()].slice(0, 25).map((member) => {
    const roleNames = member.roles.cache
      .filter((role) => role.id !== guild.id)
      .map((role) => role.name)
      .slice(0, 5);
    return `${member.displayName} (pseudo: ${member.user.username}${roleNames.length ? `; rôles: ${roleNames.join(', ')}` : ''})`;
  });

  return {
    roster,
    allowedTargetUserIds: uniqueTargetIds,
    targetCandidates: targetCandidates.map((item) => ({
      id: item.member.id,
      displayName: item.member.displayName,
      username: item.member.user.username,
    })),
    ambiguousTarget: uniqueTargetIds.length > 1,
  };
}

function buildDiscordContext(message, memberContext, channels) {
  const resolvedTarget = findTargetChannel(message).channel;
  const priorityChannels = [message.channel, resolvedTarget, ...message.mentions.channels.values()].filter(Boolean);
  const selected = new Map(priorityChannels.map((channel) => [channel.id, channel]));
  for (const channel of channels) {
    if (selected.size >= 50) break;
    selected.set(channel.id, channel);
  }
  const channelLines = [...selected.values()].map((channel) => {
    const category = channel.parent?.name ? ` — catégorie ${channel.parent.name}` : '';
    return `#${channel.name}${category}`;
  });
  const memberLines = memberContext.roster;
  const roleLines = [...message.guild.roles.cache.values()]
    .filter((role) => role.id !== message.guild.id && !role.managed)
    .sort((a, b) => b.position - a.position)
    .slice(0, 40)
    .map((role) => role.name);
  return [
    '[CONTEXTE DISCORD FIABLE — utiliser ces informations, ne pas inventer]',
    `Serveur : ${message.guild.name}`,
    `Salon actuel : #${message.channel.name}`,
    `Auteur : ${message.member?.displayName || message.author.username}`,
    memberLines.length ? `Membres connus : ${memberLines.join(' | ')}` : 'Membres connus : aucun autre membre en cache.',
    roleLines.length ? `Rôles existants : ${roleLines.join(' | ')}` : 'Rôles existants : aucun rôle personnalisé en cache.',
    channelLines.length ? `Salons texte disponibles : ${channelLines.join(' | ')}` : 'Salons texte : aucun autre salon en cache.',
    '[/CONTEXTE DISCORD FIABLE]',
  ].join('\n');
}

async function handleAiMessage(message, settings) {
  if (!message.guild || message.author.bot || !message.client.user) return;
  if (!aiControl.isGloballyEnabled()) return;

  const client = message.client;
  const botId = client.user.id;
  const botName = client.user.username || 'C0dBot';
  const content = message.content || '';
  const directMention = message.mentions.users.has(botId) || new RegExp(`<@!?${botId}>`).test(content);
  const calledByName = hasBotName(content, botName);
  const sessionActive = aiControl.isSessionActive(message.guild.id, message.channel.id);

  // Une mention ou le nom du bot ouvre une session. Une fois ouverte, tous les
  // messages du salon sont pris en compte jusqu'à /ia stop, « stop » ou expiration.
  if (directMention || (!sessionActive && calledByName)) {
    aiControl.startSession(message.guild.id, message.channel.id, message.author.id);
  }
  const active = aiControl.isSessionActive(message.guild.id, message.channel.id);
  if (!active) return;

  const addressedText = removeBotAddressing(content, botId, botName);
  if (isStopPhrase(addressedText)) {
    aiControl.stopSession(message.guild.id, message.channel.id);
    if (message.isVoiceChat) voiceChat.stopSpeaking(message.guild.id);
    await message.reply({ content: '🛑 D’accord, j’arrête la conversation dans ce salon. Tu peux la relancer avec `/ia parler` ou en me mentionnant.', allowedMentions: { parse: [], repliedUser: false } }).catch(() => null);
    return;
  }

  const member = message.member;
  if (member?.communicationDisabledUntilTimestamp && member.communicationDisabledUntilTimestamp > Date.now()) return;

  // Dans une session active, même « coucou » ou une réponse courte est une vraie entrée.
  const text = addressedText || content.trim();
  const send = (payload) => {
    if (message.isVoiceChat && typeof payload?.content === 'string') voiceChat.speakReply(message, payload.content);
    return message.reply({ ...payload, allowedMentions: { parse: [], repliedUser: false } }).catch(() => null);
  };

  // Une proposition en attente peut être confirmée ou annulée oralement par
  // son auteur, dans le même serveur et le même salon vocal.
  if (message.isVoiceChat) {
    const voiceConfirmation = await aiActions.handleVoiceConfirmation({
      guild: message.guild,
      client,
      user: message.author,
      channel: message.channel,
      content: text,
    });
    if (voiceConfirmation.handled) {
      await send({ content: voiceConfirmation.text });
      return;
    }
  }
  if (!text) {
    await send({ content: '👋 Je suis là ! Tu peux continuer à m’écrire directement dans ce salon, sans répéter mon nom.' });
    return;
  }

  if (!ai.isConfigured()) {
    if (ai.cooldownLeft(message.guild.id, message.author.id) === 0) {
      ai.markUsed(message.guild.id, message.author.id);
      await send({ content: '⚠️ L’IA n’est pas configurée : vérifie les clés API sur Render.' });
    }
    return;
  }

  if (!message.isVoiceChat && ai.cooldownLeft(message.guild.id, message.author.id) > 0) {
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
    const authorName = member?.displayName || message.author.username;
    const effort = needsDeepThinking(text) ? 'medium' : 'low';

    // « Viens en vocal » / « quitte le vocal » : compris par simple détection de phrases, sans appeler l'IA (0 token).
    const voiceIntent = voiceChat.matchVoiceIntent(text);
    if (voiceIntent && (await voiceChat.handleIntent(message, voiceIntent))) return;

    // Discussion normale : ni catalogue de commandes ni contexte du serveur => très peu de tokens.
    if (!(looksLikeOrder(text) || (message.isVoiceChat && looksLikeVoiceOrder(text)) || inOrderMode(message))) {
      const speaking = voiceChat.isTalkerInBotChannel(message);
      const reply = await ai.askAi({
        guild: message.guild,
        channelId: message.channel.id,
        authorName,
        text,
        persona: settings.aiPersona,
        botName,
        effort,
        extraSystem: speaking ? voiceChat.VOICE_HINT : '',
      });
      const [first, ...others] = ai.splitMessage(reply);
      await send({ content: first });
      for (const chunk of others) {
        await message.channel.send({ content: chunk, allowedMentions: { parse: [] } }).catch(() => null);
        if (speaking) voiceChat.speakReply(message, chunk);
      }
      return;
    }

    // Message qui ressemble à un ordre : l'IA reçoit le catalogue des vraies commandes et le contexte du serveur.
    markOrderMode(message);
    const memberContext = await collectMembers(message);
    const channels = getTextChannels(message.guild);
    const discordContext = buildDiscordContext(message, memberContext, channels);
    const commandCatalog = aiCommandRunner.buildCommandCatalog(client, member);

    // L'IA reçoit le catalogue réel des commandes à chaque tour. Elle peut donc
    // choisir une commande existante au lieu de prétendre faire le travail elle-même.
    const result = await ai.askAiWithActions({
      guild: message.guild,
      channelId: message.channel.id,
      authorName,
      text,
      context: discordContext, // envoyé pour ce message seulement, jamais gardé en mémoire
      persona: settings.aiPersona,
      botName,
      commandCatalog,
      effort,
      extraSystem: message.isVoiceChat ? voiceChat.VOICE_ACTION_HINT : '',
    });

    if (!result.action) {
      await send({ content: result.reply || 'Je suis là. Dis-moi ce que tu veux faire.' });
      return;
    }

    // Compatibilité : si le modèle choisit encore une ancienne action directe,
    // on la redirige vers la commande native équivalente quand elle existe.
    if (result.action.type === 'send_message') {
      const target = findTargetChannel(message);
      if (target.ambiguous) {
        await send({ content: 'J’ai trouvé plusieurs salons possibles. Mentionne directement le bon salon avec #.' });
        return;
      }
      if (target.specified && !target.channel) {
        await send({ content: 'Je n’arrive pas à identifier le salon demandé. Mentionne-le avec #nom-du-salon.' });
        return;
      }
      let targetChannel = target.channel || null;
      const requestedChannelName = String(result.action.channelName || '').trim().replace(/^#/, '');
      if (!targetChannel && requestedChannelName) {
        const normalizedRequested = normalizeText(requestedChannelName);
        const channelMatches = getTextChannels(message.guild).filter((channel) => normalizeText(channel.name.replace(/-/g, ' ')) === normalizedRequested || normalizeText(channel.name) === normalizedRequested);
        if (channelMatches.length === 1) targetChannel = channelMatches[0];
        else if (channelMatches.length > 1) {
          await send({ content: 'Plusieurs salons correspondent à ce nom. Mentionne le bon salon avec #.' });
          return;
        } else {
          await send({ content: `Je ne trouve pas le salon « ${requestedChannelName} ». Mentionne-le avec #.` });
          return;
        }
      }
      result.action = {
        type: 'run_command',
        name: 'say',
        subcommand: null,
        options: {
          message: String(result.action.content || ''),
          ...(targetChannel && targetChannel.id !== message.channel.id ? { salon: targetChannel.id } : {}),
        },
      };
    } else if (result.action.type === 'assign_role') {
      if (memberContext.ambiguousTarget || memberContext.allowedTargetUserIds.length !== 1) {
        await send({ content: 'Je ne peux pas identifier ce membre avec certitude. Mentionne la bonne personne ou précise son pseudo exact.' });
        return;
      }
      result.action = {
        type: 'run_command',
        name: 'role',
        subcommand: 'ajouter',
        options: {
          membre: memberContext.allowedTargetUserIds[0],
          role: String(result.action.roleName || ''),
        },
      };
    } else if (result.action.type === 'set_slowmode') {
      result.action = {
        type: 'run_command',
        name: 'slowmode',
        subcommand: null,
        options: { secondes: Number(result.action.seconds) },
      };
    }

    // Commande native du bot : /8ball, /dm-say, /sondage, /userinfo, etc.
    if (result.action.type === 'run_command') {
      let prepared;
      try {
        prepared = await aiCommandRunner.prepareCommand({
          client,
          guild: message.guild,
          member,
          action: result.action,
        });
      } catch (commandError) {
        await send({ content: `🤖 ${String(commandError.message || commandError).slice(0, 1700)}` });
        return;
      }
      const action = {
        type: 'run_command',
        name: prepared.name,
        subcommand: prepared.subcommand,
        options: prepared.serializedOptions,
      };

      if (aiCommandRunner.isConfirmationRequired(action)) {
        const summary = aiCommandRunner.formatCommandSummary(prepared);
        const confirmation = aiActions.createCommandConfirmation({
          action,
          summary,
          guildId: message.guild.id,
          channelId: message.channel.id,
          requestedBy: message.author.id,
          replyText: result.reply,
        });
        if (!confirmation) {
          await send({ content: '❌ Je n’ai pas réussi à préparer la confirmation de cette commande.' });
          return;
        }
        await send(confirmation);
        return;
      }

      let execution;
      try {
        execution = await aiCommandRunner.executeCommand({
          client,
          guild: message.guild,
          user: message.author,
          member,
          channel: message.channel,
          action,
        });
      } catch (commandError) {
        await send({ content: `❌ La commande n’a pas pu être exécutée : ${String(commandError.message || commandError).slice(0, 1500)}` });
        return;
      }
      if (result.reply) await send({ content: result.reply });
      const responses = execution.responses.length
        ? execution.responses
        : [{ content: `✅ La commande /${prepared.name} a été exécutée.` }];
      const voiceReply = voiceChat.isTalkerInBotChannel(message);
      for (const payload of responses) {
        await message.reply({ ...payload, allowedMentions: payload.allowedMentions || { parse: [] } }).catch((sendError) => {
          console.warn(`[ia] Impossible d’afficher le résultat de /${prepared.name} :`, sendError.message);
        });
        if (voiceReply && payload?.content) voiceChat.speakReply(message, String(payload.content));
      }
      ai.rememberCommandResult({
        guildId: message.guild.id,
        channelId: message.channel.id,
        commandName: `${prepared.name}${prepared.subcommand ? ` ${prepared.subcommand}` : ''}`,
        responses,
      });
      return;
    }

    // Actions Discord directes conservées du système IA précédent.
    if (result.action.type === 'send_message') {
      const target = findTargetChannel(message);
      if (target.ambiguous) {
        await send({ content: 'J’ai trouvé plusieurs salons possibles. Mentionne directement le salon avec # pour que je choisisse le bon.' });
        return;
      }
      if (target.specified && !target.channel) {
        await send({ content: 'Je n’arrive pas à identifier le salon demandé. Mentionne-le avec #nom-du-salon et je réessaierai.' });
        return;
      }
      result.action.channelId = target.channel?.id || message.channel.id;
    }

    if (result.action.type === 'assign_role') {
      if (memberContext.ambiguousTarget) {
        await send({ content: 'J’ai trouvé plusieurs membres avec ce nom. Mentionne directement la bonne personne pour éviter de donner le rôle au mauvais membre.' });
        return;
      }
      if (memberContext.allowedTargetUserIds.length !== 1) {
        await send({ content: 'Je n’arrive pas à identifier ce membre avec certitude. Mentionne-le directement ou donne-moi son pseudo exact.' });
        return;
      }
      result.action.userId = memberContext.allowedTargetUserIds[0];
    }

    const channelMap = new Map(channels.map((channel) => [channel.id, channel]));
    const targetChannel = result.action.type === 'send_message'
      ? channelMap.get(result.action.channelId)
      : message.channel;
    const targetChannelName = targetChannel?.name || message.channel.name;
    const targetMember = result.action.type === 'assign_role'
      ? memberContext.targetCandidates.find((candidate) => candidate.id === memberContext.allowedTargetUserIds[0])
      : null;
    const targetUserName = targetMember?.displayName || targetMember?.username || null;
    const confirmation = aiActions.createConfirmation({
      action: result.action,
      guildId: message.guild.id,
      channelId: message.channel.id,
      targetChannelName,
      targetUserName,
      requestedBy: message.author.id,
      mentionedUserIds: memberContext.allowedTargetUserIds,
      allowedChannelIds: channels.map((channel) => channel.id),
      replyText: result.reply,
    });

    if (confirmation) {
      await send(confirmation);
    } else {
      await send({ content: result.reply || 'Je n’ai pas pu préparer cette action. Reformule ta demande.' });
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

module.exports = { handleAiMessage, isActionRequest, looksLikeOrder, looksLikeVoiceOrder, needsDeepThinking };
