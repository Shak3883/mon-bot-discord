// utils/tempVoice.js
// Salons vocaux temporaires : quand quelqu'un rejoint le salon « ➕ Créer ton vocal », le bot lui crée un
// vocal à son nom, l'y déplace, et supprime ce vocal dès qu'il est vide.

const { ChannelType, PermissionFlagsBits } = require('discord.js');
const { getSettings } = require('./settingsStore');

const PREFIX = '🎧 ';
const MAX_TEMP_PER_GUILD = 25;
const CREATE_COOLDOWN_MS = 5000;

const tracked = new Set(); // salons temporaires créés depuis le démarrage du bot
const lastCreate = new Map(); // "guildId-userId" -> timestamp (anti-abus)

/** Un salon temporaire = un vocal créé par le bot (suivi en mémoire, ou reconnu à son préfixe après un redémarrage). */
function isTempChannel(channel, settings) {
  if (!channel || channel.type !== ChannelType.GuildVoice) return false;
  if (channel.id === settings.tempVoiceTriggerId) return false;
  if (tracked.has(channel.id)) return true;
  const trigger = channel.guild.channels.cache.get(settings.tempVoiceTriggerId);
  return Boolean(trigger) && channel.name.startsWith(PREFIX) && channel.parentId === trigger.parentId;
}

async function createTempChannel(member, trigger, settings) {
  const guild = member.guild;

  const key = `${guild.id}-${member.id}`;
  if (Date.now() - (lastCreate.get(key) || 0) < CREATE_COOLDOWN_MS) return null;
  lastCreate.set(key, Date.now());

  const existing = guild.channels.cache.filter((c) => isTempChannel(c, settings)).size;
  if (existing >= MAX_TEMP_PER_GUILD) return null;

  // On repart des permissions du salon « Créer » (donc de la catégorie) et on donne la main au créateur.
  const overwrites = trigger.permissionOverwrites.cache
    .filter((o) => o.id !== member.id)
    .map((o) => ({ id: o.id, type: o.type, allow: o.allow.bitfield, deny: o.deny.bitfield }));
  overwrites.push({
    id: member.id,
    type: 1, // membre
    allow: [
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.Connect,
      PermissionFlagsBits.Speak,
      PermissionFlagsBits.ManageChannels,
      PermissionFlagsBits.MoveMembers,
    ],
  });

  const channel = await guild.channels.create({
    name: `${PREFIX}${member.displayName}`.slice(0, 100),
    type: ChannelType.GuildVoice,
    parent: trigger.parentId || undefined,
    userLimit: trigger.userLimit || 0,
    permissionOverwrites: overwrites,
    reason: `Vocal temporaire de ${member.user.tag}`,
  });
  tracked.add(channel.id);
  return channel;
}

/** À brancher sur l'événement voiceStateUpdate. */
async function handleVoiceUpdate(oldState, newState) {
  const guild = newState.guild || oldState.guild;
  const settings = getSettings(guild.id);
  if (!settings.tempVoiceTriggerId) return;

  const member = newState.member || oldState.member;
  if (!member || member.user.bot) return;

  // 1) Quelqu'un vient de rejoindre le salon « ➕ Créer » : on lui fabrique son vocal.
  if (newState.channelId === settings.tempVoiceTriggerId && oldState.channelId !== newState.channelId) {
    const trigger = guild.channels.cache.get(settings.tempVoiceTriggerId);
    if (trigger) {
      try {
        const channel = await createTempChannel(member, trigger, settings);
        if (channel) {
          if (member.voice.channelId === trigger.id) {
            await member.voice.setChannel(channel, 'Déplacé dans son vocal temporaire');
          } else {
            // La personne est partie entre-temps : on ne garde pas un salon vide.
            tracked.delete(channel.id);
            await channel.delete('Vocal temporaire inutilisé').catch(() => null);
          }
        }
      } catch (err) {
        console.error('[vocal-temporaire] Impossible de créer le vocal :', err.message);
      }
    }
  }

  // 2) Quelqu'un vient de quitter un vocal temporaire : s'il est vide, on le supprime.
  const left = oldState.channel;
  if (left && oldState.channelId !== newState.channelId && isTempChannel(left, settings) && left.members.size === 0) {
    tracked.delete(left.id);
    await left.delete('Vocal temporaire vide').catch(() => null);
  }
}

/** Au démarrage : supprime les vocaux temporaires restés vides (par exemple après un redémarrage du bot). */
async function sweepEmptyTempChannels(client) {
  for (const guild of client.guilds.cache.values()) {
    const settings = getSettings(guild.id);
    if (!settings.tempVoiceTriggerId) continue;
    for (const channel of guild.channels.cache.values()) {
      if (isTempChannel(channel, settings) && channel.members.size === 0) {
        await channel.delete('Vocal temporaire vide (nettoyage au démarrage)').catch(() => null);
      }
    }
  }
}

module.exports = { PREFIX, isTempChannel, handleVoiceUpdate, sweepEmptyTempChannels, tracked };
