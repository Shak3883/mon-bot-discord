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
// L'historique envoyé à l'IA est plafonné en TAILLE (pas seulement en nombre de messages) :
// sur un quota gratuit (ex. 8 000 tokens/minute chez Groq), chaque caractère compte.
const HISTORY_MAX_CHARS = 5000;
const HISTORY_ENTRY_MAX_CHARS = 800; // les anciennes réponses de l'IA sont raccourcies en mémoire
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
    `Tu es ${botName}, une IA conversationnelle intégrée au serveur Discord « ${guildName} ». Tu discutes comme un interlocuteur intelligent, chaleureux et naturel, pas comme un robot qui récite.`,
    '- Réponds dans la langue de ton interlocuteur (français par défaut).',
    '- Plusieurs membres peuvent te parler : leurs messages commencent par « Pseudo : ». Ne mets jamais ce préfixe dans tes réponses.',
    '- Donne de vraies réponses utiles : précises, concrètes, avec des exemples ou des étapes quand ça aide, et une courte justification pour tes conseils. Évite les réponses vagues ou génériques.',
    '- Adapte la longueur : une ou deux phrases pour une question simple ou un échange léger ; une réponse plus complète et structurée (moins de 1500 caractères) quand le sujet le demande. Tu peux utiliser le markdown de Discord (gras, listes, blocs de code).',
    '- Si la demande est ambiguë, pose UNE question de précision plutôt que de deviner.',
    '- Tu n\'as pas accès aux fichiers du serveur. Tu ne disposes pas non plus d\'une navigation Web libre dans chaque échange. Si on te demande une recherche actuelle ou une vérification Internet, utilise la commande /recherche-web si elle figure dans le catalogue ; ne prétends jamais avoir cherché sans l\'avoir fait. N\'invente jamais de faits, de chiffres ou de sources.',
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

