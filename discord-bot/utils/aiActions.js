// utils/aiActions.js
// Actions Discord proposées par l'IA. Les actions réelles gardent une confirmation
// explicite et les permissions sont recontrôlées au moment où le bouton est utilisé.

const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  PermissionFlagsBits,
} = require('discord.js');
const aiControl = require('./aiControl');

const pending = new Map();
const ACTION_TTL_MS = 90 * 1000;

function safeText(value, max = 500) {
  return String(value || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
}

function actionSummary(action, targetChannelName, targetUserName) {
  switch (action?.type) {
    case 'create_text_channel':
      return `Créer le salon texte **#${safeText(action.name, 90)}**${action.category ? ` dans **${safeText(action.category, 90)}**` : ''}`;
    case 'create_category':
      return `Créer la catégorie **${safeText(action.name, 90)}**`;
    case 'create_role':
      return `Créer le rôle **${safeText(action.name, 90)}** sans permission spéciale`;
    case 'assign_role':
      return `Attribuer le rôle **${safeText(action.roleName, 90)}** à **${safeText(targetUserName || 'membre sélectionné', 90)}**`;
    case 'set_slowmode':
      return `Régler le mode lent de ce salon à **${Math.max(0, Math.min(21600, Number(action.seconds) || 0))} seconde(s)**`;
    case 'send_message':
      return `Envoyer un message dans **#${safeText(targetChannelName || 'salon sélectionné', 90)}** :\n> ${safeText(action.content, 900)}`;
    default:
      return null;
  }
}

function createConfirmation({
  action,
  guildId,
  channelId,
  targetChannelName,
  targetUserName,
  requestedBy,
  mentionedUserIds = [],
  allowedChannelIds = [],
  replyText = '',
}) {
  if (!action || typeof action !== 'object') return null;

  const allowedFields = {
    create_text_channel: ['type', 'name', 'category'],
    create_category: ['type', 'name'],
    create_role: ['type', 'name', 'color'],
    assign_role: ['type', 'roleName', 'userId'],
    set_slowmode: ['type', 'seconds'],
    send_message: ['type', 'content', 'channelId'],
  }[action.type];
  if (!allowedFields) return null;

  const cleanAction = {};
  for (const field of allowedFields) cleanAction[field] = action[field];

  // Le salon cible vient d'un canal réellement présent dans le serveur, jamais d'un ID inventé.
  let targetChannelId = null;
  if (action.type === 'send_message') {
    targetChannelId = String(action.channelId || channelId);
    if (!allowedChannelIds.includes(targetChannelId)) return null;
    cleanAction.channelId = targetChannelId;
  }

  if (action.type === 'assign_role' && !mentionedUserIds.includes(String(action.userId || ''))) {
    return null;
  }

  const summary = actionSummary(cleanAction, targetChannelName, targetUserName);
  if (!summary) return null;

  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 9)}`;
  pending.set(id, {
    action: cleanAction,
    guildId,
    channelId,
    targetChannelId,
    requestedBy,
    mentionedUserIds: [...new Set(mentionedUserIds)],
    expiresAt: Date.now() + ACTION_TTL_MS,
  });

  const timer = setTimeout(() => pending.delete(id), ACTION_TTL_MS);
  if (typeof timer.unref === 'function') timer.unref();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`ai_action_confirm:${id}`).setLabel('Confirmer').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`ai_action_cancel:${id}`).setLabel('Annuler').setStyle(ButtonStyle.Secondary),
  );

  return {
    content: `🤖 ${safeText(replyText || 'Voici ce que je te propose.', 700)}\n\n⚙️ **Action à effectuer :** ${summary}\n\nVérifie le résumé avant de confirmer. Cette proposition expire dans 90 secondes. Seule la personne qui l'a demandée peut la valider.`,
    components: [row],
    allowedMentions: { parse: [] },
  };
}


