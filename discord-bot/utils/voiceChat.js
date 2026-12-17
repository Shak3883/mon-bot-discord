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

// Les réponses sont découpées en petites unités : une interruption ne fait perdre
// qu'un court segment, et la file peut conserver la suite sans tronquer la réponse.
const MAX_SPOKEN_CHARS = 4000;
const SPEECH_CHUNK_CHARS = 115;
const MAX_CAPTURE_MS = 45_000;
const MAX_PCM_BYTES = 48_000 * 2 * 2 * 45; // 45 s, 48 kHz, stéréo, PCM 16 bits
const MIN_PCM_BYTES = 12000; // ignore les clics/bruits trop courts
const MAX_QUEUE = 64;
const MAX_PENDING_UTTERANCES = 12;
const SILENCE_END_MS = 1300;
const ALONE_LEAVE_MS = 30 * 1000;
const IDLE_LEAVE_MS = 15 * 60 * 1000;
const VOICE_HINT = 'Mode vocal : ta réponse sera lue à voix haute. Réponds naturellement, en phrases faciles à écouter. Évite le markdown, les listes complexes, les URL et les émojis. Ne coupe pas une réponse utile trop tôt.';
const VOICE_ACTION_HINT = [
  'ENTRÉE VOCALE : le texte provient d’une reconnaissance automatique de la parole en français.',
  'La transcription peut contenir une faute phonétique, un nom propre approximatif ou une ponctuation absente.',
  'Interprète la phrase avec le contexte Discord et le catalogue réel des commandes. Corrige mentalement uniquement les erreurs évidentes sans changer l’intention.',
  'Pour une action, utilise la commande réelle correspondante. Si le membre, le salon, le rôle ou un paramètre n’est pas certain, pose UNE question au lieu de deviner.',
  'Ne prétends jamais qu’une action a été exécutée avant le résultat réel de la commande. Respecte les permissions et les confirmations.',
].join(' ');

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
    out = end > MAX_SPOKEN_CHARS * 0.6 ? cut.slice(0, end + 1) : cut.slice(0, cut.lastIndexOf(' ')) || cut;
  }
  return out;
}

