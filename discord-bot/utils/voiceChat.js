// utils/voiceChat.js
// Le bot rejoint un salon vocal et y parle (synthèse vocale gratuite Edge TTS).
//  - « viens en vocal », « quitte le vocal » sont compris par simple détection de phrases : AUCUN token d'IA.
//  - Quand le bot est en vocal et que la personne qui lui écrit y est aussi, sa réponse est lue à voix haute.
//  - Les bibliothèques vocales sont chargées seulement quand on s'en sert : si elles manquent, le reste du bot marche.
// Le bot ne « écoute » pas : il parle, il ne comprend pas la voix.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { PermissionFlagsBits, ChannelType } = require('discord.js');
const config = require('../config');
const aiControl = require('./aiControl');

const MAX_SPOKEN_CHARS = 280;
const MAX_QUEUE = 3;
const ALONE_LEAVE_MS = 30 * 1000;
const IDLE_LEAVE_MS = 15 * 60 * 1000;
const VOICE_HINT = 'Mode vocal : ta réponse sera lue à voix haute. Réponds en 1 à 3 phrases courtes, sans markdown, sans liste, sans émojis.';

const states = new Map(); // guildId -> { connection, player, queue, playing, lastActivity, aloneTimer }
const deps = { voice: null, synthesize: null }; // remplaçables pour les tests

function loadVoice() {
  if (deps.voice) return deps.voice;
  try {
    deps.voice = require('@discordjs/voice');
    return deps.voice;
  } catch {
    throw new Error('Les bibliothèques vocales ne sont pas installées (voir le README, section vocal).');
  }
}

async function synthesize(text, file) {
  if (deps.synthesize) return deps.synthesize(text, file);
  const { EdgeTTS } = require('node-edge-tts');
  const mp3 = config.voice.mode === 'mp3';
  const tts = new EdgeTTS({
    voice: config.voice.voice,
    lang: 'fr-FR',
    outputFormat: mp3 ? 'audio-24khz-48kbitrate-mono-mp3' : 'webm-24khz-16bit-mono-opus',
    timeout: 15000,
  });
  await tts.ttsPromise(text, file);
}