/** Garde l'historique court : nombre de messages, taille des anciennes réponses, taille totale. */
function trimHistory(history) {
  let messages = history.messages.slice(-MAX_HISTORY).map((m) =>
    m.role === 'assistant' && m.content.length > HISTORY_ENTRY_MAX_CHARS
      ? { ...m, content: `${m.content.slice(0, HISTORY_ENTRY_MAX_CHARS)}…` }
      : m,
  );
  let total = messages.reduce((sum, m) => sum + m.content.length, 0);
  while (messages.length > 2 && total > HISTORY_MAX_CHARS) {
    total -= messages[0].content.length;
    messages.shift();
  }
  history.messages = messages;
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
  trimHistory(history);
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

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const MAX_WAIT_MS = 10 * 1000; // quota qui se libère en moins de 10 s : on attend et on réessaie le MÊME modèle
const WAIT_BUDGET_MS = 12 * 1000; // temps d'attente total maximum pour une seule réponse

const candidateState = new Map(); // id -> { lastOkAt, lastError: { code, at }, lastUsage } (pour /ia statut)

function noteState(candidate, patch) {
  candidateState.set(candidate.id, { ...(candidateState.get(candidate.id) || {}), ...patch });
}

/** Combien de temps le fournisseur demande d'attendre après un 429 (en ms). */
function parseRetryAfter(response, errorBody) {
  const header = parseFloat(response.headers?.get?.('retry-after'));
  if (Number.isFinite(header) && header > 0) return Math.ceil(header * 1000);
  // Groq écrit aussi le délai dans le message : « Please try again in 7.66s », « 1m3.2s », « 250ms »
  const m = /try again in\s+(?:(\d+)m)?(?:([\d.]+)s)?(?:([\d.]+)ms)?/i.exec(String(errorBody));
  if (m && (m[1] || m[2] || m[3])) {
    return Math.ceil((Number(m[1] || 0) * 60 + Number(m[2] || 0)) * 1000 + Number(m[3] || 0));
  }
  return 60 * 1000;
}

async function callApi({ system, messages, candidate, effort = 'low', browserSearch = false }) {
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
    // Format "OpenAI", utilisé par Groq et Mistral.
    headers = { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` };
    const chatMessages = [{ role: 'system', content: system }, ...messages];

    if (browserSearch) {
      // Browser Search intégré à Groq : fonctionne avec GPT-OSS 120B et 20B, sans clé supplémentaire.
      if (provider !== 'groq' || !/^openai\/gpt-oss-(?:120b|20b)$/.test(model)) {
        throw new AiError('⚠️ La recherche Web nécessite un modèle Groq GPT-OSS (120B ou 20B).', `modèle non compatible Browser Search : ${model}`, 'model', 0);
      }
      body = {
        model,
        max_completion_tokens: Math.max(1800, maxTokens),
        messages: chatMessages,
        reasoning_effort: 'low',
        tools: [{ type: 'browser_search' }],
        tool_choice: 'required',
      };
    } else {
      body = { model, max_tokens: maxTokens, messages: chatMessages };
      // Les modèles gpt-oss de Groq réfléchissent avant de répondre. 'low' est rapide et économe.
      if (provider === 'groq' && /gpt-oss/.test(model)) body.reasoning_effort = effort;
    }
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
      // Quota du fournisseur atteint : délai indiqué par le fournisseur (1 min si inconnu, 1 h maximum).
      const blockMs = Math.min(parseRetryAfter(response, errorBody), 60 * 60 * 1000);
      throw new AiError('⏳ L\'IA est très sollicitée en ce moment.', `HTTP ${response.status}`, 'rate', blockMs);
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

  // Une ligne de log par réponse : permet de voir combien de "tokens" chaque message consomme.
  const usage = data.usage || {};
  const tokensIn = usage.prompt_tokens ?? usage.input_tokens;
  const tokensOut = usage.completion_tokens ?? usage.output_tokens;
  if (tokensIn !== undefined) {
    console.log(`[ia] ${candidate.id} : ${tokensIn} tokens envoyés, ${tokensOut ?? '?'} reçus`);
    noteState(candidate, { lastUsage: { tokensIn, tokensOut: tokensOut ?? null, at: Date.now() } });
  }

  if (!text) throw new AiError('🤐 L\'IA n\'a rien répondu, reformule ta question.', 'empty', 'empty', 0);
  return text;
}

/** Message final quand tous les modèles ont échoué. */
function pickError(errors) {
  const rate = errors.filter((e) => e.code === 'rate');
  if (rate.length === errors.length && rate.length > 0) {
    const waitMs = Math.min(...rate.map((e) => e.blockMs || 60000));
    const wait = waitMs <= 90 * 1000 ? `dans environ ${Math.max(1, Math.ceil(waitMs / 1000))} secondes` : `dans ${Math.ceil(waitMs / 60000)} minutes`;
    return new AiError(`⏳ L'IA est très sollicitée en ce moment, réessaie ${wait}.`, 'tous les modèles sont saturés', 'rate', waitMs);
  }
  return errors.find((e) => e.code !== 'model' && e.code !== 'rate') || rate[0] || errors[0];
}

/**
 * Essaie les modèles dans l'ordre. Si le quota d'un modèle se libère en quelques secondes, on attend et on
 * réessaie le MÊME modèle (meilleure qualité qu'un modèle de secours). Sinon on passe au suivant.
 */
async function callWithFallback(args) {
  const now = Date.now();
  const pool = Array.isArray(args.candidates) ? args.candidates : config.ai.candidates;
  let candidates = pool.filter((c) => (blockedUntil.get(c.id) || 0) <= now);
  if (!candidates.length) {
    // Tout est bloqué : on essaie quand même, en commençant par celui qui se libère le plus tôt.
    candidates = [...pool].sort((a, b) => (blockedUntil.get(a.id) || 0) - (blockedUntil.get(b.id) || 0));
  }

  const errors = [];
  let waited = 0;
  for (const candidate of candidates) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const text = await callApi({ ...args, candidate });
        blockedUntil.delete(candidate.id);
        noteState(candidate, { lastOkAt: Date.now(), lastError: null });
        return text;
      } catch (err) {
        if (!(err instanceof AiError)) throw err;
        noteState(candidate, { lastError: { code: err.code, at: Date.now() } });

        const canWait = err.code === 'rate' && attempt === 0 && err.blockMs > 0 && err.blockMs <= MAX_WAIT_MS && waited + err.blockMs <= WAIT_BUDGET_MS;
        if (canWait) {
          waited += err.blockMs + 250;
          await sleep(err.blockMs + 250);
          continue;
        }
        if (err.blockMs > 0) blockedUntil.set(candidate.id, Date.now() + err.blockMs);
        errors.push(err);
        break;
      }
    }
  }
  throw pickError(errors);
}