function splitSpeech(text, maxChars = SPEECH_CHUNK_CHARS) {
  const remaining = String(text || '').trim();
  if (!remaining) return [];
  const chunks = [];
  let rest = remaining;
  while (rest.length > maxChars) {
    const window = rest.slice(0, maxChars + 1);
    const punctuationCut = Math.max(
      window.lastIndexOf('. '),
      window.lastIndexOf('! '),
      window.lastIndexOf('? '),
      window.lastIndexOf('; '),
      window.lastIndexOf(', '),
    );
    if (punctuationCut >= Math.floor(maxChars * 0.45)) {
      // Inclut le signe de ponctuation, puis saute le signe et l'espace dans la suite.
      chunks.push(rest.slice(0, punctuationCut + 1).trim());
      rest = rest.slice(punctuationCut + 2).trim();
    } else {
      let cut = window.lastIndexOf(' ');
      if (cut < 1) cut = maxChars;
      chunks.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trim();
    }
  }
  if (rest) chunks.push(rest);
  return chunks.filter(Boolean);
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

async function transcribePcm(pcm, contextualPrompt = '') {
  if (deps.transcribe) return deps.transcribe(pcm);
  if (!config.voice.speechApiKey) {
    throw new Error('La reconnaissance vocale nécessite GROQ_API_KEY sur Render.');
  }
  const wav = pcmToWav(pcm);
  const form = new FormData();
  form.append('file', new Blob([wav], { type: 'audio/wav' }), 'c0dbot-vocal.wav');
  form.append('model', config.voice.speechModel);
  form.append('language', 'fr');
  form.append('response_format', 'verbose_json');
  form.append('temperature', '0');
  const prompt = [
    'Français de France, conversation orale naturelle sur Discord.',
    'Transcris exactement les mots prononcés, sans traduire, résumer ni compléter.',
    'Nom du bot : C0dBot.',
    contextualPrompt,
  ].filter(Boolean).join(' ').slice(0, 900);
  form.append('prompt', prompt);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);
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

function buildTranscriptionPrompt(state, member) {
  const guild = state.channel?.guild;
  const channelNames = [...(guild?.channels?.cache?.values?.() || [])]
    .filter((channel) => channel && channel.name)
    .slice(0, 12)
    .map((channel) => channel.name);
  const roleNames = [...(guild?.roles?.cache?.values?.() || [])]
    .filter((role) => role && role.id !== guild.id && !role.managed)
    .slice(0, 12)
    .map((role) => role.name);
  const speaker = member?.displayName || member?.user?.username || '';
  return [
    speaker ? `Interlocuteur : ${speaker}.` : '',
    guild?.name ? `Serveur : ${guild.name}.` : '',
    state.channel?.name ? `Salon vocal : ${state.channel.name}.` : '',
    channelNames.length ? `Noms de salons possibles : ${channelNames.join(', ')}.` : '',
    roleNames.length ? `Noms de rôles possibles : ${roleNames.join(', ')}.` : '',
    'Vocabulaire possible : bot Discord, commande, salon, rôle, membre, annonce, ticket, vocal, modération.',
  ].filter(Boolean).join(' ').slice(0, 850);
}

async function processAudioQueue(state) {
  if (!state || state.processingAudio || states.get(state.guildId) !== state) return;
  state.processingAudio = true;
  try {
    while (state.pendingAudio.length && states.get(state.guildId) === state) {
      const item = state.pendingAudio.shift();
      let member = state.channel.guild.members.cache.get(item.userId);
      if (!member) member = await state.channel.guild.members.fetch(item.userId).catch(() => null);
      if (!member || member.user.bot) continue;

      let transcript = '';
      try {
        transcript = await transcribePcm(item.pcm, buildTranscriptionPrompt(state, member));
        state.sttErrorNotified = false;
      } catch (transcriptionError) {
        console.warn(`[vocal] Transcription Groq pour ${item.userId} :`, transcriptionError.message);
        if (!state.sttErrorNotified && states.get(state.guildId) === state) {
          state.sttErrorNotified = true;
          await state.channel.send({
            content: '⚠️ Je n’ai pas réussi à transcrire cette phrase. Vérifie la clé Groq, le quota STT et les logs Render.',
            allowedMentions: { parse: [] },
          }).catch(() => null);
        }
        continue;
      }

      if (!transcript || states.get(state.guildId) !== state) continue;
      state.lastActivity = Date.now();
      const displayName = member.displayName || member.user.username;
      await state.channel.send({
        content: `🎤 **${displayName} :** ${transcript.slice(0, 1200)}`,
        allowedMentions: { parse: [] },
      }).catch((error) => console.warn('[vocal] Impossible d’afficher la transcription :', error.message));

      // On injecte un Message compatible dans le moteur existant : mémoire,
      // commandes réelles, permissions et confirmations restent identiques.
      const voiceMessageChannel = new Proxy(state.channel, {
        get(target, property) {
          if (property === 'sendTyping') return async () => null;
          const value = Reflect.get(target, property, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
      const fakeMessage = {
        id: `voice-${Date.now()}-${item.userId}`,
        content: transcript,
        guild: state.channel.guild,
        guildId: state.channel.guild.id,
        channel: voiceMessageChannel,
        channelId: state.channel.id,
        author: member.user,
        isVoiceChat: true,
        member,
        client: state.channel.client,
        mentions: { users: new Map(), channels: new Map(), roles: new Map(), everyone: false },
        reply: (payload) => state.channel.send(payload),
        react: async () => null,
      };
      const { handleAiMessage } = require('./aiChat');
      const { getSettings } = require('./settingsStore');
      await handleAiMessage(fakeMessage, getSettings(state.channel.guild.id));
    }
  } finally {
    state.processingAudio = false;
    if (states.get(state.guildId) !== state) return;
    if (state.pendingAudio.length) {
      processAudioQueue(state).catch((error) => console.error('[vocal] File audio :', error.message));
    } else {
      releaseBargeInIfIdle(state);
    }
  }
}

function releaseBargeInIfIdle(state) {
  if (!state || !state.bargeInActive || state.captures.size || state.pendingAudio.length || state.processingAudio) return;
  state.bargeInActive = false;
  if (state.suspendedQueue.length) {
    // Les réponses à la nouvelle demande sont déjà dans queue : elles passent
    // avant la suite de l'ancien message interrompu.
    state.queue.push(...state.suspendedQueue.splice(0));
  }
  if (!state.playing && state.queue.length) {
    playNext(state).catch((error) => console.error('[vocal] Reprise de la parole :', error.message));
  }
}

async function captureAndProcess(state, userId) {
  if (!state || states.get(state.guildId) !== state || state.captures.has(userId) || state.captureStarting.has(userId)) return;
  state.captureStarting.add(userId);
  try {
    await captureAndProcessInner(state, userId);
  } finally {
    state.captureStarting.delete(userId);
  }
}

async function captureAndProcessInner(state, userId) {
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
  const opusStream = state.connection.receiver.subscribe(userId, {
    end: { behavior: v.EndBehaviorType.AfterSilence, duration: SILENCE_END_MS },
  });
  const decoder = new prism.opus.Decoder({ rate: 48000, channels: 2, frameSize: 960 });
  // Dès qu'un humain commence à parler, le bot coupe sa sortie audio pour
  // éviter de couvrir l'utilisateur. La réponse suivante sera prioritaire,
  // puis le texte interrompu reprendra par petits segments.
  interruptSpeech(state);
  console.log(`[vocal] Capture audio démarrée pour ${userId}.`);
  const capture = { stream: opusStream, decoder };
  state.captures.set(userId, capture);
  const chunks = [];
  let byteCount = 0;
  let captureLimitReached = false;
  let settled = false;
  const maxTimer = setTimeout(() => {
    if (settled) return;
    captureLimitReached = true;
    // Conserve l'audio déjà reçu au lieu de jeter toute la phrase.
    opusStream.destroy();
    if (!decoder.destroyed && !decoder.writableEnded) decoder.end();
  }, MAX_CAPTURE_MS);

  try {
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
        if (byteCount + chunk.length > MAX_PCM_BYTES) {
          captureLimitReached = true;
          opusStream.destroy();
          if (!decoder.destroyed && !decoder.writableEnded) decoder.end();
          return;
        }
        byteCount += chunk.length;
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
    if (states.get(state.guildId) !== state) return;
    if (pcm.length >= MIN_PCM_BYTES) {
      if (state.pendingAudio.length >= MAX_PENDING_UTTERANCES) {
        await channel.send({
          content: '⚠️ J’ai plusieurs phrases en attente. Laisse-moi terminer une seconde avant de continuer.',
          allowedMentions: { parse: [] },
        }).catch(() => null);
      } else {
        state.pendingAudio.push({ pcm, userId });
        if (captureLimitReached) {
          await channel.send({
            content: 'ℹ️ J’ai traité la première partie de ta longue phrase. Tu peux continuer.',
            allowedMentions: { parse: [] },
          }).catch(() => null);
        }
        processAudioQueue(state).catch((error) => console.error('[vocal] File audio :', error.message));
      }
    }
  } catch (error) {
    if (!/Premature close/i.test(error.message || '')) {
      console.warn(`[vocal] Capture audio pour ${userId} :`, error.message);
    }
  } finally {
    clearTimeout(maxTimer);
    opusStream.destroy();
    decoder.destroy();
    if (state.captures.get(userId) === capture) state.captures.delete(userId);
    releaseBargeInIfIdle(state);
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
  st.pendingAudio?.splice?.(0);
  st.captureStarting?.clear?.();
  st.queue?.splice?.(0);
  st.suspendedQueue?.splice?.(0);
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
  const state = {
    guildId, channelId: channel.id, channel, connection, player,
    queue: [], suspendedQueue: [], currentText: null, playbackVersion: 0,
    playing: false, bargeInActive: false,
    pendingAudio: [], processingAudio: false, sttErrorNotified: false,
    lastActivity: Date.now(), aloneTimer: null, captures: new Map(), captureStarting: new Set(),
  };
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
function interruptSpeech(state) {
  if (!state || state.bargeInActive) return;
  state.bargeInActive = true;
  state.playbackVersion += 1;
  if (state.currentText) state.suspendedQueue.unshift(state.currentText);
  state.currentText = null;
  if (state.queue.length) {
    state.suspendedQueue.push(...state.queue);
    state.queue.length = 0;
  }
  try { state.player?.stop?.(true); } catch { /* lecteur déjà arrêté */ }
}

function stopSpeaking(guildId) {
  const state = states.get(guildId);
  if (!state) return false;
  state.playbackVersion += 1;
  state.currentText = null;
  state.queue.length = 0;
  state.suspendedQueue.length = 0;
  state.bargeInActive = false;
  try { state.player?.stop?.(true); } catch { /* lecteur déjà arrêté */ }
  return true;
}

async function playNext(state) {
  const v = loadVoice();
  if (state.playing || state.bargeInActive || states.get(state.guildId) !== state) return;
  state.playing = true;
  try {
    while (state.queue.length && !state.bargeInActive && states.get(state.guildId) === state) {
      const text = state.queue.shift();
      state.currentText = text;
      const playbackVersion = state.playbackVersion;
      const file = path.join(os.tmpdir(), `c0dbot-tts-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${config.voice.mode === 'mp3' ? 'mp3' : 'webm'}`);
      let stream = null;
      try {
        await synthesize(text, file);
        // Une personne a parlé pendant la synthèse : le segment est déjà dans
        // suspendedQueue et ne doit surtout pas être relu ici.
        if (playbackVersion !== state.playbackVersion || state.bargeInActive) continue;
        if (config.voice.mode === 'mp3') {
          state.player.play(v.createAudioResource(file));
        } else {
          stream = fs.createReadStream(file);
          stream.on('error', (err) => console.error('[vocal] Lecture du fichier audio :', err.message));
          state.player.play(v.createAudioResource(stream, { inputType: v.StreamType.WebmOpus }));
        }
        await v.entersState(state.player, v.AudioPlayerStatus.Idle, 60000);
      } catch (err) {
        if (playbackVersion === state.playbackVersion) {
          console.error('[vocal] Lecture impossible :', err.message);
        }
        try { state.player.stop(true); } catch { /* déjà arrêté */ }
      } finally {
        stream?.destroy();
        fs.unlink(file, () => {});
      }
      if (playbackVersion === state.playbackVersion) state.currentText = null;
      state.lastActivity = Date.now();
    }
  } finally {
    state.playing = false;
    if (!state.bargeInActive && state.queue.length && states.get(state.guildId) === state) {
      playNext(state).catch((err) => console.error('[vocal]', err.message));
    }
  }
}

/** Met un texte en file d'attente de lecture. @returns {boolean} false si rien à dire ou file pleine. */
function speak(guildId, text) {
  const state = states.get(guildId);
  const clean = cleanForSpeech(text);
  if (!state || !clean) return false;
  const chunks = splitSpeech(clean);
  if (!chunks.length || state.queue.length + chunks.length > MAX_QUEUE) return false;
  state.queue.push(...chunks);
  state.lastActivity = Date.now();
  if (!state.playing && !state.bargeInActive) playNext(state).catch((err) => console.error('[vocal]', err.message));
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
  VOICE_HINT, VOICE_ACTION_HINT, deps, states, cleanForSpeech, matchVoiceIntent, canUseVoice, isTalkerInBotChannel,
  pcmToWav, transcribePcm, captureAndProcess,
  join, leave, speak, speakReply, stopSpeaking, interruptSpeech, splitSpeech, buildTranscriptionPrompt,
  handleIntent, joinMemberChannel, onVoiceStateUpdate, botChannelId,
};