// ───── Texte → texte « à dire » ─────
function cleanForSpeech(text) {
  let out = String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/<a?:\w+:\d+>|<[@#][!&]?\d+>/g, ' ')
    .replace(/[*_~`>#|]/g, '')
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200d]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (out.length > MAX_SPOKEN_CHARS) {
    const cut = out.slice(0, MAX_SPOKEN_CHARS);
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
    out = end > 80 ? cut.slice(0, end + 1) : cut.slice(0, cut.lastIndexOf(' ')) || cut;
  }
  return out;
}

// ───── Phrases comprises sans IA ─────
const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const VOC = '(?:vocal|vocaux|voc|voice|salon vocal)';
const JOIN_RE = new RegExp(`\\b(?:viens|vient|rejoins|rejoindre|va|vas|allez|connecte|connecter|entre|monte)\\b.{0,30}\\b${VOC}\\b|\\b(?:rejoins|rejoignez)\\b.{0,15}\\b(?:moi|nous)\\b`);
const LEAVE_RE = new RegExp(`\\b(?:quitte|quitter|sors|sortir|deconnecte|deconnecter|pars|partir|ferme|degage)\\b.{0,30}\\b${VOC}\\b`);

/** @returns {{type: 'join'|'leave'}|null} */
function matchVoiceIntent(text) {
  const t = norm(text);
  if (!t || t.length > 120) return null;
  if (LEAVE_RE.test(t)) return { type: 'leave' };
  if (JOIN_RE.test(t)) return { type: 'join', normalized: t };
  return null;
}

// ───── Droits ─────
async function canUseVoice(member, client) {
  if (!member) return false;
  if (member.permissions?.has(PermissionFlagsBits.MoveMembers)) return true;
  return aiControl.isApplicationOwner(client, member.id).catch(() => false);
}

function botChannelId(guildId) {
  return states.get(guildId)?.connection?.joinConfig?.channelId || null;
}

/** Vrai si le bot est en vocal et que cette personne est dans le même salon vocal. */
function isTalkerInBotChannel(message) {
  const id = botChannelId(message.guild.id);
  return Boolean(id && message.member?.voice?.channelId === id);
}

// ───── Connexion ─────
function destroyState(guildId) {
  const st = states.get(guildId);
  if (!st) return false;
  clearTimeout(st.aloneTimer);
  states.delete(guildId);
  try { st.player?.stop?.(true); } catch { /* déjà arrêté */ }
  try { st.connection?.destroy?.(); } catch { /* déjà détruite */ }
  return true;
}

async function join(channel) {
  const v = loadVoice();
  const guildId = channel.guild.id;
  const existing = states.get(guildId);
  if (existing && existing.connection.joinConfig?.channelId === channel.id) return existing;
  if (existing) destroyState(guildId);

  const connection = v.joinVoiceChannel({
    channelId: channel.id,
    guildId,
    adapterCreator: channel.guild.voiceAdapterCreator,
    selfDeaf: true, // le bot n'écoute pas : plus léger et plus respectueux
  });
  connection.on('error', (err) => console.error('[vocal] Erreur de connexion :', err.message));
  try {
    await v.entersState(connection, v.VoiceConnectionStatus.Ready, 20000);
  } catch (err) {
    try { connection.destroy(); } catch { /* ignoré */ }
    throw new Error('Impossible de me connecter au vocal (permissions ou réseau).');
  }

  const player = v.createAudioPlayer();
  // Sans écouteur « error », une erreur de lecture ferait planter tout le bot.
  player.on('error', (err) => console.error('[vocal] Erreur du lecteur audio :', err.message));
  connection.subscribe(player);
  const state = { connection, player, queue: [], playing: false, lastActivity: Date.now(), aloneTimer: null };
  states.set(guildId, state);

  // Déconnexion forcée (déplacé, expulsé du vocal...) : on tente de se reconnecter, sinon on nettoie.
  connection.on(v.VoiceConnectionStatus.Disconnected, async () => {
    try {
      await Promise.race([
        v.entersState(connection, v.VoiceConnectionStatus.Signalling, 5000),
        v.entersState(connection, v.VoiceConnectionStatus.Connecting, 5000),
      ]);
    } catch {
      if (states.get(guildId) === state) destroyState(guildId);
    }
  });
  return state;
}

function leave(guildId) {
  return destroyState(guildId);
}

// ───── Parole ─────
async function playNext(state) {
  const v = loadVoice();
  state.playing = true;
  while (state.queue.length) {
    const text = state.queue.shift();
    const file = path.join(os.tmpdir(), `c0dbot-tts-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${config.voice.mode === 'mp3' ? 'mp3' : 'webm'}`);
    let stream = null;
    try {
      await synthesize(text, file);
      if (config.voice.mode === 'mp3') {
        state.player.play(v.createAudioResource(file));
      } else {
        stream = fs.createReadStream(file);
        stream.on('error', (err) => console.error('[vocal] Lecture du fichier audio :', err.message)); // évite un plantage
        state.player.play(v.createAudioResource(stream, { inputType: v.StreamType.WebmOpus }));
      }
      await v.entersState(state.player, v.AudioPlayerStatus.Idle, 60000);
    } catch (err) {
      console.error('[vocal] Lecture impossible :', err.message);
      try { state.player.stop(true); } catch { /* déjà arrêté */ }
    } finally {
      stream?.destroy();
      fs.unlink(file, () => {});
    }
    state.lastActivity = Date.now();
  }
  state.playing = false;
}

/** Met un texte en file d'attente de lecture. @returns {boolean} false si rien à dire ou file pleine. */
function speak(guildId, text) {
  const state = states.get(guildId);
  const clean = cleanForSpeech(text);
  if (!state || !clean || state.queue.length >= MAX_QUEUE) return false;
  state.queue.push(clean);
  state.lastActivity = Date.now();
  if (!state.playing) playNext(state).catch((err) => console.error('[vocal]', err.message));
  return true;
}

/** Lit la réponse de l'IA à voix haute si la personne est dans le même vocal que le bot. */
function speakReply(message, reply) {
  if (isTalkerInBotChannel(message)) speak(message.guild.id, reply);
}

// ───── Phrases « viens en vocal » / « quitte le vocal » dans un salon texte ─────
function findNamedVoiceChannel(guild, normalized) {
  return guild.channels.cache.find((c) => {
    if (![ChannelType.GuildVoice, ChannelType.GuildStageVoice].includes(c.type)) return false;
    const name = norm(c.name);
    return name.length >= 3 && normalized.includes(name);
  });
}

async function joinMemberChannel(guild, member, channel) {
  const target = channel || member?.voice?.channel;
  if (!target) return { ok: false, text: '❌ Rejoins d\'abord un salon vocal, ou dis-moi lequel.' };
  const me = guild.members.me;
  const perms = target.permissionsFor(me);
  if (!perms?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak])) {
    return { ok: false, text: `❌ Je n'ai pas le droit de me connecter et de parler dans ${target}.` };
  }
  try {
    await join(target);
    return { ok: true, text: `🎧 Je suis dans ${target}. Écris-moi : si tu es dans ce vocal, je te réponds à voix haute.` };
  } catch (err) {
    return { ok: false, text: `❌ ${err.message}` };
  }
}

/** @returns {Promise<boolean>} true si le message a été traité (inutile d'appeler l'IA). */
async function handleIntent(message, intent) {
  const reply = (content) => message.reply({ content, allowedMentions: { parse: [], repliedUser: false } }).catch(() => null);
  if (!(await canUseVoice(message.member, message.client))) {
    await reply('❌ Seuls les membres qui peuvent déplacer des membres (ou le propriétaire du bot) me font entrer ou sortir d\'un vocal.');
    return true;
  }
  if (intent.type === 'leave') {
    await reply(leave(message.guild.id) ? '👋 Je quitte le vocal.' : 'ℹ️ Je ne suis dans aucun vocal.');
    return true;
  }
  const named = findNamedVoiceChannel(message.guild, intent.normalized || '');
  const result = await joinMemberChannel(message.guild, message.member, named);
  await reply(result.text);
  return true;
}

// ───── Départ automatique ─────
/** À appeler sur voiceStateUpdate : le bot quitte seul quand il n'y a plus personne. */
function onVoiceStateUpdate(oldState, newState) {
  const guildId = (newState.guild || oldState.guild).id;
  const state = states.get(guildId);
  if (!state) return;
  const channel = (newState.guild || oldState.guild).channels.cache.get(botChannelId(guildId));
  const humans = channel ? [...channel.members.values()].filter((m) => !m.user.bot).length : 0;
  clearTimeout(state.aloneTimer);
  if (humans === 0) {
    state.aloneTimer = setTimeout(() => { if (states.get(guildId) === state) destroyState(guildId); }, ALONE_LEAVE_MS);
  }
}

// Le bot quitte aussi un vocal où il ne parle plus depuis longtemps.
setInterval(() => {
  for (const [guildId, state] of states) {
    if (!state.playing && Date.now() - state.lastActivity > IDLE_LEAVE_MS) destroyState(guildId);
  }
}, 60 * 1000).unref();

module.exports = {
  VOICE_HINT, deps, states, cleanForSpeech, matchVoiceIntent, canUseVoice, isTalkerInBotChannel,
  join, leave, speak, speakReply, handleIntent, joinMemberChannel, onVoiceStateUpdate, botChannelId,
};
