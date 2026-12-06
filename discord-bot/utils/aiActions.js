// utils/aiActions.js
// Actions Discord proposées par l'IA. Toutes les modifications de serveur
// passent par une confirmation humaine et par une nouvelle vérification des permissions.

const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  PermissionFlagsBits,
} = require('discord.js');
const aiControl = require('./aiControl');

const pending = new Map();
const ACTION_TTL_MS = 60 * 1000;

function safeText(value, max = 500) {
  return String(value || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
}

function actionSummary(action) {
  switch (action?.type) {
    case 'create_text_channel': return `Créer le salon texte **#${safeText(action.name, 90)}**${action.category ? ` dans **${safeText(action.category, 90)}**` : ''}`;
    case 'create_category': return `Créer la catégorie **${safeText(action.name, 90)}**`;
    case 'create_role': return `Créer le rôle **${safeText(action.name, 90)}** sans permission spéciale`;
    case 'assign_role': return `Attribuer le rôle **${safeText(action.roleName, 90)}** au membre mentionné`;
    case 'set_slowmode': return `Régler le mode lent de ce salon à **${Math.max(0, Math.min(21600, Number(action.seconds) || 0))} seconde(s)**`;
    case 'send_message': return `Envoyer ce message dans ce salon :\n> ${safeText(action.content, 900)}`;
    default: return null;
  }
}

function createConfirmation({ action, guildId, channelId, requestedBy, mentionedUserIds = [], replyText = '' }) {
  const summary = actionSummary(action);
  if (!summary) return null;

  // Seuls les champs explicitement prévus sont conservés dans l'action en attente.
  const allowedFields = {
    create_text_channel: ['type', 'name', 'category'],
    create_category: ['type', 'name'],
    create_role: ['type', 'name', 'color'],
    assign_role: ['type', 'roleName', 'userId'],
    set_slowmode: ['type', 'seconds'],
    send_message: ['type', 'content'],
  }[action.type];
  const cleanAction = {};
  for (const field of allowedFields) cleanAction[field] = action[field];

  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 9)}`;
  pending.set(id, {
    action: cleanAction,
    guildId,
    channelId,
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
    content: `🤖 ${safeText(replyText || 'Je peux effectuer cette action.') }\n\n⚙️ **Action proposée :** ${summary}\n⏳ Tu as 60 secondes pour confirmer. Seul l'auteur de la demande peut valider.`,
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
    const channel = await guild.channels.fetch(item.channelId);
    if (!channel?.isTextBased() || !channel.send) throw new Error('Le salon de départ est introuvable ou ne permet pas d’écrire.');
    await channel.send({ content, allowedMentions: { parse: [] } });
    return 'Message envoyé.';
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
    const channel = await guild.channels.create({ name, type: ChannelType.GuildText, parent: parent?.id, reason: `Action demandée à C0dBot par ${interaction.user.tag}` });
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
      permissions: [], // L'IA ne peut jamais créer un rôle administrateur.
      reason: `Action demandée à C0dBot par ${interaction.user.tag}`,
    });
    if (!botMember.permissions.has(PermissionFlagsBits.ManageRoles)) throw new Error('C0dBot ne peut pas gérer les rôles sur ce serveur.');
    return `Rôle **${role.name}** créé sans permissions spéciales.`;
  }

  if (action.type === 'assign_role') {
    const { actor, botMember } = await requirePermission(interaction, PermissionFlagsBits.ManageRoles);
    const userId = String(action.userId || '');
    if (!item.mentionedUserIds.includes(userId)) throw new Error('Pour attribuer un rôle, mentionne directement le membre dans ta demande.');
    const target = await guild.members.fetch(userId).catch(() => null);
    if (!target) throw new Error('Le membre mentionné n’est pas sur ce serveur.');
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
    const channel = await guild.channels.fetch(item.channelId);
    if (!channel?.setRateLimitPerUser) throw new Error('Ce salon ne prend pas en charge le mode lent.');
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
    const result = await executeAction(interaction, item);
    await interaction.editReply({ content: `✅ ${result}`, components: [], allowedMentions: { parse: [] } });
  } catch (error) {
    await interaction.editReply({ content: `❌ ${safeText(error.message, 1500)}`, components: [] }).catch(() => null);
  }
}

function clearPending() {
  pending.clear();
}

module.exports = { createConfirmation, handleButton, clearPending };
