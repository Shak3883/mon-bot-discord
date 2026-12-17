// utils/backup.js
// Sauvegarde et restauration de la STRUCTURE d'un serveur : rôles, catégories, salons, permissions
// et réglages du bot. La sauvegarde est un fichier JSON que tu gardes (le disque de Render est
// effacé à chaque redéploiement, ton fichier non).
//
// La restauration est « additive » : elle ne supprime JAMAIS rien. Elle crée ce qui manque (même nom
// de rôle / même nom de salon dans la même catégorie) et saute ce qui existe déjà.
// Les permissions faisant référence à des rôles sont enregistrées par NOM de rôle, car les identifiants
// changent quand on recrée un rôle.

const { ChannelType } = require('discord.js');
const { getSettings, updateSettings, DEFAULTS } = require('./settingsStore');

const BACKUP_TYPE = 'c0dbot-sauvegarde';
const BACKUP_VERSION = 1;
const MAX_ROLES = 250;
const MAX_CHANNELS = 500;
const MAX_NAME = 100;

const TEXT_FAMILY = new Set([ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum]);
const VOICE_FAMILY = new Set([ChannelType.GuildVoice, ChannelType.GuildStageVoice]);
const SUPPORTED_TYPES = new Set([...TEXT_FAMILY, ...VOICE_FAMILY, ChannelType.GuildCategory]);
// Si le type d'origine n'est pas possible sur ce serveur (ex. annonces sans mode Communauté), on se rabat sur celui-ci.
const FALLBACK_TYPE = {
  [ChannelType.GuildAnnouncement]: ChannelType.GuildText,
  [ChannelType.GuildForum]: ChannelType.GuildText,
  [ChannelType.GuildStageVoice]: ChannelType.GuildVoice,
};

// Réglages du bot qui contiennent un identifiant de salon, de catégorie ou de rôle.
const CHANNEL_SETTINGS = [
  'welcomeChannelId', 'leaveChannelId', 'modLogChannelId', 'honeypotChannelId', 'suggestionsChannelId',
  'bugsChannelId', 'aiChannelId', 'tempVoiceTriggerId', 'ticketCategoryId',
];
const ROLE_SETTINGS = ['ticketStaffRoleId'];

const sameFamily = (a, b) => a === b || (TEXT_FAMILY.has(a) && TEXT_FAMILY.has(b)) || (VOICE_FAMILY.has(a) && VOICE_FAMILY.has(b));

// ───────────── Sauvegarde ─────────────

function channelRef(guild, id) {
  const channel = id && guild.channels.cache.get(id);
  if (!channel) return null;
  return { $channel: channel.name, $parent: channel.parent?.name ?? null, $type: channel.type };
}

function exportSettings(guild) {
  const saved = { ...getSettings(guild.id) };
  for (const key of CHANNEL_SETTINGS) saved[key] = channelRef(guild, saved[key]);
  for (const key of ROLE_SETTINGS) {
    const role = saved[key] && guild.roles.cache.get(saved[key]);
    saved[key] = role ? { $role: role.name } : null;
  }
  saved.shopRoles = (saved.shopRoles || [])
    .map((item) => {
      const role = guild.roles.cache.get(item.roleId);
      return role ? { role: role.name, price: item.price } : null;
    })
    .filter(Boolean);
  return saved;
}

function buildBackup(guild) {
  const everyoneId = guild.id;
  const roleName = (id) => (id === everyoneId ? '@everyone' : guild.roles.cache.get(id)?.name ?? null);

  const roles = [...guild.roles.cache.values()]
    .filter((role) => role.id !== everyoneId && !role.managed)
    .sort((a, b) => b.position - a.position) // du plus haut au plus bas
    .map((role) => ({
      name: role.name,
      color: role.color,
      hoist: role.hoist,
      mentionable: role.mentionable,
      permissions: role.permissions.bitfield.toString(),
    }));

  const serializeOverwrites = (channel) =>
    [...channel.permissionOverwrites.cache.values()]
      .map((overwrite) => {
        const base = { allow: overwrite.allow.bitfield.toString(), deny: overwrite.deny.bitfield.toString() };
        if (overwrite.type === 0) {
          const name = roleName(overwrite.id);
          return name ? { type: 'role', role: name, ...base } : null;
        }
        return { type: 'member', id: overwrite.id, ...base };
      })
      .filter(Boolean);

  const position = (channel) => channel.rawPosition ?? channel.position ?? 0;
  const all = [...guild.channels.cache.values()].filter((channel) => !channel.isThread() && SUPPORTED_TYPES.has(channel.type));
  const categories = all.filter((c) => c.type === ChannelType.GuildCategory).sort((a, b) => position(a) - position(b));
  const categoryOrder = new Map(categories.map((c, index) => [c.id, index]));
  const others = all
    .filter((c) => c.type !== ChannelType.GuildCategory)
    .sort((a, b) => (categoryOrder.get(a.parentId) ?? -1) - (categoryOrder.get(b.parentId) ?? -1) || position(a) - position(b));

  const serialize = (channel) => ({
    name: channel.name,
    type: channel.type,
    parent: channel.parent?.name ?? null,
    topic: channel.topic ?? null,
    nsfw: Boolean(channel.nsfw),
    rateLimitPerUser: channel.rateLimitPerUser ?? 0,
    bitrate: channel.bitrate ?? null,
    userLimit: channel.userLimit ?? 0,
    overwrites: serializeOverwrites(channel),
  });

  return {
    type: BACKUP_TYPE,
    version: BACKUP_VERSION,
    createdAt: new Date().toISOString(),
    guild: { id: guild.id, name: guild.name },
    roles,
    channels: [...categories, ...others].map(serialize),
    settings: exportSettings(guild),
  };
}

