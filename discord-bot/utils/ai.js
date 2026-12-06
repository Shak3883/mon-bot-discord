// utils/ai.js
// Tout ce qui concerne l'IA conversationnelle du bot :
//  - appel à l'API d'IA (Groq, Mistral ou Anthropic, voir config.js) via fetch (aucune dépendance en plus),
//  - mémoire de la conversation (par salon, en RAM, effacée après 1h d'inactivité),
//  - protections anti-abus (délai entre deux messages, limite par jour et par serveur).

const config = require('../config');

const MAX_HISTORY = 12; // nombre de messages gardés en mémoire par salon (moins = plus de messages possibles sur un quota gratuit)
const HISTORY_TTL_MS = 60 * 60 * 1000; // la mémoire d'un salon est oubliée après 1h sans message
const USER_COOLDOWN_MS = 3000; // délai minimum entre deux messages d'un même membre
const MAX_INPUT_CHARS = 1500;
const REQUEST_TIMEOUT_MS = 45 * 1000;

// Styles prédéfinis proposés par /ia personnalite
const PRESETS = {
  normal: { label: '🙂 Normal', text: null },
  demon: {
    label: '😈 Démon',
    text:
      'Tu joues un petit démon espiègle et sarcastique 😈 : ton théâtral, taquin, avec des punchlines et des ' +
      'fausses menaces comiques et inoffensives (« mortel », « pauvre petit humain »). Au fond tu es serviable ' +
      'et tu réponds vraiment aux questions. Jamais de vraie méchanceté, d\'insultes ni de harcèlement : c\'est un jeu.',
  },
  pirate: {
    label: '🏴‍☠️ Pirate',
    text: 'Tu parles comme un pirate truculent (« mille sabords », « moussaillon ») tout en restant utile et clair.',
  },
  sage: {
    label: '🧙 Sage',
    text: 'Tu es un vieux sage bienveillant qui parle posément, avec des métaphores et de la sagesse, tout en restant concret.',
  },
  humour: {
    label: '😂 Humoristique',
    text: 'Tu es très drôle : blagues, jeux de mots et second degré dans chaque réponse, sans jamais être blessant.',
  },
};

// ───────────── Mémoire des conversations ─────────────
const histories = new Map(); // "guildId-channelId" -> { messages: [{role, content}], updatedAt }
const cooldowns = new Map(); // "guildId-userId" -> timestamp du dernier message
const daily = new Map(); // guildId -> { day, count, notified }
const queues = new Map(); // "guildId-channelId" -> promesse en cours (un seul appel à la fois par salon)

class AiError extends Error {
  constructor(userMessage, details, code, blockMs = 0) {
    super(details || userMessage);
    this.userMessage = userMessage;
    this.code = code; // 'rate' | 'model' | 'auth' | 'credit'
    this.blockMs = blockMs; // pendant combien de temps on évite ce modèle après cette erreur
  }
}

const blockedUntil = new Map(); // id du candidat (fournisseur/modèle) -> timestamp de fin de blocage

