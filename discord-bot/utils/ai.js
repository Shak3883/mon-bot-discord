// utils/ai.js
// Tout ce qui concerne l'IA conversationnelle du bot :
//  - appel à l'API d'IA (Groq, Mistral ou Anthropic, voir config.js) via fetch (aucune dépendance en plus),
//  - mémoire de la conversation (par salon, en RAM, effacée après 1h d'inactivité),
//  - protections anti-abus (délai entre deux messages, limite par jour et par serveur).

const config = require('../config');

const MAX_HISTORY = 20; // nombre de messages gardés en mémoire par salon
const HISTORY_TTL_MS = 60 * 60 * 1000; // la mémoire d'un salon est oubliée après 1h sans message
const USER_COOLDOWN_MS = 4000; // délai minimum entre deux messages d'un même membre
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
  constructor(userMessage, details, code) {
    super(details || userMessage);
    this.userMessage = userMessage;
    this.code = code; // 'model' = modèle introuvable / retiré
  }
}

let activeModel = null; // dernier modèle qui a fonctionné

function isConfigured() {
  return Boolean(config.ai.apiKey);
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
  if (entry.count >= config.ai.dailyLimitPerGuild) {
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
    '- Reste concis (quelques phrases, moins de 1500 caractères) sauf si on te demande du détail. Tu peux utiliser le markdown de Discord (gras, listes, blocs de code).',
    '- Tu n\'as pas accès à internet ni aux fichiers du serveur : n\'invente pas d\'informations et dis-le quand tu ne sais pas.',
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

async function callApi({ system, messages, model }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  const { format, url, apiKey, maxTokens } = config.ai;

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
    if (config.ai.provider === 'groq' && /gpt-oss/.test(model)) body.reasoning_effort = 'low';
  }

  let response;
  try {
    response = await fetch(url, { method: 'POST', signal: controller.signal, headers, body: JSON.stringify(body) });
  } catch (err) {
    if (err.name === 'AbortError') throw new AiError('⏱️ L\'IA met trop de temps à répondre, réessaie dans un instant.');
    throw new AiError('❌ Impossible de joindre l\'IA pour le moment.', err.message);
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const errorBody = await response.text().catch(() => '');
    console.error(`[ia] Erreur API ${response.status} :`, errorBody.slice(0, 300));
    if (response.status === 401 || response.status === 403) {
      throw new AiError(`⚠️ La clé API de l'IA est invalide ou refusée. Vérifie \`${config.ai.keyEnv}\` sur Render.`);
    }
    if (response.status === 402 || /credit/i.test(errorBody)) {
      throw new AiError('⚠️ Le crédit de l\'API est épuisé.');
    }
    if ((response.status === 404 || response.status === 400) && /model/i.test(errorBody)) {
      throw new AiError(
        '⚠️ Aucun modèle d\'IA ne répond : ils ont peut-être été retirés par le fournisseur. Mets un modèle actuel dans `AI_MODEL` sur Render (voir la liste des modèles de ta console).',
        `modèle indisponible : ${model}`,
        'model',
      );
    }
    if (response.status === 429 || response.status === 529) {
      throw new AiError('⏳ L\'IA est très sollicitée en ce moment, réessaie dans quelques secondes.');
    }
    throw new AiError('❌ L\'IA a rencontré une erreur, réessaie plus tard.');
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

  if (!text) throw new AiError('🤐 L\'IA n\'a rien répondu, reformule ta question.');
  return text;
}

/** Essaie le modèle qui marche, puis les suivants de la liste si l'un d'eux a été retiré. */
async function callWithFallback(args) {
  const models = config.ai.models;
  const start = Math.max(0, models.indexOf(activeModel));
  let lastError;

  for (let i = 0; i < models.length; i++) {
    const model = models[(start + i) % models.length];
    try {
      const text = await callApi({ ...args, model });
      activeModel = model;
      return text;
    } catch (err) {
      if (err instanceof AiError && err.code === 'model') {
        console.error(`[ia] Modèle indisponible : ${model}`);
        lastError = err;
        continue;
      }
      throw err;
    }
  }
  throw lastError;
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
  clearHistory,
  splitMessage,
};