// ───────────── Vérification d'un fichier ─────────────

function validateBackup(data) {
  if (!data || data.type !== BACKUP_TYPE) throw new Error('Ce fichier n\'est pas une sauvegarde de ce bot.');
  if (data.version !== BACKUP_VERSION) throw new Error(`Version de sauvegarde non supportée (${data.version}).`);
  if (!Array.isArray(data.roles) || !Array.isArray(data.channels)) throw new Error('Sauvegarde incomplète ou abîmée.');
  if (data.roles.length > MAX_ROLES) throw new Error(`Trop de rôles (${MAX_ROLES} maximum).`);
  if (data.channels.length > MAX_CHANNELS) throw new Error(`Trop de salons (${MAX_CHANNELS} maximum).`);

  const validName = (name) => typeof name === 'string' && name.length > 0 && name.length <= MAX_NAME;
  for (const role of data.roles) {
    if (!validName(role?.name)) throw new Error('Un rôle de la sauvegarde a un nom invalide.');
  }
  for (const channel of data.channels) {
    if (!validName(channel?.name) || !SUPPORTED_TYPES.has(channel.type)) {
      throw new Error('Un salon de la sauvegarde a un nom ou un type invalide.');
    }
  }
  return data;
}

// ───────────── Correspondance avec l'existant ─────────────

const findRole = (guild, name) => guild.roles.cache.find((role) => role.name === name && !role.managed);
const findCategory = (guild, name) =>
  guild.channels.cache.find((channel) => channel.type === ChannelType.GuildCategory && channel.name === name);
const findChannel = (guild, entry, parentId) =>
  guild.channels.cache.find(
    (channel) =>
      channel.type !== ChannelType.GuildCategory &&
      sameFamily(channel.type, entry.type) &&
      channel.name === entry.name &&
      (channel.parentId ?? null) === (parentId ?? null),
  );

/** Ce que la restauration créerait (sans rien toucher). */
function summarizeBackup(guild, data) {
  const missingRoles = data.roles.filter((role) => !findRole(guild, role.name)).length;
  let missingCategories = 0;
  let missingChannels = 0;
  for (const entry of data.channels) {
    if (entry.type === ChannelType.GuildCategory) {
      if (!findCategory(guild, entry.name)) missingCategories++;
    } else {
      const parent = entry.parent ? findCategory(guild, entry.parent) : null;
      // Si la catégorie manque, le salon manquera forcément aussi.
      if ((entry.parent && !parent) || !findChannel(guild, entry, parent?.id)) missingChannels++;
    }
  }
  return {
    roles: data.roles.length, missingRoles,
    categories: data.channels.filter((c) => c.type === ChannelType.GuildCategory).length, missingCategories,
    channels: data.channels.filter((c) => c.type !== ChannelType.GuildCategory).length, missingChannels,
  };
}

// ───────────── Restauration ─────────────

async function resolveOverwrites(guild, entries, roleMap) {
  const out = [];
  for (const entry of entries || []) {
    try {
      if (entry.type === 'role') {
        const role = entry.role === '@everyone' ? guild.roles.everyone : roleMap.get(entry.role) || findRole(guild, entry.role);
        if (role) out.push({ id: role.id, type: 0, allow: BigInt(entry.allow), deny: BigInt(entry.deny) });
      } else if (entry.type === 'member' && /^\d{15,25}$/.test(String(entry.id))) {
        const member = guild.members.cache.get(entry.id) || (await guild.members.fetch(entry.id).catch(() => null));
        if (member) out.push({ id: member.id, type: 1, allow: BigInt(entry.allow), deny: BigInt(entry.deny) });
      }
    } catch {
      // Permission illisible : on l'ignore plutôt que d'échouer pour tout le salon.
    }
  }
  return out;
}

function creationOptions(entry, type, parentId, permissionOverwrites) {
  const options = { name: entry.name, type, permissionOverwrites, reason: 'Restauration depuis une sauvegarde' };
  if (parentId) options.parent = parentId;
  if (TEXT_FAMILY.has(type)) {
    if (typeof entry.topic === 'string' && entry.topic) options.topic = entry.topic.slice(0, 1024);
    if (entry.nsfw) options.nsfw = true;
    if (type !== ChannelType.GuildForum && entry.rateLimitPerUser) options.rateLimitPerUser = Math.min(21600, Math.max(0, Number(entry.rateLimitPerUser) || 0));
  } else if (VOICE_FAMILY.has(type)) {
    if (entry.userLimit) options.userLimit = Math.min(99, Math.max(0, Number(entry.userLimit) || 0));
    if (entry.bitrate && Number(entry.bitrate) <= 96000) options.bitrate = Number(entry.bitrate);
  }
  return options;
}