function createCommandConfirmation({ action, summary, guildId, channelId, requestedBy, replyText = '' }) {
  if (!action || action.type !== 'run_command' || !action.name || !summary) return null;
  const cleanAction = {
    type: 'run_command',
    name: String(action.name).slice(0, 80),
    subcommand: action.subcommand ? String(action.subcommand).slice(0, 80) : null,
    options: action.options && typeof action.options === 'object' && !Array.isArray(action.options)
      ? action.options
      : {},
  };

  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 9)}`;
  pending.set(id, {
    action: cleanAction,
    kind: 'command',
    guildId,
    channelId,
    requestedBy,
    expiresAt: Date.now() + ACTION_TTL_MS,
  });

  const timer = setTimeout(() => pending.delete(id), ACTION_TTL_MS);
  if (typeof timer.unref === 'function') timer.unref();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`ai_action_confirm:${id}`).setLabel('Confirmer').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`ai_action_cancel:${id}`).setLabel('Annuler').setStyle(ButtonStyle.Secondary),
  );

  return {
    content: `🤖 ${safeText(replyText || 'Je peux lancer cette commande.', 700)}\n\n⚙️ **Commande à exécuter :**\n${summary}\n\nVérifie les paramètres. Cette proposition expire dans 90 secondes ; seule la personne qui l’a demandée peut la confirmer.`,
    components: [row],
    allowedMentions: { parse: [] },
  };
}

async function requirePermission(interaction, permission) {
  const guild = interaction.guild;
  const actor = await guild.members.fetch(interaction.user.id);
  const botMember = guild.members.me || await guild.members.fetch(interaction.client.user.id);
  if (!actor.permissions.has(permission)) {
    throw new Error('Tu n’as pas la permission Discord nécessaire pour cette action.');
  }
  if (!botMember.permissions.has(permission)) {
    throw new Error('C0dBot n’a pas la permission Discord nécessaire pour cette action.');
  }
  return { actor, botMember };
}

function cleanChannelName(value) {
  return safeText(value, 90)
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^\p{L}\p{N}_-]/gu, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 90);
}

function cleanRoleName(value) {
  return safeText(value, 90);
}

async function executeAction(interaction, item) {
  const guild = interaction.guild;
  const action = item.action;

  if (action.type === 'send_message') {
    const content = safeText(action.content, 1800);
    if (!content) throw new Error('Le message proposé est vide.');
    if (/@everyone|@here/i.test(content)) throw new Error('Les mentions @everyone et @here sont interdites pour les actions IA.');

    const targetId = item.targetChannelId || action.channelId || item.channelId;
    const channel = await guild.channels.fetch(targetId).catch(() => null);
    if (!channel || channel.guildId !== guild.id || !channel.isTextBased?.() || channel.isThread?.() || typeof channel.send !== 'function') {
      throw new Error('Le salon demandé est introuvable ou ne permet pas de publier un message.');
    }

    const actor = await guild.members.fetch(interaction.user.id);
    if (!actor.permissions.has(PermissionFlagsBits.Administrator)) {
      throw new Error('La publication par /say est réservée aux administrateurs de ce serveur.');
    }
    const botMember = guild.members.me || await guild.members.fetch(interaction.client.user.id);
    const actorPermissions = channel.permissionsFor(actor);
    const botPermissions = channel.permissionsFor(botMember);
    if (!actorPermissions?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) {
      throw new Error(`Tu ne peux pas voir et écrire dans #${channel.name}.`);
    }
    if (!botPermissions?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) {
      throw new Error(`C0dBot ne peut pas écrire dans #${channel.name}. Vérifie ses permissions dans ce salon.`);
    }

    await channel.send({ content, allowedMentions: { parse: [] } });
    return `Message envoyé dans #${channel.name}.`;
  }

  if (action.type === 'create_text_channel') {
    await requirePermission(interaction, PermissionFlagsBits.ManageChannels);
    const name = cleanChannelName(action.name);
    if (!name) throw new Error('Le nom du salon est invalide.');
    const existing = guild.channels.cache.find((channel) => channel.type === ChannelType.GuildText && channel.name === name);
    if (existing) throw new Error(`Le salon #${name} existe déjà.`);
    let parent;
    if (action.category) {
      const wanted = safeText(action.category, 90).toLocaleLowerCase('fr');
      parent = guild.channels.cache.find((channel) => channel.type === ChannelType.GuildCategory && channel.name.toLocaleLowerCase('fr') === wanted);
      if (!parent) throw new Error(`Je ne trouve pas la catégorie « ${safeText(action.category, 90)} ».`);
    }
    const channel = await guild.channels.create({
      name,
      type: ChannelType.GuildText,
      parent: parent?.id,
      reason: `Action demandée à C0dBot par ${interaction.user.tag}`,
    });
    return `Salon ${channel} créé.`;
  }

  if (action.type === 'create_category') {
    await requirePermission(interaction, PermissionFlagsBits.ManageChannels);
    const name = safeText(action.name, 90);
    if (!name) throw new Error('Le nom de la catégorie est invalide.');
    const existing = guild.channels.cache.find((channel) => channel.type === ChannelType.GuildCategory && channel.name.toLocaleLowerCase('fr') === name.toLocaleLowerCase('fr'));
    if (existing) throw new Error(`La catégorie « ${name} » existe déjà.`);
    const category = await guild.channels.create({ name, type: ChannelType.GuildCategory, reason: `Action demandée à C0dBot par ${interaction.user.tag}` });
    return `Catégorie **${category.name}** créée.`;
  }

  if (action.type === 'create_role') {
    const { botMember } = await requirePermission(interaction, PermissionFlagsBits.ManageRoles);
    const name = cleanRoleName(action.name);
    if (!name) throw new Error('Le nom du rôle est invalide.');
    if (guild.roles.cache.some((role) => role.name.toLocaleLowerCase('fr') === name.toLocaleLowerCase('fr'))) {
      throw new Error(`Le rôle « ${name} » existe déjà.`);
    }
    const colorInput = typeof action.color === 'string' && /^#?[0-9a-fA-F]{6}$/.test(action.color) ? action.color.replace('#', '') : null;
    const role = await guild.roles.create({
      name,
      color: colorInput ? Number.parseInt(colorInput, 16) : undefined,
      permissions: [],
      reason: `Action demandée à C0dBot par ${interaction.user.tag}`,
    });
    if (!botMember.permissions.has(PermissionFlagsBits.ManageRoles)) throw new Error('C0dBot ne peut pas gérer les rôles sur ce serveur.');
    return `Rôle **${role.name}** créé sans permissions spéciales.`;
  }

  if (action.type === 'assign_role') {
    const { actor, botMember } = await requirePermission(interaction, PermissionFlagsBits.ManageRoles);
    const userId = String(action.userId || '');
    if (!item.mentionedUserIds.includes(userId)) throw new Error('Je n’ai pas pu identifier ce membre avec certitude. Mentionne-le ou précise son pseudo.');
    const target = await guild.members.fetch(userId).catch(() => null);
    if (!target) throw new Error('Le membre identifié n’est pas sur ce serveur.');
    const wantedRole = safeText(action.roleName, 90).toLocaleLowerCase('fr');
    const role = guild.roles.cache.find((candidate) => candidate.name.toLocaleLowerCase('fr') === wantedRole);
    if (!role) throw new Error(`Je ne trouve pas le rôle « ${safeText(action.roleName, 90)} ».`);
    if (role.id === guild.id || role.managed || !role.editable) throw new Error('Ce rôle ne peut pas être attribué par le bot.');
    if (actor.id !== guild.ownerId && actor.roles.highest.comparePositionTo(role) <= 0) throw new Error('Ton rôle le plus élevé doit être placé au-dessus du rôle à attribuer.');
    if (botMember.roles.highest.comparePositionTo(role) <= 0) throw new Error('Place le rôle de C0dBot au-dessus du rôle à attribuer.');
    if (target.roles.cache.has(role.id)) throw new Error(`${target.user.tag} possède déjà ce rôle.`);
    await target.roles.add(role, `Action demandée à C0dBot par ${interaction.user.tag}`);
    return `Le rôle **${role.name}** a été attribué à ${target.user.tag}.`;
  }

  if (action.type === 'set_slowmode') {
    await requirePermission(interaction, PermissionFlagsBits.ManageChannels);
    const seconds = Number(action.seconds);
    if (!Number.isInteger(seconds) || seconds < 0 || seconds > 21600) throw new Error('Le mode lent doit être compris entre 0 et 21600 secondes.');
    const channel = await guild.channels.fetch(item.channelId).catch(() => null);
    if (!channel?.setRateLimitPerUser) throw new Error('Le salon actuel ne prend pas en charge le mode lent.');
    await channel.setRateLimitPerUser(seconds, `Action demandée à C0dBot par ${interaction.user.tag}`);
    return seconds === 0 ? 'Mode lent désactivé.' : `Mode lent réglé sur ${seconds} seconde(s).`;
  }

  throw new Error('Cette action n’est pas autorisée pour l’IA.');
}

