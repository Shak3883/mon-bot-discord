// events/messageCreate.js
// Se déclenche à chaque message envoyé. C'est ici que vivent l'anti-spam, le honeypot,
// le filtre de liens et le gain d'XP/pièces (économie).

const config = require('../config');
const { registerMessageAndCheckSpam, resetHistory } = require('../utils/antiSpam');
const { sendModLog } = require('../utils/modLog');
const { getSettings } = require('../utils/settingsStore');
const { getUser, addXp, updateUser, xpForLevel } = require('../utils/economyStore');
const { handleAiMessage } = require('../utils/aiChat');
const { applyAutomod } = require('../utils/automod');

const LINK_REGEX = /https?:\/\/([a-z0-9.-]+)/gi;

// Anti-triche : un membre ne gagne de l'XP/des pièces qu'une fois toutes les 60 secondes.
const XP_COOLDOWN_MS = 60 * 1000;
const XP_PER_MESSAGE = 15; // moyenne, un peu de hasard est ajouté
const COINS_PER_MESSAGE = 3;

module.exports = {
  name: 'messageCreate',
  once: false,

  async execute(message) {
    // On ignore les messages privés, les bots (dont nous-même) et les webhooks.
    if (!message.guild || message.author.bot) return;

    const member = message.member;
    if (!member) return;

    const settings = getSettings(message.guild.id);

    // --- Honeypot : salon piège anti-bot ---
    // N'importe qui (membre normal ou bot malveillant) qui écrit dans ce salon est banni
    // immédiatement. Ce salon doit être caché aux membres de confiance (voir /configall, catégorie Salons).
    if (settings.honeypotChannelId && message.channel.id === settings.honeypotChannelId) {
      await message.delete().catch(() => null);
      if (member.bannable) {
        await member.ban({ reason: 'Honeypot : a écrit dans le salon piège anti-bot' }).catch(() => null);
      }
      await sendModLog(message.client, {
        guildId: message.guild.id,
        action: '🍯 Honeypot déclenché',
        target: `${message.author.tag} (${message.author.id})`,
        moderator: 'Automatique (honeypot)',
        reason: 'A écrit dans le salon piège',
        color: config.colors.error,
      });
      return;
    }

    // --- IA : réponse si le message est dans le salon IA ou mentionne le bot ---
    // (lancé sans attendre pour ne pas ralentir l'XP et l'anti-spam ci-dessous)
    handleAiMessage(message, settings).catch((err) => console.error('[ia] Erreur :', err));

    // --- Économie : gain d'XP et de pièces (avec cooldown anti-triche) ---
    try {
      const user = getUser(message.guild.id, message.author.id);
      if (Date.now() - user.lastXpGain >= XP_COOLDOWN_MS) {
        const gainedXp = XP_PER_MESSAGE + Math.floor(Math.random() * 10);
        const previousLevel = user.level;
        const { leveledUp, user: updated } = addXp(message.guild.id, message.author.id, gainedXp);
        updateUser(message.guild.id, message.author.id, {
          balance: updated.balance + COINS_PER_MESSAGE,
          lastXpGain: Date.now(),
        });

        if (leveledUp) {
          message.channel
            .send(`🆙 ${member} vient de passer **niveau ${updated.level}** !`)
            .catch(() => null);
        }
      }
    } catch (err) {
      console.error('[économie] Erreur lors du gain d\'XP :', err.message);
    }

    // Les modérateurs (droit "Gérer les messages") ne sont pas soumis à l'anti-spam ni au filtre de liens.
    if (member.permissions.has('ManageMessages')) return;

    // --- Filtre de liens ---
    // Deux listes indépendantes, configurables avec /configall, catégorie Liens :
    //  - liste noire (blockedLinks) : ces domaines précis sont TOUJOURS supprimés.
    //  - liste blanche (allowedLinks) : si elle contient au moins un domaine, SEULS ceux-là
    //    sont autorisés (tout le reste est supprimé). Si elle est vide, pas de restriction
    //    générale (à part la liste noire).
    if (settings.allowedLinks.length > 0 || settings.blockedLinks.length > 0) {
      const foundDomains = [...message.content.matchAll(LINK_REGEX)].map((m) => m[1].toLowerCase());

      const matchesList = (domain, list) => list.some((d) => domain === d || domain.endsWith(`.${d}`));

      const blockedDomain = foundDomains.find((domain) => matchesList(domain, settings.blockedLinks));
      const whitelistViolation =
        settings.allowedLinks.length > 0 && foundDomains.some((domain) => !matchesList(domain, settings.allowedLinks));

      if (blockedDomain || whitelistViolation) {
        await message.delete().catch(() => null);

        const reasonText = blockedDomain
          ? `le domaine **${blockedDomain}** est bloqué ici`
          : `seuls ces domaines sont autorisés : ${settings.allowedLinks.join(', ')}`;

        const warning = await message.channel.send(`🚫 ${member}, ${reasonText}.`).catch(() => null);
        if (warning) setTimeout(() => warning.delete().catch(() => null), 8000);

        await sendModLog(message.client, {
          guildId: message.guild.id,
          action: blockedDomain ? '🔗 Lien bloqué supprimé' : '🔗 Lien non autorisé supprimé',
          target: `${message.author.tag} (${message.author.id})`,
          moderator: 'Automatique (filtre de liens)',
          reason: message.content.slice(0, 200),
          color: config.colors.warning,
        });
        return;
      }
    }

    // --- Automod : mots interdits, MAJUSCULES, invitations Discord (réglages : /automod) ---
    if (await applyAutomod(message, member, settings)) return;

    // --- Anti-spam ---
    const tooManyMentions = message.mentions.users.size + message.mentions.roles.size > config.antiSpam.maxMentions;
    const floodDetected = registerMessageAndCheckSpam(message.guild.id, member.id);

    if (!tooManyMentions && !floodDetected) return;

    const reason = tooManyMentions
      ? `Trop de mentions dans un seul message (${message.mentions.users.size + message.mentions.roles.size})`
      : `Envoi de plus de ${config.antiSpam.maxMessages} messages en moins de ${config.antiSpam.windowMs / 1000}s`;

    resetHistory(message.guild.id, member.id);

    // On supprime le message fautif (silencieusement, s'il échoue on continue quand même).
    await message.delete().catch(() => null);

    // On met le membre en timeout s'il n'est pas déjà protégé contre ça.
    if (member.moderatable) {
      await member.timeout(config.antiSpam.timeoutMs, `Anti-spam : ${reason}`).catch(() => null);
    }

    // Petit message d'avertissement dans le salon, qui s'efface tout seul après 8s.
    const warning = await message.channel
      .send(`🚫 ${member} a été mis en sourdine automatiquement pour spam. (${reason})`)
      .catch(() => null);
    if (warning) setTimeout(() => warning.delete().catch(() => null), 8000);

    await sendModLog(message.client, {
      guildId: message.guild.id,
      action: '🚫 Anti-spam déclenché',
      target: `${member.user.tag} (${member.id})`,
      moderator: 'Automatique (anti-spam)',
      reason,
      color: config.colors.error,
    });
  },
};