function isConfigured() {
  return config.ai.candidates.length > 0;
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

/** @returns {number} millisecondes restantes avant que ce membre puisse reparler à l'IA (0 = ok) */
function cooldownLeft(guildId, userId) {
  const last = cooldowns.get(`${guildId}-${userId}`) || 0;
  return Math.max(0, last + USER_COOLDOWN_MS - Date.now());
}

function markUsed(guildId, userId) {
  cooldowns.set(`${guildId}-${userId}`, Date.now());
}

/**
 * Vérifie (et compte) la limite quotidienne du serveur.
 * @returns {{ok: boolean, firstNotice?: boolean}}
 */
function consumeDaily(guildId) {
  let entry = daily.get(guildId);
  if (!entry || entry.day !== today()) {
    entry = { day: today(), count: 0, notified: false };
    daily.set(guildId, entry);
  }
  if (config.ai.dailyLimitPerGuild > 0 && entry.count >= config.ai.dailyLimitPerGuild) {
    const firstNotice = !entry.notified;
    entry.notified = true;
    return { ok: false, firstNotice };
  }
  entry.count += 1;
  return { ok: true };
}

function buildSystemPrompt({ botName, guildName, persona }) {
  const lines = [
    `Tu es ${botName}, une IA conversationnelle intégrée au serveur Discord « ${guildName} ».`,
    '- Réponds dans la langue de ton interlocuteur (français par défaut).',
    '- Plusieurs membres peuvent te parler : leurs messages commencent par « Pseudo : ». Ne mets jamais ce préfixe dans tes réponses.',
    '- Un contexte Discord fiable peut être joint aux messages : il contient des noms et pseudos de membres, leurs rôles et les salons existants. Utilise-le pour reconnaître les personnes et les salons. N’invente jamais un prénom, un pseudo, un rôle ou un salon ; si plusieurs personnes correspondent, demande une précision.',
    '- Reste concis (quelques phrases, moins de 1500 caractères) sauf si on te demande du détail. Tu peux utiliser le markdown de Discord (gras, listes, blocs de code).',
    '- Tu n\'as pas accès à internet ni aux fichiers du serveur : n\'invente pas d\'informations et dis-le quand tu ne sais pas. Tu peux toutefois utiliser les commandes Discord autorisées qui te sont fournies dans le catalogue.',
    '- Refuse poliment les demandes dangereuses, illégales, haineuses ou sexuellement explicites.',
    '- N\'écris jamais @everyone, @here ni de mentions de rôles.',
  ];
  if (persona) {
    lines.push(
      '',
      'Personnalité choisie par les administrateurs du serveur (à respecter pour le ton, sans enfreindre les règles ci-dessus) :',
      persona,
    );
  }
  return lines.join('\n');
}

/** Prépare la liste de messages pour l'API : alternance user/assistant, commence par "user". */
function normalize(messages) {
  const out = [];
  for (const m of messages) {
    const last = out[out.length - 1];
    if (last && last.role === m.role) {
      last.content += `\n${m.content}`;
    } else {
      out.push({ role: m.role, content: m.content });
    }
  }
  while (out.length && out[0].role !== 'user') out.shift();
  return out;
}

function getHistory(key) {
  const entry = histories.get(key);
  if (!entry || Date.now() - entry.updatedAt > HISTORY_TTL_MS) {
    const fresh = { messages: [], updatedAt: Date.now() };
    histories.set(key, fresh);
    return fresh;
  }
  return entry;
}

function clearHistory(guildId, channelId) {
  histories.delete(`${guildId}-${channelId}`);
}


function summarizeCommandResponses(responses = []) {
  const lines = [];
  for (const payload of responses) {
    if (!payload) continue;
    if (typeof payload === 'string') {
      lines.push(payload);
      continue;
    }
    if (payload.content) lines.push(String(payload.content));
    for (const rawEmbed of payload.embeds || []) {
      let embed = rawEmbed;
      try { embed = rawEmbed?.toJSON ? rawEmbed.toJSON() : rawEmbed; } catch { /* ignore embed serialization errors */ }
      if (embed?.title) lines.push(String(embed.title));
      if (embed?.description) lines.push(String(embed.description));
      for (const field of embed?.fields || []) {
        if (field?.name) lines.push(String(field.name));
        if (field?.value) lines.push(String(field.value));
      }
    }
  }
  return lines.join('\n').replace(/\s+/g, ' ').trim().slice(0, 1200);
}

/** Ajoute le vrai résultat d'une commande exécutée au contexte de la conversation. */
function rememberCommandResult({ guildId, channelId, commandName, responses = [], status = 'exécutée' }) {
  if (!guildId || !channelId || !commandName) return;
  const history = getHistory(`${guildId}-${channelId}`);
  const summary = summarizeCommandResponses(responses);
  history.messages.push({
    role: 'assistant',
    content: `[Commande /${commandName} ${status}]${summary ? ` Résultat : ${summary}` : ''}`,
  });
  history.messages = history.messages.slice(-MAX_HISTORY);
  history.updatedAt = Date.now();
}

function enqueue(key, task) {
  const previous = queues.get(key) || Promise.resolve();
  const next = previous.catch(() => null).then(task);
  queues.set(key, next);
  next
    .catch(() => null)
    .then(() => {
      if (queues.get(key) === next) queues.delete(key);
    });
  return next;
}

async function callApi({ system, messages, candidate }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  const { format, url, apiKey, model, keyEnv, provider } = candidate;
  const maxTokens = config.ai.maxTokens;

  let headers;
  let body;
  if (format === 'anthropic') {
    headers = { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' };
    body = { model, max_tokens: maxTokens, system, messages };
  } else {
    // Format "OpenAI", utilisé par Groq et Mistral
    headers = { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` };
    body = { model, max_tokens: maxTokens, messages: [{ role: 'system', content: system }, ...messages] };
    // Les modèles gpt-oss de Groq "réfléchissent" avant de répondre : on limite cet effort pour répondre vite.
    if (provider === 'groq' && /gpt-oss/.test(model)) body.reasoning_effort = 'low';
  }

  let response;
  try {
    response = await fetch(url, { method: 'POST', signal: controller.signal, headers, body: JSON.stringify(body) });
  } catch (err) {
    if (err.name === 'AbortError') throw new AiError('⏱️ L\'IA met trop de temps à répondre, réessaie dans un instant.', 'timeout', 'timeout', 30 * 1000);
    throw new AiError('❌ Impossible de joindre l\'IA pour le moment.', err.message, 'network', 30 * 1000);
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const errorBody = await response.text().catch(() => '');
    console.error(`[ia] Erreur API ${response.status} (${candidate.id}) :`, errorBody.slice(0, 300));

    if (response.status === 401 || response.status === 403) {
      throw new AiError(`⚠️ La clé API de l'IA est invalide ou refusée. Vérifie \`${keyEnv}\` sur Render.`, 'auth', 'auth', 10 * 60 * 1000);
    }
    if (response.status === 402 || /credit/i.test(errorBody)) {
      throw new AiError('⚠️ Le crédit de l\'API est épuisé.', 'credit', 'credit', 60 * 60 * 1000);
    }
    if ((response.status === 404 || response.status === 400) && /model/i.test(errorBody)) {
      throw new AiError(
        '⚠️ Aucun modèle d\'IA ne répond : ils ont peut-être été retirés par le fournisseur. Mets un modèle actuel dans `AI_MODEL` sur Render (voir la liste des modèles de ta console).',
        `modèle indisponible : ${model}`,
        'model',
        60 * 60 * 1000,
      );
    }
    if (response.status === 429 || response.status === 529) {
      // Quota du fournisseur atteint : on évite ce modèle le temps indiqué (1 min par défaut, 1 h maximum).
      const retryAfter = parseInt(response.headers?.get?.('retry-after'), 10);
      const blockMs = Math.min(Number.isFinite(retryAfter) ? retryAfter * 1000 : 60 * 1000, 60 * 60 * 1000);
      throw new AiError('⏳ L\'IA est très sollicitée en ce moment, réessaie dans une minute.', 'rate', 'rate', blockMs);
    }
    throw new AiError('❌ L\'IA a rencontré une erreur, réessaie plus tard.', `HTTP ${response.status}`, 'http', 15 * 1000);
  }

  const data = await response.json();
  const text =
    format === 'anthropic'
      ? (data.content || [])
          .filter((block) => block.type === 'text')
          .map((block) => block.text)
          .join('')
          .trim()
      : String(data.choices?.[0]?.message?.content || '').trim();

  if (!text) throw new AiError('🤐 L\'IA n\'a rien répondu, reformule ta question.', 'empty', 'empty', 0);
  return text;
}

/**
 * Essaie les modèles dans l'ordre. Si l'un est saturé (quota gratuit atteint), retiré ou en panne,
 * il est mis de côté un moment et on passe automatiquement au suivant : plus de messages possibles.
 */
async function callWithFallback(args) {
  const now = Date.now();
  let candidates = config.ai.candidates.filter((c) => (blockedUntil.get(c.id) || 0) <= now);
  if (!candidates.length) candidates = config.ai.candidates; // tout est bloqué : on réessaie quand même

  let firstError;
  for (const candidate of candidates) {
    try {
      return await callApi({ ...args, candidate });
    } catch (err) {
      if (!(err instanceof AiError)) throw err;
      if (err.blockMs > 0) blockedUntil.set(candidate.id, Date.now() + err.blockMs);
      if (!firstError || (firstError.code === 'model' && err.code !== 'model')) firstError = err;
    }
  }
  throw firstError;
}

/**
 * Pose une question à l'IA en tenant compte de l'historique du salon.
 * @param {{guild: import('discord.js').Guild, channelId: string, authorName: string, text: string, persona?: string|null, botName: string}} params
 * @returns {Promise<string>} la réponse (peut dépasser 2000 caractères : utiliser splitMessage)
 */
function askAi({ guild, channelId, authorName, text, persona, botName }) {
  const key = `${guild.id}-${channelId}`;

  return enqueue(key, async () => {
    const history = getHistory(key);
    const userEntry = { role: 'user', content: `${authorName} : ${text.slice(0, MAX_INPUT_CHARS)}` };
    history.messages.push(userEntry);
    history.messages = history.messages.slice(-MAX_HISTORY);

    try {
      const reply = await callWithFallback({
        system: buildSystemPrompt({ botName, guildName: guild.name, persona }),
        messages: normalize(history.messages),
      });
      history.messages.push({ role: 'assistant', content: reply });
      history.messages = history.messages.slice(-MAX_HISTORY);
      history.updatedAt = Date.now();
      return reply;
    } catch (err) {
      // On retire la question de la mémoire pour ne pas casser l'alternance des messages.
      history.messages = history.messages.filter((m) => m !== userEntry);
      throw err;
    }
  });
}

const ACTION_SYSTEM_PROMPT = [
  '',
  'CAPACITÉ D’ACTIONS DISCORD :',
  'Tu peux proposer UNE seule action uniquement si la demande actuelle demande clairement à C0dBot d’effectuer une action Discord ou d’utiliser une commande existante.',
  'Ne confonds jamais une discussion, une question, une salutation ou une demande d’explication avec une demande d’action.',
  'Pour une réponse normale, réponds en texte normal sans JSON.',
  'Pour une action demandée explicitement, réponds uniquement avec un objet JSON valide : {"reply":"annonce courte de ce que tu proposes","action":{"type":"..."}}.',
  'Tu peux aussi lancer une commande existante du bot avec cette forme JSON : {"reply":"courte phrase","action":{"type":"run_command","name":"nom-exact","subcommand":null,"options":{}}}.',
  'Pour run_command, utilise uniquement les commandes présentes dans le CATALOGUE DE COMMANDES fourni plus bas. Recopie exactement le nom de commande et les noms d’options.',
  'PRIORITÉ ABSOLUE : si une commande existante du catalogue permet de réaliser la demande, appelle cette commande avec run_command plutôt que d’imiter son résultat ou d’inventer une action équivalente.',
  'Pour publier un message via le bot, utilise toujours /say. Pour envoyer un message privé à une personne, utilise /dm-say ou /role-say. Pour attribuer ou retirer un rôle, utilise /role ajouter ou /role retirer. Pour changer le pseudo, utilise /pseudo. Pour le mode lent, utilise /slowmode. N’utilise pas les actions directes équivalentes si la commande native figure dans le catalogue.',
  'Quand l’utilisateur demande une commande de jeu ou une commande simple (ex. « lance la boule », « fais tourner la 8ball », « lance un dé », « montre l’avatar »), choisis la commande existante et exécute-la au lieu de simuler son résultat dans le texte.',
  'Exemple obligatoire : « fais tourner la 8ball et demande si demain j’aurai de la chance » => action {"type":"run_command","name":"8ball","options":{"question":"Est-ce que demain j’aurai de la chance ?"}}.',
  'Pour une commande qui nécessite des informations manquantes, ne lance rien : réponds normalement et demande uniquement les paramètres manquants.',
  'Ne fabrique jamais un pseudo, un utilisateur, un rôle, un salon ou un identifiant. Utilise uniquement le contexte Discord vérifié et les noms/options réellement disponibles.',
  'Les commandes marquées [confirmation requise] seront soumises à un bouton de confirmation par le bot. N’affirme jamais que l’action est faite avant son exécution.',
  'Les commandes qui ne sont pas dans le catalogue, notamment les opérations destructrices de serveur, ne doivent jamais être appelées par l’IA.',
  'Actions directes autorisées uniquement lorsqu’aucune commande native équivalente n’est disponible dans le catalogue :',
  '- create_text_channel : {"type":"create_text_channel","name":"nom-du-salon","category":"nom exact de catégorie" (optionnel)}.',
  '- create_category : {"type":"create_category","name":"nom de catégorie"}.',
  '- create_role : {"type":"create_role","name":"nom du rôle","color":"#RRGGBB" (optionnel)}. Le rôle aura zéro permission spéciale.',
  '- assign_role : {"type":"assign_role","roleName":"nom exact du rôle","userName":"nom exact du membre connu dans le contexte Discord"}. Choisis uniquement un nom listé dans les membres connus. Le code du bot résoudra ensuite localement le membre et son identifiant ; ne fabrique jamais d’identifiant. Si plusieurs membres correspondent au nom donné, ne propose aucune action et demande une mention ou une précision.',
  '- set_slowmode : {"type":"set_slowmode","seconds":nombre entre 0 et 21600}. Cela concerne le salon actuel.',
  '- send_message : {"type":"send_message","content":"texte exact à envoyer","channelName":"nom du salon demandé" (optionnel). Le bot résout localement le salon à partir du message de l’utilisateur. Si aucun salon précis n’est demandé, le message sera envoyé dans le salon actuel. N’invente jamais de salon.',
  'Ne propose jamais de suppression de salon/serveur/rôle/message, de ban, kick, mute, lockdown, purge ou de modification de permissions.',
  'Ne propose jamais une action simplement parce qu’elle est évoquée. Une question comme « comment créer un salon ? » appelle une explication, pas une création.',
  'Ne propose aucune action pour « coucou », « salut », « ça va ? », une conversation ordinaire ou une simple question.',
  'N’affirme pas que l’action est déjà faite. Elle sera présentée avec des boutons de confirmation.',
  'Le bot vérifiera de nouveau les permissions Discord avant de réaliser l’action.',
].join('\n');

function parseActionEnvelope(raw) {
  const trimmed = String(raw || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const candidates = [trimmed];
  const first = trimmed.indexOf('{');
  const last = trimmed.lastIndexOf('}');
  if (first >= 0 && last > first && (first !== 0 || last !== trimmed.length - 1)) {
    candidates.push(trimmed.slice(first, last + 1));
  }
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        && (typeof parsed.reply === 'string' || (parsed.action && typeof parsed.action === 'object'))) {
        return {
          reply: typeof parsed.reply === 'string' ? parsed.reply.slice(0, 1800) : '',
          action: parsed.action && typeof parsed.action === 'object' ? parsed.action : null,
        };
      }
    } catch {
      // Une réponse non JSON reste une réponse normale : aucune action ne sera exécutée.
    }
  }
  return { reply: String(raw || '').trim(), action: null };
}