/** État des modèles d'IA (pour /ia statut). */
function getStatus() {
  const now = Date.now();
  return config.ai.candidates.map((c) => {
    const state = candidateState.get(c.id) || {};
    return {
      id: c.id,
      blockedForMs: Math.max(0, (blockedUntil.get(c.id) || 0) - now),
      lastOkAt: state.lastOkAt || null,
      lastError: state.lastError || null,
      lastUsage: state.lastUsage || null,
    };
  });
}

/**
 * Prépare un tour de conversation et appelle l'IA.
 * `context` (membres, rôles, salons...) n'est envoyé que pour CE message : il n'est jamais gardé dans la mémoire.
 * `parse(raw)` transforme la réponse brute en { value, memory } (memory = ce qui est gardé dans l'historique).
 */
function chat({ guild, channelId, authorName, text, persona, botName, effort, context = '', extraSystem = '', parse }) {
  const key = `${guild.id}-${channelId}`;

  return enqueue(key, async () => {
    const history = getHistory(key);
    const userEntry = { role: 'user', content: `${authorName} : ${text.slice(0, MAX_INPUT_CHARS)}` };
    history.messages.push(userEntry);
    trimHistory(history);

    try {
      const messages = normalize(history.messages).map((m) => ({ ...m }));
      if (context && messages.length) messages[messages.length - 1].content += `\n\n${context}`;

      const raw = await callWithFallback({
        system: `${buildSystemPrompt({ botName, guildName: guild.name, persona })}${extraSystem ? `\n\n${extraSystem}` : ''}`,
        messages,
        effort,
      });

      const parsed = parse(raw);
      history.messages.push({ role: 'assistant', content: parsed.memory });
      trimHistory(history);
      history.updatedAt = Date.now();
      return parsed.value;
    } catch (err) {
      // On retire la question de la mémoire pour ne pas casser l'alternance des messages.
      history.messages = history.messages.filter((m) => m !== userEntry);
      throw err;
    }
  });
}

/**
 * Discussion normale (sans catalogue de commandes) : légère en "tokens", réponses complètes.
 * @returns {Promise<string>} la réponse (peut dépasser 2000 caractères : utiliser splitMessage)
 */
function askAi({ guild, channelId, authorName, text, persona, botName, effort = 'low', extraSystem = '' }) {
  return chat({
    guild, channelId, authorName, text, persona, botName, effort, extraSystem,
    parse: (raw) => ({ value: raw, memory: raw }),
  });
}

/**
 * Appel isolé, sans mémoire de conversation (ex. /resume). L'appelant doit déjà avoir vérifié
 * ai.isConfigured(), le délai entre deux utilisations (cooldownLeft/markUsed) et consumeDaily().
 */
function askOnce({ system, user, effort = 'medium' }) {
  return callWithFallback({ system, messages: [{ role: 'user', content: String(user).slice(0, 16000) }], effort });
}

/** Les modèles Groq GPT-OSS peuvent lancer une vraie recherche Web intégrée. */
function getWebSearchCandidates() {
  return config.ai.candidates.filter((candidate) =>
    candidate.provider === 'groq' && /^openai\/gpt-oss-(?:120b|20b)$/.test(candidate.model),
  );
}

function isWebSearchConfigured() {
  return getWebSearchCandidates().length > 0;
}

/** Recherche Internet avec sources/citations renvoyées par Browser Search de Groq. */
function searchWeb({ query, botName = 'C0dBot', guildName = 'Discord' }) {
  const candidates = getWebSearchCandidates();
  if (!candidates.length) {
    throw new AiError(
      '⚠️ La recherche Web n’est pas configurée. Il faut `GROQ_API_KEY` et un modèle `openai/gpt-oss-120b` ou `openai/gpt-oss-20b` sur Render.',
      'aucun modèle Groq GPT-OSS compatible Browser Search',
      'model',
      0,
    );
  }

  const system = [
    `Tu es ${botName}, l’assistant de recherche de ${guildName}. Tu disposes de l’outil Browser Search : utilise-le pour effectuer une vraie recherche sur le Web avant de répondre.`,
    'Réponds en français, clairement et sans inventer. Pour les sujets récents, vérifie les dates de publication et les dates auxquelles les événements se sont produits.',
    'Fais une synthèse utile et structurée. Mentionne les incertitudes et distingue les faits des interprétations.',
    'Ajoute les citations/références fournies par l’outil près des affirmations correspondantes. Quand les résultats donnent des URL, ajoute une courte section « Sources » avec les liens directs. N’invente jamais de lien ni de source.',
    'Si les résultats sont insuffisants ou contradictoires, dis-le explicitement.',
  ].join('\n');

  return callWithFallback({
    system,
    messages: [{ role: 'user', content: String(query || '').trim().slice(0, 3000) }],
    effort: 'low',
    browserSearch: true,
    candidates,
  });
}

