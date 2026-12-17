// utils/aiCommandRunner.js
// Relie le langage naturel de C0dBot aux VRAIES commandes déjà présentes dans /commands.
// Les commandes sont exécutées via leur méthode execute() : leur logique existante reste la source de vérité.

const CONFIRM_COMMANDS = new Set([
  'say', 'dm-say', 'role-say', 'sondage', 'suggestion', 'annonce', 'embed', 'patchnotes',
  'ticket-setup', 'role', 'role-temp', 'slowmode', 'lock', 'unlock', 'warn', 'mute', 'unmute',
  'pay', 'rappel', 'giveaway', 'roles-reaction', 'pseudo',
]);

// Commandes interdites à l'IA : actions trop destructrices ou configuration complète du serveur.
const BLOCKED_COMMANDS = new Set([
  'ban', 'kick', 'tempban', 'purge', 'lockdown', 'delete-all', 'setup-serveur', 'config', 'gerer-serv', 'ia',
  'sauvegarde', 'restaurer', 'automod', 'verification', 'vocal-temporaire',
]);

const ALLOWED_COMMANDS = new Set([
  '8ball', 'blague', 'pileouface', 'de', 'calin', 'gifle', 'avatar', 'serverinfo', 'userinfo',
  'rank', 'classement', 'daily', 'balance', 'boutique', 'pay', 'meme', 'jeu', 'ping', 'rappel',
  'suggestion', 'sondage', 'say', 'dm-say', 'role-say', 'annonce', 'embed', 'patchnotes',
  'ticket-setup', 'roles-reaction', 'role', 'role-temp', 'slowmode', 'lock', 'unlock', 'warn',
  'warnings', 'mute', 'unmute', 'giveaway', 'quiz', 'devine-le-nombre', 'help', 'pseudo', 'resume', 'recherche-web',
]);

const ALLOWED_SUBCOMMANDS = {
  role: new Set(['ajouter', 'retirer']),
  boutique: new Set(['voir', 'acheter']),
  giveaway: new Set(['start']),
};

const COMMAND_ALIASES = {
  'boule': '8ball',
  'boule-magique': '8ball',
  '8-ball': '8ball',
  'pile-ou-face': 'pileouface',
  'coinflip': 'pileouface',
  'lance-un-de': 'de',
  'lancer-un-de': 'de',
  'dm': 'dm-say',
  'dm-say': 'dm-say',
  'recherche': 'recherche-web',
  'recherche-internet': 'recherche-web',
  'recherche-web': 'recherche-web',
};

const OPTION_TYPES = {
  3: 'texte',
  4: 'entier',
  5: 'oui/non',
  6: 'membre',
  7: 'salon',
  8: 'rôle',
  9: 'membre/rôle',
  10: 'nombre',
};