async function handleButton(interaction) {
  const [kind, id] = interaction.customId.split(':');
  const item = pending.get(id);
  if (!item || Date.now() > item.expiresAt) {
    pending.delete(id);
    return interaction.reply({ content: '⌛ Cette proposition a expiré. Demande à nouveau à C0dBot.', ephemeral: true });
  }
  if (interaction.user.id !== item.requestedBy) {
    return interaction.reply({ content: '❌ Seule la personne qui a demandé cette action peut confirmer.', ephemeral: true });
  }
  if (kind === 'ai_action_cancel') {
    pending.delete(id);
    if (item.action?.type === 'run_command') {
      require('./ai').rememberCommandResult({
        guildId: item.guildId,
        channelId: item.channelId,
        commandName: `${item.action.name}${item.action.subcommand ? ` ${item.action.subcommand}` : ''}`,
        responses: ['L’utilisateur a annulé la confirmation.'],
        status: 'annulée',
      });
    }
    return interaction.update({ content: '↩️ Action annulée.', components: [] });
  }
  if (!aiControl.isGloballyEnabled()) {
    pending.delete(id);
    return interaction.update({ content: '🛑 L’IA est désactivée par le propriétaire. Action annulée.', components: [] });
  }

  pending.delete(id);
  await interaction.deferUpdate();
  try {
    if (!interaction.guild || interaction.guild.id !== item.guildId) throw new Error('Cette action ne correspond plus au serveur d’origine.');
    if (item.channelId && interaction.channelId !== item.channelId) throw new Error('Cette confirmation doit être utilisée dans le salon où C0dBot a proposé l’action.');

    if (item.action?.type === 'run_command') {
      const runner = require('./aiCommandRunner');
      const member = await interaction.guild.members.fetch(interaction.user.id);
      const result = await runner.executeCommand({
        client: interaction.client,
        guild: interaction.guild,
        user: interaction.user,
        member,
        channel: interaction.channel,
        action: item.action,
      });

      const responses = result.responses.length
        ? result.responses
        : [{ content: `✅ La commande /${result.prepared.name} a été exécutée.` }];
      for (const payload of responses) {
        await interaction.channel.send(payload).catch((sendError) => {
          console.warn('[ia] Impossible d’afficher le résultat de la commande IA :', sendError.message);
        });
      }
      require('./ai').rememberCommandResult({
        guildId: item.guildId,
        channelId: item.channelId,
        commandName: `${result.prepared.name}${result.prepared.subcommand ? ` ${result.prepared.subcommand}` : ''}`,
        responses,
      });
      await interaction.editReply({
        content: `✅ Commande **/${result.prepared.name}${result.prepared.subcommand ? ` ${result.prepared.subcommand}` : ''}** exécutée.`,
        components: [],
        allowedMentions: { parse: [] },
      });
      return;
    }

    const result = await executeAction(interaction, item);
    await interaction.editReply({ content: `✅ ${result}`, components: [], allowedMentions: { parse: [] } });
  } catch (error) {
    await interaction.editReply({ content: `❌ ${safeText(error.message, 1500)}`, components: [] }).catch(() => null);
  }
}


