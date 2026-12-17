// utils/voiceChat.js
// Conversation vocale bidirectionnelle : réception audio Discord, transcription Groq Whisper,
// réutilisation de la conversation IA existante, puis réponse dans le chat vocal et en synthèse Edge TTS.
// Les bibliothèques vocales restent chargées à la demande : le reste du bot continue de fonctionner si elles manquent.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { PermissionFlagsBits, ChannelType } = require('discord.js');
const config = require('../config');
const aiControl = require('./aiControl');

const MAX_SPOKEN_CHARS = 420;
const MAX_CAPTURE_MS = 16000;
const MAX_PCM_BYTES = 48_000 * 2 * 2 * 16; // 16 secondes, 48 kHz, stéréo, PCM 16 bits
const MIN_PCM_BYTES = 12000; // ignore les clics/bruits trop courts
const MAX_QUEUE = 3;
const ALONE_LEAVE_MS = 30 * 1000;
const IDLE_LEAVE_MS = 15 * 60 * 1000;
const VOICE_HINT = 'Mode vocal : ta réponse sera lue à voix haute. Réponds en 1 à 3 phrases courtes, sans markdown, sans liste, sans émojis.';

const states = new Map(); // guildId -> { connection, player, queue, playing, lastActivity, aloneTimer }
const deps = { voice: null, prism: null, synthesize: null, transcribe: null }; // remplaçables pour les tests

function loadVoice() {
  if (deps.voice) return deps.voice;
  try {
    deps.voice = require('@discordjs/voice');
    return deps.voice;
  } catch {
    throw new Error('Les bibliothèques vocales ne sont pas installées (voir le README, section vocal).');
  }
}