function normalizeName(value) {
  return String(value || '')
    .toLocaleLowerCase('fr')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function commandData(command) {
  return command?.data?.toJSON?.() || null;
}

function commandIsAllowed(name) {
  return ALLOWED_COMMANDS.has(name) && !BLOCKED_COMMANDS.has(name);
}

function hasDefaultPermission(data, member) {
  const required = data?.default_member_permissions;
  if (!required || required === '0') return true;
  try {
    return Boolean(member?.permissions?.has(BigInt(required)));
  } catch {
    return false;
  }
}

// Niveau d'accès IA calculé automatiquement depuis la position du rôle le plus élevé.
// On ignore @everyone et les rôles gérés par des intégrations/bots pour éviter de fausser le classement.
function getAiRoleLevel(member, guild) {
  if (!member || !guild) return 0;
  if (member.id === guild.ownerId) return 4;

  const rankedRoles = [...guild.roles.cache.values()]
    .filter((role) => role.id !== guild.id && !role.managed)
    .sort((a, b) => b.position - a.position);

  if (!rankedRoles.length) return 0;
  const highestMemberRole = member.roles?.highest;
  if (!highestMemberRole || highestMemberRole.id === guild.id) return 0;

  const index = rankedRoles.findIndex((role) => role.id === highestMemberRole.id);
  if (index < 0) return 0;

  // Le haut de la hiérarchie débloque progressivement davantage de commandes.
  const percentile = 1 - (index / Math.max(1, rankedRoles.length));
  if (percentile >= 0.75) return 3;
  if (percentile >= 0.50) return 2;
  if (percentile >= 0.25) return 1;
  return 0;
}

// Niveau minimal requis pour proposer une commande à l'IA.
// Les commandes dangereuses restent bloquées, même pour les rôles les plus hauts.
const COMMAND_ROLE_LEVEL = {
  // Niveau 0 : commandes simples, jeux et informations.
  '8ball': 0, blague: 0, pileouface: 0, de: 0, calin: 0, gifle: 0,
  avatar: 0, serverinfo: 0, userinfo: 0, rank: 0, classement: 0,
  daily: 0, balance: 0, boutique: 0, meme: 0, jeu: 0, ping: 0,
  help: 0, quiz: 0, 'devine-le-nombre': 0, resume: 0,

  // Niveau 1 : interactions et demandes simples au serveur.
  suggestion: 1, sondage: 1, rappel: 1, 'recherche-web': 1,

  // Niveau 2 : publications et gestion légère.
  say: 2, annonce: 2, embed: 2, patchnotes: 2,
  pseudo: 2, 'roles-reaction': 2,

  // Niveau 3 : actions sensibles ou ciblées.
  'dm-say': 3, 'role-say': 3, role: 3, 'role-temp': 3,
  slowmode: 3, lock: 3, unlock: 3, warn: 3, warnings: 3,
  mute: 3, unmute: 3, giveaway: 3, 'ticket-setup': 3, pay: 3,
};

function hasRoleLevelForCommand(name, member, guild) {
  const requiredLevel = COMMAND_ROLE_LEVEL[name] ?? 0;
  return getAiRoleLevel(member, guild) >= requiredLevel;
}

function describeOptions(options = []) {
  // Format compact (chaque caractère compte sur un quota gratuit) : nom*:type = obligatoire, nom?:type = facultatif.
  return options
    .filter((option) => option.type !== 1 && option.type !== 2)
    .map((option) => {
      const type = OPTION_TYPES[option.type] || 'valeur';
      const choices = Array.isArray(option.choices) && option.choices.length
        ? ` {${option.choices.map((choice) => String(choice.value)).join('|')}}`
        : '';
      // La description n'est utile que pour les valeurs libres (durée, texte, nombre) : pour un membre, un rôle ou
      // un salon, le nom de l'option suffit.
      const description = [3, 4, 10].includes(option.type) && !choices ? String(option.description || '').slice(0, 38) : '';
      return `${option.name}${option.required ? '*' : '?'}:${type}${choices}${description ? ` (${description})` : ''}`;
    })
    .join(', ');
}

function needsConfirmation(name, subcommand, options = {}) {
  if (name === 'boutique' && subcommand === 'voir') return false;
  if (name === 'boutique' && subcommand === 'acheter') return true;
  if (name === 'warnings') return options.effacer === true;
  if (name === 'giveaway' && subcommand !== 'start') return false;
  return CONFIRM_COMMANDS.has(name);
}

function buildCommandCatalog(client, member) {
  const lines = [];
  for (const name of ALLOWED_COMMANDS) {
    if (BLOCKED_COMMANDS.has(name)) continue;
    const command = client?.commands?.get(name);
    const data = commandData(command);
    if (!data || !hasDefaultPermission(data, member) || !hasRoleLevelForCommand(name, member, member?.guild)) continue;

    const options = Array.isArray(data.options) ? data.options : [];
    const subcommands = options.filter((option) => option.type === 1);
    const hasSubcommands = subcommands.length > 0;

    if (hasSubcommands) {
      for (const sub of subcommands) {
        if (ALLOWED_SUBCOMMANDS[name] && !ALLOWED_SUBCOMMANDS[name].has(sub.name)) continue;
        const details = describeOptions(sub.options || []);
        const confirm = needsConfirmation(name, sub.name, {}) ? ' [confirmation requise]' : '';
        
        lines.push(`/${name} ${sub.name}${details ? ` ${details}` : ''}${confirm}. ${String(sub.description || data.description || '').slice(0, 60)}`);
      }
    } else {
      const details = describeOptions(options);
      const confirm = name === 'warnings'
        ? ' [confirmation si effacer=true]'
        : (needsConfirmation(name, null, {}) ? ' [confirmation requise]' : '');
      lines.push(`/${name}${details ? ` ${details}` : ''}${confirm}. ${String(data.description || '').slice(0, 60)}`);
    }
  }

  const aliases = [
    'Synonymes : « boule (magique) » => /8ball ; « pile ou face » => /pileouface ; « lance un dé » => /de ; « infos membre/serveur » => /userinfo, /serverinfo ;',
    '« DM / écris en privé à ... » => /dm-say ; « poste/envoie dans #salon » => /say ; « crée un sondage » => /sondage ; « change le pseudo » => /pseudo ; « donne/retire le rôle » => /role ajouter|retirer ; « rôle temporaire » => /role-temp ; « cherche sur Internet / fais une recherche Web » => /recherche-web.',
  ].join(' ');

  const roleLevel = getAiRoleLevel(member, member?.guild);
  const levels = [
    'Niveau IA 1/4 : commandes simples.',
    'Niveau IA 2/4 : interactions et demandes au serveur.',
    'Niveau IA 3/4 : publications et gestion légère.',
    'Niveau IA 4/4 : actions sensibles et ciblées.',
  ];
  return `PUISSANCE SELON LE RÔLE DISCORD : ${levels[roleLevel]} Le niveau est calculé automatiquement avec la position du rôle le plus élevé du membre.\n${aliases}\nNotation : nom*:type = obligatoire, nom?:type = facultatif ; membre/salon/rôle = nom exact, pseudo ou mention. Commandes disponibles (n’utilise que celles-ci) :\n${lines.join('\n')}`;
}

function getDefinitions(data, subcommand) {
  const rootOptions = Array.isArray(data.options) ? data.options : [];
  const subcommands = rootOptions.filter((option) => option.type === 1);
  if (!subcommands.length) {
    if (subcommand) throw new Error(`/${data.name} ne possède pas de sous-commande.`);
    return rootOptions;
  }
  if (!subcommand) throw new Error(`Il manque la sous-commande de /${data.name}.`);
  const selected = subcommands.find((option) => option.name === subcommand);
  if (!selected || (ALLOWED_SUBCOMMANDS[data.name] && !ALLOWED_SUBCOMMANDS[data.name].has(subcommand))) {
    throw new Error(`La sous-commande /${data.name} ${subcommand} n’est pas disponible pour l’IA.`);
  }
  return selected.options || [];
}

function mentionId(value, type) {
  const raw = String(value || '').trim();
  const patterns = {
    user: /^<@!?(\d{17,20})>$/,
    role: /^<@&(\d{17,20})>$/,
    channel: /^<#(\d{17,20})>$/,
  };
  const match = raw.match(patterns[type]);
  if (match) return match[1];
  if (/^\d{17,20}$/.test(raw)) return raw;
  return null;
}

async function resolveUser(guild, rawValue) {
  if (rawValue && typeof rawValue === 'object' && rawValue.id) return rawValue;
  const query = String(rawValue || '').trim();
  if (!query) throw new Error('Il me manque le membre à sélectionner.');
  const id = mentionId(query, 'user') || (guild.members.cache.has(query) ? query : null);
  if (id) {
    const member = await guild.members.fetch(id).catch(() => null);
    if (!member) throw new Error(`Je ne trouve pas le membre avec l’identifiant ${id} sur ce serveur.`);
    return member.user;
  }

  let members = [...guild.members.cache.values()];
  // Recherche aussi côté Discord pour détecter les membres qui ne sont pas en cache.
  if (typeof guild.members.fetch === 'function') {
    const fetched = await guild.members.fetch({ query, limit: 10 }).catch(() => null);
    if (fetched) {
      const merged = new Map(members.map((member) => [member.id, member]));
      for (const member of fetched.values()) merged.set(member.id, member);
      members = [...merged.values()];
    }
  }
  const normalizedQuery = normalizeName(query);
  const nameParts = (value) => normalizeName(value).split(' ').filter((part) => part.length >= 2);
  const exactMatch = (member) => {
    const candidates = [member.displayName, member.user.username, member.user.globalName, member.user.tag]
      .filter(Boolean)
      .map(normalizeName);
    return candidates.includes(normalizedQuery);
  };
  let matches = members.filter(exactMatch);

  // Autorise un prénom seul uniquement s'il désigne un seul membre du serveur.
  // En cas d'homonymes, la suite ci-dessous demande une mention pour éviter une erreur.
  if (matches.length === 0 && normalizedQuery.split(' ').length === 1) {
    matches = members.filter((member) =>
      [member.displayName, member.user.username, member.user.globalName]
        .filter(Boolean)
        .some((name) => nameParts(name).includes(normalizedQuery)),
    );
  }

  if (matches.length === 0) {
    throw new Error(`Je ne trouve pas « ${query} » parmi les membres de ce serveur. Donne son pseudo exact ou mentionne-le.`);
  }
  if (matches.length > 1) {
    const names = matches.slice(0, 5).map((member) => `**${member.displayName}** (\`${member.user.username}\`)`).join(', ');
    throw new Error(`Plusieurs membres correspondent à « ${query} » : ${names}. Mentionne la bonne personne pour éviter une erreur.`);
  }
  return matches[0].user;
}

async function resolveRole(guild, rawValue) {
  if (rawValue && typeof rawValue === 'object' && rawValue.id) return rawValue;
  const query = String(rawValue || '').trim();
  if (!query) throw new Error('Il me manque le rôle à sélectionner.');
  const id = mentionId(query, 'role') || (guild.roles.cache.has(query) ? query : null);
  if (id) {
    const role = await guild.roles.fetch(id).catch(() => null);
    if (!role) throw new Error(`Je ne trouve pas le rôle ${id}.`);
    return role;
  }
  const normalized = normalizeName(query.replace(/^@/, ''));
  const matches = [...guild.roles.cache.values()].filter((role) => normalizeName(role.name) === normalized);
  if (matches.length === 0) throw new Error(`Je ne trouve pas le rôle « ${query} » sur ce serveur.`);
  if (matches.length > 1) throw new Error(`Plusieurs rôles correspondent à « ${query} ». Précise le nom exact.`);
  return matches[0];
}

async function resolveChannel(guild, rawValue) {
  if (rawValue && typeof rawValue === 'object' && rawValue.id) return rawValue;
  const query = String(rawValue || '').trim();
  if (!query) return null;
  const id = mentionId(query, 'channel') || (guild.channels.cache.has(query) ? query : null);
  if (id) {
    const channel = await guild.channels.fetch(id).catch(() => null);
    if (!channel || channel.guildId !== guild.id) throw new Error(`Je ne trouve pas le salon ${id} sur ce serveur.`);
    return channel;
  }
  const normalized = normalizeName(query.replace(/^#/, ''));
  const matches = [...guild.channels.cache.values()].filter((channel) => channel.guildId === guild.id && normalizeName(channel.name) === normalized);
  if (matches.length === 0) throw new Error(`Je ne trouve pas le salon « ${query} ». Utilise son nom exact ou mentionne-le avec #.`);
  if (matches.length > 1) throw new Error(`Plusieurs salons correspondent à « ${query} ». Mentionne le bon salon avec #.`);
  return matches[0];
}

async function convertValue(definition, rawValue, guild) {
  if (rawValue === undefined || rawValue === null || rawValue === '') return undefined;
  switch (definition.type) {
    case 3: {
      const value = String(rawValue);
      if (definition.min_length !== undefined && value.length < definition.min_length) throw new Error(`${definition.name} doit contenir au moins ${definition.min_length} caractère(s).`);
      if (definition.max_length !== undefined && value.length > definition.max_length) throw new Error(`${definition.name} est trop long (maximum ${definition.max_length} caractères).`);
      if (Array.isArray(definition.choices) && definition.choices.length && !definition.choices.some((choice) => String(choice.value) === value)) {
        throw new Error(`La valeur de ${definition.name} doit être l’un de : ${definition.choices.map((choice) => choice.value).join(', ')}.`);
      }
      return value;
    }
    case 4: {
      const value = Number(rawValue);
      if (!Number.isInteger(value)) throw new Error(`La valeur « ${definition.name} » doit être un nombre entier.`);
      if (definition.min_value !== undefined && value < definition.min_value) throw new Error(`${definition.name} doit être au moins ${definition.min_value}.`);
      if (definition.max_value !== undefined && value > definition.max_value) throw new Error(`${definition.name} doit être au maximum ${definition.max_value}.`);
      return value;
    }
    case 5:
      if (typeof rawValue === 'boolean') return rawValue;
      if (/^(true|oui|yes|1)$/i.test(String(rawValue))) return true;
      if (/^(false|non|no|0)$/i.test(String(rawValue))) return false;
      throw new Error(`La valeur « ${definition.name} » doit être oui ou non.`);
    case 6:
      return resolveUser(guild, rawValue);
    case 7:
      return resolveChannel(guild, rawValue);
    case 8:
      return resolveRole(guild, rawValue);
    case 9: {
      const value = String(rawValue);
      if (/^<@&\d{17,20}>$/.test(value)) return resolveRole(guild, value);
      try { return await resolveUser(guild, value); } catch (userError) {
        try { return await resolveRole(guild, value); } catch { throw userError; }
      }
    }
    case 10: {
      const value = Number(rawValue);
      if (!Number.isFinite(value)) throw new Error(`La valeur « ${definition.name} » doit être un nombre.`);
      return value;
    }
    default:
      throw new Error(`Le type d’option « ${definition.name} » n’est pas pris en charge par l’IA.`);
  }
}

function serializeResolvedOptions(definitions, resolved) {
  const result = {};
  for (const definition of definitions) {
    const value = resolved[definition.name];
    if (value === undefined || value === null) continue;
    if ([6, 7, 8, 9].includes(definition.type)) result[definition.name] = value.id;
    else result[definition.name] = value;
  }
  return result;
}

async function prepareCommand({ client, guild, member, action }) {
  const requestedName = normalizeName(String(action?.name || '').replace(/^\/+/, '')).replace(/\s+/g, '-');
  const name = COMMAND_ALIASES[requestedName] || requestedName;
  if (!commandIsAllowed(name)) throw new Error(`La commande /${name || '?'} n’est pas autorisée à être exécutée par l’IA.`);
  const command = client.commands.get(name);
  const data = commandData(command);
  if (!command || !data) throw new Error(`La commande /${name} est introuvable dans le bot.`);
  if (!hasDefaultPermission(data, member)) {
    throw new Error(`Tu n’as pas les permissions nécessaires pour utiliser /${name}.`);
  }
  if (!hasRoleLevelForCommand(name, member, guild)) {
    const requiredLevel = COMMAND_ROLE_LEVEL[name] ?? 0;
    throw new Error(`Cette commande est trop puissante pour ton rôle actuel. Il faut atteindre le niveau de rôle IA ${requiredLevel + 1}/4 (plus ton rôle est haut dans la liste Discord, plus tu débloques de commandes).`);
  }

  const subcommand = action.subcommand ? String(action.subcommand).toLowerCase() : null;
  const definitions = getDefinitions(data, subcommand);
  const supplied = action.options && typeof action.options === 'object' && !Array.isArray(action.options) ? action.options : {};
  const allowedNames = new Set(definitions.map((definition) => definition.name));
  const unknown = Object.keys(supplied).filter((key) => !allowedNames.has(key));
  if (unknown.length) throw new Error(`Option(s) inconnue(s) pour /${name} : ${unknown.join(', ')}.`);

  const resolved = {};
  const missing = [];
  for (const definition of definitions) {
    const raw = supplied[definition.name];
    if (raw === undefined || raw === null || raw === '') {
      if (definition.required) missing.push(definition.name);
      continue;
    }
    resolved[definition.name] = await convertValue(definition, raw, guild);
  }
  if (missing.length) {
    throw new Error(`Pour exécuter /${name}${subcommand ? ` ${subcommand}` : ''}, il me manque : **${missing.join(', ')}**. Demande à l’utilisateur de préciser ces informations avant d’exécuter la commande.`);
  }

  return {
    name,
    subcommand,
    command,
    data,
    definitions,
    resolvedOptions: resolved,
    serializedOptions: serializeResolvedOptions(definitions, resolved),
  };
}

function createOptionResolver(prepared, guild, client) {
  const values = prepared.resolvedOptions;
  return {
    getSubcommand: () => prepared.subcommand,
    getString: (name) => values[name] ?? null,
    getInteger: (name) => values[name] ?? null,
    getNumber: (name) => values[name] ?? null,
    getBoolean: (name) => values[name] ?? null,
    getUser: (name) => values[name] ?? null,
    getRole: (name) => values[name] ?? null,
    getChannel: (name) => values[name] ?? null,
    getMember: (name) => values[name] ?? null,
    getMentionable: (name) => values[name] ?? null,
  };
}

function cleanResponsePayload(payload) {
  const result = typeof payload === 'string' ? { content: payload } : { ...(payload || {}) };
  delete result.ephemeral;
  delete result.fetchReply;
  if (!result.allowedMentions) result.allowedMentions = { parse: [] };
  return result;
}

async function executePreparedCommand({ prepared, client, guild, user, member, channel, channelId }) {
  const responses = [];
  let deferred = false;
  let replied = false;
  const options = createOptionResolver(prepared, guild, client);
  const syntheticInteraction = {
    id: `${Date.now()}${Math.floor(Math.random() * 100000)}`,
    createdTimestamp: Date.now(),
    commandName: prepared.name,
    isAiAction: true,
    isVoiceChat: Boolean(channel?.isVoiceBased?.()),
    user,
    member,
    guild,
    guildId: guild.id,
    channel,
    channelId: channelId || channel.id,
    client,
    options,
    memberPermissions: member?.permissions,
    appPermissions: channel?.permissionsFor?.(guild.members.me || client.user) || null,
    deferred: false,
    replied: false,
    inGuild: () => Boolean(guild),
    isChatInputCommand: () => true,
    deferReply: async () => { deferred = true; syntheticInteraction.deferred = true; return null; },
    reply: async (payload) => {
      responses.push(cleanResponsePayload(payload));
      replied = true;
      syntheticInteraction.replied = true;
      return null;
    },
    editReply: async (payload) => {
      const clean = cleanResponsePayload(payload);
      if (deferred && responses.length) responses[responses.length - 1] = clean;
      else responses.push(clean);
      syntheticInteraction.replied = true;
      return null;
    },
    followUp: async (payload) => {
      responses.push(cleanResponsePayload(payload));
      return null;
    },
    update: async (payload) => {
      responses.push(cleanResponsePayload(payload));
      return null;
    },
    showModal: async () => { throw new Error('Cette commande ouvre un formulaire Discord et ne peut pas être lancée directement par l’IA. Utilise la commande slash correspondante.'); },
  };

  await prepared.command.execute(syntheticInteraction);
  return { responses, replied, deferred };
}

async function executeCommand({ client, guild, user, member, channel, action }) {
  if (!guild || !user || !channel) throw new Error('Une commande IA doit être lancée depuis un serveur Discord.');
  const actor = member || await guild.members.fetch(user.id).catch(() => null);
  if (!actor) throw new Error('Je n’arrive pas à vérifier ton membre sur ce serveur.');
  const prepared = await prepareCommand({ client, guild, member: actor, action });
  const result = await executePreparedCommand({
    prepared,
    client,
    guild,
    user,
    member: actor,
    channel,
    channelId: channel.id,
  });
  return { ...result, prepared };
}

function formatCommandSummary(prepared) {
  const pairs = Object.entries(prepared.serializedOptions).map(([name, value]) => {
    let display = value;
    const resolved = prepared.resolvedOptions[name];
    if (resolved?.tag) display = resolved.tag;
    else if (resolved?.username) display = resolved.username;
    else if (resolved?.name) display = resolved.name;
    if (typeof display === 'string' && display.length > 150) display = `${display.slice(0, 147)}…`;
    return `• **${name} :** ${String(display)}`;
  });
  return `Exécuter **/${prepared.name}${prepared.subcommand ? ` ${prepared.subcommand}` : ''}**${pairs.length ? `\n${pairs.join('\n')}` : ''}`;
}

function isConfirmationRequired(action) {
  const options = action?.options || {};
  return needsConfirmation(String(action?.name || '').toLowerCase(), action?.subcommand || null, options);
}

async function executeAndSend({ client, guild, user, member, channel, action, replyToMessage = null }) {
  const result = await executeCommand({ client, guild, user, member, channel, action });
  const responses = result.responses.length ? result.responses : [{ content: `✅ La commande /${result.prepared.name} a été exécutée.` }];
  for (const payload of responses) {
    if (replyToMessage) await replyToMessage.reply(payload);
    else await channel.send(payload);
  }
  return result;
}

module.exports = {
  buildCommandCatalog,
  prepareCommand,
  executeCommand,
  executeAndSend,
  formatCommandSummary,
  isConfirmationRequired,
};