function normalizeVoiceConfirmation(value) {
  return String(value || '')
    .toLocaleLowerCase('fr')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Confirme/annule une action en attente depuis le vocal.
 * On exige un verbe explicite (« confirme », « valide », « annule »), jamais un simple « oui ».
 * La demande doit venir du même utilisateur, dans le même serveur et le même salon.
 */
async function handleVoiceConfirmation({ guild, client, user, channel, content }) {
  const phrase = normalizeVoiceConfirmation(content);
  const confirm = /^(?:je confirme|je confirme l action|confirme|confirmer|confirme l action|vas y confirme|oui confirme|je valide|valide|valider|execute|executer|lance l action)$/i.test(phrase);
  const cancel = /^(?:j annule|annule|annuler|annule l action|annule ca|laisse tomber)$/i.test(phrase);
  if (!confirm && !cancel) return { handled: false };

  const matching = [...pending.entries()].filter(([, item]) =>
    item.guildId === guild?.id
    && item.channelId === channel?.id
    && item.requestedBy === user?.id
    && Date.now() <= item.expiresAt,
  );
  if (!matching.length) {
    return { handled: true, text: 'Je ne trouve aucune action en attente de ta confirmation dans ce salon.' };
  }
  if (matching.length > 1) {
    return { handled: true, text: 'Il y a plusieurs actions en attente. Utilise le bouton de confirmation correspondant pour éviter toute erreur.' };
  }

  const [id, item] = matching[0];
  pending.delete(id);

  if (cancel) {
    if (item.action?.type === 'run_command') {
      require('./ai').rememberCommandResult({
        guildId: item.guildId,
        channelId: item.channelId,
        commandName: `${item.action.name}${item.action.subcommand ? ` ${item.action.subcommand}` : ''}`,
        responses: ['L’utilisateur a annulé la confirmation vocale.'],
        status: 'annulée',
      });
    }
    return { handled: true, text: 'D’accord, j’annule cette action.' };
  }

  if (!aiControl.isGloballyEnabled()) {
    return { handled: true, text: 'L’IA est désactivée. Je n’exécute pas cette action.' };
  }

  const interaction = { guild, client, user, channel, channelId: channel.id };
  try {
    if (item.action?.type === 'run_command') {
      const runner = require('./aiCommandRunner');
      const member = await guild.members.fetch(user.id);
      const result = await runner.executeCommand({
        client,
        guild,
        user,
        member,
        channel,
        action: item.action,
      });
      const responses = result.responses.length
        ? result.responses
        : [{ content: `✅ La commande /${result.prepared.name} a été exécutée.` }];
      for (const payload of responses) {
        await channel.send({ ...payload, allowedMentions: payload.allowedMentions || { parse: [] } });
      }
      require('./ai').rememberCommandResult({
        guildId: item.guildId,
        channelId: item.channelId,
        commandName: `${result.prepared.name}${result.prepared.subcommand ? ` ${result.prepared.subcommand}` : ''}`,
        responses,
      });
      const spokenDetails = responses
        .map((payload) => typeof payload?.content === 'string' ? payload.content : '')
        .filter(Boolean)
        .join(' ')
        .replace(/\s+/g, ' ')
        .slice(0, 650);
      return {
        handled: true,
        text: `C’est fait. ${spokenDetails || `La commande /${result.prepared.name}${result.prepared.subcommand ? ` ${result.prepared.subcommand}` : ''} a été exécutée.`}`,
      };
    }

    const result = await executeAction(interaction, item);
    return { handled: true, text: `C’est fait. ${result}` };
  } catch (error) {
    return { handled: true, text: `Je n’ai pas exécuté l’action : ${safeText(error.message, 700)}` };
  }
}

function clearPending() {
  pending.clear();
}

module.exports = { createConfirmation, createCommandConfirmation, handleButton, handleVoiceConfirmation, clearPending };