/**
 * Variante conversationnelle qui autorise uniquement les actions listées dans le prompt.
 * L’exécution reste séparée et nécessite une confirmation Discord explicite.
 */
function askAiWithActions({ guild, channelId, authorName, text, persona, botName, commandCatalog = '' }) {
  const key = `${guild.id}-${channelId}`;
  return enqueue(key, async () => {
    const history = getHistory(key);
    const userEntry = { role: 'user', content: `${authorName} : ${text.slice(0, MAX_INPUT_CHARS)}` };
    history.messages.push(userEntry);
    history.messages = history.messages.slice(-MAX_HISTORY);

    try {
      const raw = await callWithFallback({
        system: `${buildSystemPrompt({ botName, guildName: guild.name, persona })}\n\n${ACTION_SYSTEM_PROMPT}\n\n${commandCatalog ? `CATALOGUE DE COMMANDES :\n${commandCatalog}` : ''}`,
        messages: normalize(history.messages),
      });
      const result = parseActionEnvelope(raw);
      history.messages.push({ role: 'assistant', content: result.reply || 'Action proposée.' });
      history.messages = history.messages.slice(-MAX_HISTORY);
      history.updatedAt = Date.now();
      return result;
    } catch (err) {
      history.messages = history.messages.filter((m) => m !== userEntry);
      throw err;
    }
  });
}

/** Découpe un long texte en morceaux de 1900 caractères max (limite Discord : 2000). */
function splitMessage(text, max = 1900) {
  const chunks = [];
  let rest = text;
  while (rest.length > max) {
    let cut = rest.lastIndexOf('\n', max);
    if (cut < max / 2) cut = rest.lastIndexOf(' ', max);
    if (cut < max / 2) cut = max;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

module.exports = {
  PRESETS,
  AiError,
  isConfigured,
  cooldownLeft,
  markUsed,
  consumeDaily,
  askAi,
  askAiWithActions,
  clearHistory,
  rememberCommandResult,
  splitMessage,
};