async function createChannel(guild, entry, parentId, overwrites) {
  try {
    return await guild.channels.create(creationOptions(entry, entry.type, parentId, overwrites));
  } catch (error) {
    const fallback = FALLBACK_TYPE[entry.type];
    if (fallback === undefined) throw error; // attention : le type « texte » vaut 0, donc ne pas tester « !fallback »
    return guild.channels.create(creationOptions(entry, fallback, parentId, overwrites));
  }
}

function importSettings(guild, saved) {
  const patch = {};
  const findByRef = (ref) => {
    if (!ref?.$channel) return null;
    const candidates = guild.channels.cache.filter((c) => c.name === ref.$channel && sameFamily(c.type, ref.$type));
    return candidates.find((c) => (c.parent?.name ?? null) === (ref.$parent ?? null)) || candidates.first() || null;
  };

  for (const key of Object.keys(DEFAULTS)) {
    if (!(key in saved)) continue;
    if (CHANNEL_SETTINGS.includes(key)) {
      const channel = findByRef(saved[key]);
      if (channel) patch[key] = channel.id;
    } else if (ROLE_SETTINGS.includes(key)) {
      const role = saved[key]?.$role && findRole(guild, saved[key].$role);
      if (role) patch[key] = role.id;
    } else if (key === 'shopRoles') {
      patch.shopRoles = (saved.shopRoles || [])
        .map((item) => {
          const role = findRole(guild, item.role);
          return role ? { roleId: role.id, price: item.price } : null;
        })
        .filter(Boolean);
    } else {
      patch[key] = saved[key];
    }
  }
  if (Object.keys(patch).length) updateSettings(guild.id, patch);
  return Object.keys(patch).length;
}

/**
 * Recrée ce qui manque. Ne supprime rien.
 * @returns {Promise<{rolesCreated:number, rolesSkipped:number, categoriesCreated:number, channelsCreated:number, channelsSkipped:number, settingsRestored:number, errors:string[]}>}
 */
async function restoreBackup(guild, data, { restoreSettings = true } = {}) {
  const report = {
    rolesCreated: 0, rolesSkipped: 0, categoriesCreated: 0, channelsCreated: 0, channelsSkipped: 0,
    settingsRestored: 0, errors: [],
  };
  const roleMap = new Map();

  // 1) Rôles, du plus haut au plus bas : les nouveaux rôles se placent sous les précédents.
  for (const entry of data.roles) {
    const existing = findRole(guild, entry.name);
    if (existing) {
      roleMap.set(entry.name, existing);
      report.rolesSkipped++;
      continue;
    }
    try {
      const role = await guild.roles.create({
        name: entry.name,
        color: Number(entry.color) || 0,
        hoist: Boolean(entry.hoist),
        mentionable: Boolean(entry.mentionable),
        permissions: BigInt(entry.permissions),
        reason: 'Restauration depuis une sauvegarde',
      });
      roleMap.set(entry.name, role);
      report.rolesCreated++;
    } catch (err) {
      report.errors.push(`Rôle « ${entry.name} » : ${err.message}`);
    }
  }

  // 2) Catégories, puis 3) salons (la sauvegarde les range déjà dans cet ordre).
  const categoryMap = new Map();
  for (const entry of data.channels.filter((c) => c.type === ChannelType.GuildCategory)) {
    const existing = findCategory(guild, entry.name);
    if (existing) {
      categoryMap.set(entry.name, existing);
      report.channelsSkipped++;
      continue;
    }
    try {
      const overwrites = await resolveOverwrites(guild, entry.overwrites, roleMap);
      const category = await createChannel(guild, entry, null, overwrites);
      categoryMap.set(entry.name, category);
      report.categoriesCreated++;
    } catch (err) {
      report.errors.push(`Catégorie « ${entry.name} » : ${err.message}`);
    }
  }

  for (const entry of data.channels.filter((c) => c.type !== ChannelType.GuildCategory)) {
    const parent = entry.parent ? categoryMap.get(entry.parent) || findCategory(guild, entry.parent) : null;
    if (findChannel(guild, entry, parent?.id)) {
      report.channelsSkipped++;
      continue;
    }
    try {
      const overwrites = await resolveOverwrites(guild, entry.overwrites, roleMap);
      await createChannel(guild, entry, parent?.id, overwrites);
      report.channelsCreated++;
    } catch (err) {
      report.errors.push(`Salon « ${entry.name} » : ${err.message}`);
    }
  }

  // 4) Réglages du bot (salon de bienvenue, logs...) : les identifiants sont retrouvés grâce aux noms.
  if (restoreSettings && data.settings && typeof data.settings === 'object') {
    try {
      report.settingsRestored = importSettings(guild, data.settings);
    } catch (err) {
      report.errors.push(`Réglages du bot : ${err.message}`);
    }
  }
  return report;
}

module.exports = { buildBackup, validateBackup, summarizeBackup, restoreBackup, BACKUP_TYPE };
