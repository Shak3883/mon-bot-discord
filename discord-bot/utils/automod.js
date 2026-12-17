// utils/automod.js
// Modération automatique des messages : mots interdits, MAJUSCULES excessives, invitations Discord.
// Réglages par serveur (commande /automod), stockés dans settings.automod.
// Chaque infraction supprime le message ; si les sanctions sont activées, elle compte comme un
// avertissement (même compteur que /warn) et déclenche mute puis expulsion selon les seuils choisis.

const config = require('../config');
const { sendModLog } = require('./modLog');
const { addWarning, clearWarnings } = require('./warnStore');

const DEFAULTS = {
  words: [],
  caps: { enabled: false, percent: 70, minLetters: 12 },
  invites: false,
  sanctions: { enabled: false, muteAfter: 3, muteMs: 10 * 60 * 1000, kickAfter: 0 },
};

const INVITE_REGEX = /(?:discord(?:app)?\.com\/invite|discord\.gg|discord\.me|dsc\.gg)\/[a-z0-9-]+/i;
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', $: 's', '@': 'a' };

/** Réglages d'automod d'un serveur, avec les valeurs par défaut pour ce qui manque. */
function readAutomod(settings) {
  const raw = settings?.automod || {};
  return {
    words: Array.isArray(raw.words) ? raw.words : [],
    caps: { ...DEFAULTS.caps, ...(raw.caps || {}) },
    invites: Boolean(raw.invites),
    sanctions: { ...DEFAULTS.sanctions, ...(raw.sanctions || {}) },
  };
}

/** Retire ce qui n'est pas du texte écrit par la personne : mentions, emojis personnalisés, liens. */
function stripNoise(text) {
  return String(text || '')
    .replace(/<a?:\w+:\d+>/g, ' ')
    .replace(/<[@#][!&]?\d+>/g, ' ')
    .replace(/https?:\/\/\S+/gi, ' ');
}

/** minuscules, sans accents, « leet » corrigé (c0n => con) : pour attraper les contournements simples. */
function normalize(text) {
  return String(text)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[013457$@]/g, (char) => LEET[char] || char);
}

/**
 * @returns {string|null} le mot interdit trouvé (tel qu'il est dans la liste), sinon null.
 * Un mot ne se déclenche que s'il est entier (« con » n'attrape pas « concert »).
 * Un « * » à la fin (« insult* ») attrape tous les mots qui commencent ainsi.
 */
function findForbiddenWord(text, words) {
  if (!words.length) return null;
  const tokens = normalize(stripNoise(text)).split(/[^a-z0-9]+/).filter(Boolean);
  const joined = ` ${tokens.join(' ')} `;

  for (const raw of words) {
    const word = normalize(raw).trim();
    if (!word) continue;
    if (word.endsWith('*')) {
      const prefix = word.slice(0, -1).replace(/[^a-z0-9]/g, '');
      if (prefix && tokens.some((token) => token.startsWith(prefix))) return raw;
    } else {
      const phrase = word.split(/[^a-z0-9]+/).filter(Boolean).join(' ');
      if (phrase && joined.includes(` ${phrase} `)) return raw;
    }
  }
  return null;
}

function isShouting(text, { percent, minLetters }) {
  const letters = stripNoise(text).replace(/[^\p{L}]/gu, '');
  if (letters.length < minLetters) return false;
  const upper = letters.replace(/[^\p{Lu}]/gu, '').length;
  return (upper / letters.length) * 100 >= percent;
}

/** @returns {{rule: 'mot'|'majuscules'|'invitation', label: string, notice: string}|null} */
function detectViolation(content, cfg) {
  if (!content) return null;
  if (findForbiddenWord(content, cfg.words)) {
    return { rule: 'mot', label: 'mot interdit', notice: 'ton message contenait un mot interdit.' };
  }
  if (cfg.invites && INVITE_REGEX.test(content)) {
    return { rule: 'invitation', label: 'invitation Discord', notice: 'les invitations vers d\'autres serveurs sont interdites ici.' };
  }
  if (cfg.caps.enabled && isShouting(content, cfg.caps)) {
    return { rule: 'majuscules', label: 'trop de MAJUSCULES', notice: 'merci d\'écrire sans tout mettre en majuscules.' };
  }
  return null;
}

/**
 * À appeler pour chaque message d'un membre non modérateur.
 * @returns {Promise<boolean>} true si le message a été traité (supprimé) : il faut alors arrêter les autres contrôles.
 */
async function applyAutomod(message, member, settings) {
  const cfg = readAutomod(settings);
  if (!cfg.words.length && !cfg.caps.enabled && !cfg.invites) return false;

  const violation = detectViolation(message.content, cfg);
  if (!violation) return false;

  await message.delete().catch(() => null);

  let sanction = '';
  if (cfg.sanctions.enabled) {
    const warnings = addWarning(message.guild.id, member.id, `Automod : ${violation.label}`, 'Automod');
    const count = warnings.length;

    if (cfg.sanctions.kickAfter > 0 && count >= cfg.sanctions.kickAfter && member.kickable) {
      await member.kick(`Automod : ${count} infractions`).catch(() => null);
      clearWarnings(message.guild.id, member.id);
      sanction = `expulsion (${count} infractions)`;
    } else if (count >= cfg.sanctions.muteAfter && member.moderatable) {
      await member.timeout(cfg.sanctions.muteMs, `Automod : ${count} infractions`).catch(() => null);
      if (cfg.sanctions.kickAfter === 0) clearWarnings(message.guild.id, member.id);
      sanction = `mute (${count} infractions)`;
    } else {
      sanction = `avertissement ${count}/${cfg.sanctions.muteAfter}`;
    }
  }

  const notice = await message.channel
    .send(`🚫 ${member}, ${violation.notice}${sanction ? ` (${sanction})` : ''}`)
    .catch(() => null);
  if (notice) setTimeout(() => notice.delete().catch(() => null), 8000);

  await sendModLog(message.client, {
    guildId: message.guild.id,
    action: `🤖 Automod : ${violation.label}`,
    target: `${message.author.tag} (${message.author.id})`,
    moderator: 'Automatique (automod)',
    reason: `${violation.rule === 'mot' ? '(contenu masqué)' : message.content.slice(0, 200)}${sanction ? ` — Sanction : ${sanction}` : ''}`,
    color: config.colors.warning,
  });
  return true;
}

module.exports = { DEFAULTS, readAutomod, findForbiddenWord, isShouting, detectViolation, applyAutomod };