function loadPrism() {
  if (deps.prism) return deps.prism;
  try {
    deps.prism = require('prism-media');
    return deps.prism;
  } catch {
    throw new Error('Le décodeur audio manque. Vérifie que `prism-media` et `opusscript` sont installés avec npm install.');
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
    .replace(/〖[^〗]*〗/g, ' ')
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

function pcmToWav(pcm, sampleRate = 48000, channels = 2, bitsPerSample = 16) {
  const header = Buffer.alloc(44);
  const byteRate = sampleRate * channels * bitsPerSample / 8;
  const blockAlign = channels * bitsPerSample / 8;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

async function transcribePcm(pcm) {
  if (deps.transcribe) return deps.transcribe(pcm);
  if (!config.voice.speechApiKey) {
    throw new Error('La reconnaissance vocale nécessite GROQ_API_KEY sur Render.');
  }
  const wav = pcmToWav(pcm);
  const form = new FormData();
  form.append('file', new Blob([wav], { type: 'audio/wav' }), 'c0dbot-vocal.wav');
  form.append('model', config.voice.speechModel);
  form.append('language', 'fr');
  form.append('response_format', 'json');
  form.append('prompt', 'Conversation naturelle en français. Le nom du bot est C0dBot.');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { authorization: `Bearer ${config.voice.speechApiKey}` },
      body: form,
      signal: controller.signal,
    });
    if (!response.ok) {
      const details = await response.text().catch(() => '');
      throw new Error(`Groq Speech-to-Text HTTP ${response.status}: ${details.slice(0, 250)}`);
    }
    const data = await response.json();
    return String(data.text || '').trim();
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('La transcription vocale a dépassé le délai autorisé.');
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function captureAndProcess(state, userId) {
  if (!state || states.get(state.guildId) !== state || state.captures.has(userId)) return;
  if (!aiControl.isGloballyEnabled() || !config.voice.speechApiKey) return;
  if (!aiControl.isSessionActive(state.guildId, state.channelId)) return;
  const channel = state.channel;
  if (!channel || !state.connection?.receiver) return;

  let member = channel.guild.members.cache.get(userId);
  if (!member) member = await channel.guild.members.fetch(userId).catch(() => null);
  if (!member || member.user.bot || member.voice?.channelId !== channel.id) return;

  const v = loadVoice();
  const prism = loadPrism();
  console.log(`[vocal] Capture audio démarrée pour ${userId}.`);
  const opusStream = state.connection.receiver.subscribe(userId, {
    end: { behavior: v.EndBehaviorType.AfterSilence, duration: 1000 },
  });
  const decoder = new prism.opus.Decoder({ rate: 48000, channels: 2, frameSize: 960 });
  const capture = { stream: opusStream, decoder };
  state.captures.set(userId, capture);
  const chunks = [];
  let byteCount = 0;
  let tooLong = false;
  let settled = false;
  const maxTimer = setTimeout(() => {
    if (settled) return;
    tooLong = true;
    const error = new Error('Capture timeout');
    opusStream.destroy();
    decoder.destroy(error);
  }, MAX_CAPTURE_MS);

  try {
    // Le flux de réception standard émet des Buffer Opus. Cette adaptation accepte aussi
    // les AudioPacket { payload } de versions futures de @discordjs/voice.
    const pcm = await new Promise((resolve, reject) => {
      const fail = (error) => {
        if (settled) return;
        settled = true;
        reject(error);
      };
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve(Buffer.concat(chunks));
      };

      decoder.on('data', (chunk) => {
        byteCount += chunk.length;
        if (byteCount > MAX_PCM_BYTES) {
          tooLong = true;
          fail(new Error('Phrase trop longue'));
          opusStream.destroy();
          decoder.destroy();
          return;
        }
        chunks.push(chunk);
      });
      decoder.once('end', finish);
      decoder.once('error', fail);
      opusStream.once('error', fail);
      opusStream.on('data', (packet) => {
        if (settled) return;
        const payload = Buffer.isBuffer(packet) ? packet : packet?.payload;
        if (!Buffer.isBuffer(payload)) {
          fail(new TypeError('Le flux vocal Discord ne contient pas de paquet Opus reconnu.'));
          opusStream.destroy();
          decoder.destroy();
          return;
        }
        try {
          if (!decoder.write(payload)) {
            opusStream.pause();
            decoder.once('drain', () => opusStream.resume());
          }
        } catch (error) {
          fail(error);
          opusStream.destroy();
          decoder.destroy();
        }
      });
      opusStream.once('end', () => {
        if (!decoder.destroyed && !decoder.writableEnded) decoder.end();
      });
    });

    opusStream.destroy();
    decoder.destroy();
    if (state.captures.get(userId) === capture) state.captures.delete(userId);

    console.log(`[vocal] Capture terminée pour ${userId} : ${pcm.length} octets PCM.`);
    if (tooLong || pcm.length < MIN_PCM_BYTES || states.get(state.guildId) !== state) return;
    let transcript;
    try {
      transcript = await transcribePcm(pcm);
      state.sttErrorNotified = false;
      console.log(`[vocal] Transcription reçue pour ${userId} (${transcript.length} caractères).`);
    } catch (transcriptionError) {
      if (!state.sttErrorNotified && states.get(state.guildId) === state) {
        state.sttErrorNotified = true;
        await channel.send({
          content: '⚠️ Je reçois ta voix, mais la transcription Groq a échoué. Vérifie `GROQ_API_KEY` et les logs Render.',
          allowedMentions: { parse: [] },
        }).catch(() => null);
      }
      throw transcriptionError;
    }
    if (!transcript || states.get(state.guildId) !== state) return;

    state.lastActivity = Date.now();
    const displayName = member.displayName || member.user.username;
    // La transcription apparaît dans le chat intégré au salon vocal.
    await channel.send({
      content: `🎤 **${displayName} :** ${transcript.slice(0, 1200)}`,
      allowedMentions: { parse: [] },
    }).catch((error) => console.warn('[vocal] Impossible d’afficher la transcription :', error.message));

    // On injecte un Message compatible dans le moteur existant : mémoire, commandes et permissions restent identiques.
    const voiceMessageChannel = new Proxy(channel, {
      get(target, property) {
        if (property === 'sendTyping') return async () => null;
        const value = Reflect.get(target, property, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    const fakeMessage = {
      id: `voice-${Date.now()}-${userId}`,
      content: transcript,
      guild: channel.guild,
      guildId: channel.guild.id,
      channel: voiceMessageChannel,
      channelId: channel.id,
      author: member.user,
      isVoiceChat: true,
      member,
      client: channel.client,
      mentions: { users: new Map(), channels: new Map(), roles: new Map(), everyone: false },
      reply: (payload) => channel.send(payload),
      react: async () => null,
    };
    const { handleAiMessage } = require('./aiChat');
    const { getSettings } = require('./settingsStore');
    await handleAiMessage(fakeMessage, getSettings(channel.guild.id));
  } catch (error) {
    if (!tooLong && !/Phrase trop longue|Premature close/i.test(error.message || '')) {
      console.warn(`[vocal] Reconnaissance vocale pour ${userId} :`, error.message);
    }
  } finally {
    clearTimeout(maxTimer);
    opusStream.destroy();
    decoder.destroy();
    if (state.captures.get(userId) === capture) state.captures.delete(userId);
  }
}

function onSpeakingStart(state, userId) {
  captureAndProcess(state, userId).catch((error) => console.error('[vocal] Capture audio :', error.message));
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
  if (st.channelId) aiControl.stopSession(guildId, st.channelId);
  for (const capture of st.captures?.values?.() || []) {
    try { capture.stream?.destroy?.(); capture.decoder?.destroy?.(); } catch { /* capture déjà terminée */ }
  }
  try { st.player?.stop?.(true); } catch { /* déjà arrêté */ }
  try { st.connection?.destroy?.(); } catch { /* déjà détruite */ }
  return true;
}

async function join(channel) {
  const v = loadVoice();
  loadPrism();
  const guildId = channel.guild.id;
  const existing = states.get(guildId);
  if (existing && existing.connection.joinConfig?.channelId === channel.id) return existing;
  if (existing) destroyState(guildId);

  const connection = v.joinVoiceChannel({
    channelId: channel.id,
    guildId,
    adapterCreator: channel.guild.voiceAdapterCreator,
    selfDeaf: false, // indispensable pour recevoir la voix des membres
    selfMute: false,
    debug: process.env.VOICE_DEBUG === 'true',
  });
  connection.on('error', (err) => console.error('[vocal] Erreur de connexion :', err.message));
  connection.on('stateChange', (oldState, newState) => {
    console.log(`[vocal] Connexion ${guildId} : ${oldState.status} -> ${newState.status}.`);
  });
  if (process.env.VOICE_DEBUG === 'true') {
    connection.on('debug', (message) => console.log(`[vocal:debug] ${message}`));
  }

  const player = v.createAudioPlayer();
  // Sans écouteur « error », une erreur de lecture ferait planter tout le bot.
  player.on('error', (err) => console.error('[vocal] Erreur du lecteur audio :', err.message));
  connection.subscribe(player);
  const state = { guildId, channelId: channel.id, channel, connection, player, queue: [], playing: false, lastActivity: Date.now(), aloneTimer: null, captures: new Map() };
  states.set(guildId, state);

  // On s'abonne avant l'attente de l'état Ready pour ne pas manquer le premier début de parole.
  connection.receiver.speaking.on('start', (userId) => {
    console.log(`[vocal] Discord signale une prise de parole : ${userId}.`);
    onSpeakingStart(state, userId);
  });
  connection.receiver.speaking.on('end', (userId) => {
    console.log(`[vocal] Fin de parole détectée : ${userId}.`);
  });

  try {
    await v.entersState(connection, v.VoiceConnectionStatus.Ready, 20000);
  } catch (err) {
    destroyState(guildId);
    throw new Error('Impossible de me connecter au vocal (permissions, réseau ou négociation audio).');
  }
  console.log(`[vocal] Connecté au salon ${channel.name} (${channel.id}). Réception audio activée.`);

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
  if (!perms?.has(PermissionFlagsBits.SendMessages)) {
    return { ok: false, text: `❌ J’ai aussi besoin de la permission **Envoyer des messages** dans ${target} pour afficher la transcription et mes réponses dans le chat du vocal.` };
  }
  try {
    await join(target);
    aiControl.startSession(guild.id, target.id, member?.id || null);
    const listening = config.voice.speechApiKey ? 'Je peux maintenant t’entendre et te répondre.' : 'Je peux parler, mais il manque GROQ_API_KEY pour comprendre ta voix.';
    return { ok: true, text: `🎧 Je suis dans ${target}. ${listening} Parle naturellement : ta phrase sera transcrite dans le chat du vocal et je répondrai à l’écrit et à l’oral. Utilise /ia stop pour arrêter la conversation.` };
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
  pcmToWav, transcribePcm, captureAndProcess,
  join, leave, speak, speakReply, handleIntent, joinMemberChannel, onVoiceStateUpdate, botChannelId,
};