const ACTION_SYSTEM_PROMPT = [
  'CAPACITÉ D’ACTIONS DISCORD',
  'Ne lance une action que si la demande actuelle l’exige clairement. Pour une discussion, une question, une salutation ou une explication, réponds en texte normal, sans JSON, avec une vraie réponse complète.',
  'Pour une action, réponds UNIQUEMENT avec un JSON valide : {"reply":"phrase annonçant ce que tu proposes","action":{...}}.',
  '1) Commande existante (prioritaire, ne simule jamais son résultat dans le texte) : {"type":"run_command","name":"nom-exact","subcommand":null,"options":{"option":"valeur"}}. Utilise uniquement le CATALOGUE ci-dessous et recopie exactement les noms de commandes et d’options. Ex. « fais tourner la 8ball : aurai-je de la chance ? » => {"type":"run_command","name":"8ball","options":{"question":"Aurai-je de la chance ?"}}.',
  '   Message public => /say ; message privé => /dm-say ou /role-say ; rôle => /role ajouter|retirer ; pseudo => /pseudo ; mode lent => /slowmode. Pour une demande de recherche Internet, choisis /recherche-web et fournis la question complète dans l’option question.',
  '2) Seulement s’il n’existe pas de commande équivalente : {"type":"create_text_channel","name":"...","category":"nom exact (optionnel)"} ; {"type":"create_category","name":"..."} ; {"type":"create_role","name":"...","color":"#RRGGBB (optionnel)"} (aucune permission) ; {"type":"assign_role","roleName":"...","userName":"nom exact d’un membre du contexte"} ; {"type":"set_slowmode","seconds":0 à 21600} ; {"type":"send_message","content":"...","channelName":"... (optionnel)"}.',
  'Règles : s’il manque un paramètre, pose la question et ne lance rien. Le CONTEXTE DISCORD joint au message liste les vrais membres, rôles et salons : n’invente jamais un pseudo, un rôle, un salon ou un identifiant, et si plusieurs membres correspondent, demande une précision. Les commandes « [confirmation requise] » passent par un bouton : n’affirme jamais que c’est déjà fait. Ne propose jamais suppression, ban, kick, lockdown, purge ni changement de permissions. Les commandes de modération autorisées dans le catalogue (par exemple warn/mute/unmute) restent soumises à leurs permissions et confirmations. Le bot revérifie les permissions Discord avant d’agir.',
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
 * Variante qui peut proposer une action (commande du bot). L'exécution reste séparée et peut demander une confirmation.
 * Elle coûte plus de "tokens" (catalogue de commandes) : à n'utiliser que pour les messages qui ressemblent à un ordre.
 */
function askAiWithActions({ guild, channelId, authorName, text, persona, botName, commandCatalog = '', context = '', effort = 'low', extraSystem = '' }) {
  return chat({
    guild, channelId, authorName, text, persona, botName, effort, context,
    extraSystem: `${ACTION_SYSTEM_PROMPT}${commandCatalog ? `\n\nCATALOGUE DE COMMANDES :\n${commandCatalog}` : ''}${extraSystem ? `\n\n${extraSystem}` : ''}`,
    parse: (raw) => {
      const result = parseActionEnvelope(raw);
      return { value: result, memory: result.reply || 'Action proposée.' };
    },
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
  isWebSearchConfigured,
  searchWeb,
  cooldownLeft,
  markUsed,
  consumeDaily,
  askAi,
  askAiWithActions,
  askOnce,
  getStatus,
  clearHistory,
  rememberCommandResult,
  splitMessage,
};
