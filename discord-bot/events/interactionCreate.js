// events/interactionCreate.js
// Se déclenche à chaque interaction : commande slash, clic sur un bouton, menu déroulant,
// ou envoi d'un formulaire (modal).

const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  StringSelectMenuBuilder,
  ChannelType,
  PermissionFlagsBits,
} = require('discord.js');
const config = require('../config');
const { getSettings } = require('../utils/settingsStore');
const { findOpenTicketChannel, createTicket, getTicket, removeTicket } = require('../utils/ticketStore');
const { addParticipant, getGiveaway } = require('../utils/giveawayStore');
const { sendModLog } = require('../utils/modLog');
const { resolveMember, resolveRole, resolveChannel } = require('../utils/resolve');
const aiActions = require('../utils/aiActions');
const { BUTTON_PREFIX: VERIF_PREFIX, handleVerificationButton } = require('../utils/verification');

module.exports = {
  name: 'interactionCreate',
  once: false,

  async execute(interaction) {
    try {
      // Await each handler so asynchronous command errors reach this catch block.
      if (interaction.isChatInputCommand()) return await handleCommand(interaction);
      if (interaction.isButton()) return await handleButton(interaction);
      if (interaction.isModalSubmit()) return await handleModal(interaction);
      if (interaction.isStringSelectMenu()) return await handleSelectMenu(interaction);
      if (interaction.isChannelSelectMenu()) return await handleChannelSelectMenu(interaction);
      if (interaction.isRoleSelectMenu()) return await handleRoleSelectMenu(interaction);
    } catch (err) {
      console.error('Erreur dans interactionCreate :', err);
      const errorMessage = { content: '❌ Une erreur est survenue pendant le traitement. Consulte les logs Render pour le détail.', ephemeral: true };
      if (interaction.deferred) {
        await interaction.editReply({ content: errorMessage.content }).catch(() => null);
      } else if (interaction.replied) {
        await interaction.followUp(errorMessage).catch(() => null);
      } else {
        await interaction.reply(errorMessage).catch(() => null);
      }
    }
  },
};

async function handleCommand(interaction) {
  const command = interaction.client.commands.get(interaction.commandName);
  if (!command) {
    console.warn(`Commande inconnue : ${interaction.commandName}`);
    return;
  }
  await command.execute(interaction);
}

async function handleButton(interaction) {
  if (interaction.customId.startsWith('ai_action_confirm:') || interaction.customId.startsWith('ai_action_cancel:')) {
    return aiActions.handleButton(interaction);
  }
  if (interaction.customId === 'ticket_open') return openTicketModal(interaction);
  if (interaction.customId === 'ticket_close') return closeTicket(interaction);
  if (interaction.customId === 'giveaway_enter') return enterGiveaway(interaction);
  if (interaction.customId.startsWith('rolereact_')) return toggleReactionRole(interaction);
  if (interaction.customId.startsWith(VERIF_PREFIX)) return handleVerificationButton(interaction);
  if (interaction.customId.startsWith('quiz_')) return answerQuiz(interaction);
  if (interaction.customId.startsWith('delete_all_')) {
    const command = interaction.client.commands.get('delete-all');
    if (command?.handleButton) return command.handleButton(interaction);
  }
  if (interaction.customId.startsWith('gererserv::continue::')) return handleGererServContinueButton(interaction);
  if (interaction.customId.startsWith('cfgall::')) {
    const command = interaction.client.commands.get('configall');
    if (command?.handleButton) return command.handleButton(interaction);
  }
}

async function handleModal(interaction) {
  if (interaction.customId === 'ticket_modal') return createTicketChannel(interaction);
  if (interaction.customId === 'bug_modal') return submitBugReport(interaction);
  if (interaction.customId.startsWith('gererserv::search::')) return handleGererServSearchModal(interaction);
  if (interaction.customId.startsWith('gererserv::modal2::')) return handleGererServModal2(interaction);
  if (interaction.customId.startsWith('cfgall::')) {
    const command = interaction.client.commands.get('configall');
    if (command?.handleModal) return command.handleModal(interaction);
  }
}

async function handleSelectMenu(interaction) {
  if (interaction.customId === 'help_select') return showHelpCategory(interaction);
  if (interaction.customId === 'gererserv::pickguild') return handleGererServPickGuild(interaction);
  if (interaction.customId.startsWith('gererserv::pickaction::')) return handleGererServPickAction(interaction);
  if (interaction.customId.startsWith('gererserv::ent::')) return handleGererServEntitySelect(interaction);
  if (interaction.customId.startsWith('cfgall::')) {
    const command = interaction.client.commands.get('configall');
    if (command?.handleStringSelect) return command.handleStringSelect(interaction);
  }
}

async function handleChannelSelectMenu(interaction) {
  if (interaction.customId.startsWith('cfgall::')) {
    const command = interaction.client.commands.get('configall');
    if (command?.handleChannelSelect) return command.handleChannelSelect(interaction);
  }
}

async function handleRoleSelectMenu(interaction) {
  if (interaction.customId.startsWith('cfgall::')) {
    const command = interaction.client.commands.get('configall');
    if (command?.handleRoleSelect) return command.handleRoleSelect(interaction);
  }
}

// --- TICKETS ---

async function openTicketModal(interaction) {
  const existingChannelId = findOpenTicketChannel(interaction.guild.id, interaction.user.id);
  if (existingChannelId) {
    return interaction.reply({
      content: `❌ Tu as déjà un ticket ouvert : <#${existingChannelId}>`,
      ephemeral: true,
    });
  }

  const modal = new ModalBuilder().setCustomId('ticket_modal').setTitle('Ouvrir un ticket');

  const reasonInput = new TextInputBuilder()
    .setCustomId('ticket_reason')
    .setLabel('Pourquoi ouvres-tu ce ticket ?')
    .setStyle(TextInputStyle.Paragraph)
    .setMaxLength(500)
    .setRequired(true);

  modal.addComponents(new ActionRowBuilder().addComponents(reasonInput));
  await interaction.showModal(modal);
}

async function createTicketChannel(interaction) {
  const settings = getSettings(interaction.guild.id);
  if (!settings.ticketCategoryId) {
    return interaction.reply({ content: '❌ La catégorie des tickets n\'est pas configurée (demande à un admin de faire `/configall` (catégorie Tickets)).', ephemeral: true });
  }

  const reason = interaction.fields.getTextInputValue('ticket_reason');
  const safeName = interaction.user.username.toLowerCase().replace(/[^a-z0-9]/g, '-').slice(0, 20) || 'membre';

  const permissionOverwrites = [
    { id: interaction.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    {
      id: interaction.user.id,
      allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory],
    },
    {
      id: interaction.guild.members.me.id,
      allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageChannels],
    },
  ];
  if (settings.ticketStaffRoleId) {
    permissionOverwrites.push({
      id: settings.ticketStaffRoleId,
      allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory],
    });
  }

  const channel = await interaction.guild.channels.create({
    name: `ticket-${safeName}`,
    type: ChannelType.GuildText,
    parent: settings.ticketCategoryId,
    permissionOverwrites,
  });

  createTicket(channel.id, interaction.guild.id, interaction.user.id);

  const embed = new EmbedBuilder()
    .setColor(config.colors.info)
    .setTitle('🎫 Nouveau ticket')
    .addFields(
      { name: 'Ouvert par', value: `${interaction.user}` },
      { name: 'Raison', value: reason },
    )
    .setTimestamp();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('ticket_close').setLabel('Fermer le ticket').setStyle(ButtonStyle.Danger).setEmoji('🔒'),
  );

  const staffMention = settings.ticketStaffRoleId ? `<@&${settings.ticketStaffRoleId}> ` : '';
  await channel.send({ content: `${staffMention}${interaction.user}`, embeds: [embed], components: [row] });

  await interaction.reply({ content: `✅ Ton ticket a été créé : ${channel}`, ephemeral: true });
}

async function closeTicket(interaction) {
  const ticket = getTicket(interaction.channel.id);
  if (!ticket) {
    return interaction.reply({ content: '❌ Ce salon n\'est pas un ticket (ou a déjà été fermé).', ephemeral: true });
  }

  await interaction.reply(`🔒 Ticket fermé par ${interaction.user}. Ce salon sera supprimé dans 5 secondes...`);

  await sendModLog(interaction.client, {
    guildId: interaction.guild.id,
    action: '🔒 Ticket fermé',
    target: `<@${ticket.userId}>`,
    moderator: interaction.user.tag,
    reason: `Salon : #${interaction.channel.name}`,
    color: config.colors.warning,
  });

  removeTicket(interaction.channel.id);
  setTimeout(() => interaction.channel.delete().catch(() => null), 5000);
}

// --- GIVEAWAYS ---

async function enterGiveaway(interaction) {
  const giveaway = getGiveaway(interaction.message.id);
  if (!giveaway || giveaway.ended) {
    return interaction.reply({ content: '❌ Ce giveaway est terminé.', ephemeral: true });
  }

  const added = addParticipant(interaction.message.id, interaction.user.id);
  if (!added) {
    return interaction.reply({ content: 'ℹ️ Tu participes déjà à ce giveaway !', ephemeral: true });
  }

  const updated = getGiveaway(interaction.message.id);
  const embed = EmbedBuilder.from(interaction.message.embeds[0]).setFooter({
    text: `${updated.participants.length} participant(s)`,
  });
  await interaction.message.edit({ embeds: [embed] }).catch(() => null);

  await interaction.reply({ content: `🎉 Tu participes au giveaway pour **${giveaway.prize}** !`, ephemeral: true });
}

// --- RÔLES-RÉACTION ---

async function toggleReactionRole(interaction) {
  const roleId = interaction.customId.replace('rolereact_', '');
  const role = interaction.guild.roles.cache.get(roleId);
  if (!role) {
    return interaction.reply({ content: '❌ Ce rôle n\'existe plus.', ephemeral: true });
  }

  const member = interaction.member;
  if (member.roles.cache.has(roleId)) {
    await member.roles.remove(role).catch(() => null);
    return interaction.reply({ content: `➖ Le rôle ${role} t'a été retiré.`, ephemeral: true });
  }

  await member.roles.add(role).catch(() => null);
  return interaction.reply({ content: `➕ Le rôle ${role} t'a été donné !`, ephemeral: true });
}

// --- QUIZ ---

async function answerQuiz(interaction) {
  const [, questionIndex, optionIndex, ownerId] = interaction.customId.split('_');

  if (interaction.user.id !== ownerId) {
    return interaction.reply({ content: '❌ Ce quiz n\'est pas le tien, lance `/quiz` pour avoir le tien !', ephemeral: true });
  }

  const { QUESTIONS } = require('../commands/quiz');
  const question = QUESTIONS[Number(questionIndex)];
  const isCorrect = Number(optionIndex) === question.correct;

  const disabledRow = ActionRowBuilder.from(interaction.message.components[0]);
  disabledRow.components.forEach((btn) => btn.setDisabled(true));
  await interaction.message.edit({ components: [disabledRow] }).catch(() => null);

  await interaction.reply({
    content: isCorrect
      ? `✅ Bonne réponse ! C'était bien **${question.options[question.correct]}**.`
      : `❌ Mauvaise réponse. La bonne réponse était **${question.options[question.correct]}**.`,
    ephemeral: true,
  });
}

// --- HELP (menu déroulant) ---

async function showHelpCategory(interaction) {
  const { CATEGORIES } = require('../commands/help');
  const category = CATEGORIES[interaction.values[0]];
  if (!category) return;

  const embed = new EmbedBuilder()
    .setColor(config.colors.info)
    .setTitle(category.label)
    .setDescription(category.commands.map((c) => `\`/${c}\``).join(', '));

  await interaction.reply({ embeds: [embed], ephemeral: true });
}

// --- BUG REPORT ---

async function submitBugReport(interaction) {
  const settings = getSettings(interaction.guild.id);
  const description = interaction.fields.getTextInputValue('bug_description');
  const steps = interaction.fields.getTextInputValue('bug_steps') || 'Non précisé';

  const embed = new EmbedBuilder()
    .setColor(config.colors.warning)
    .setTitle('🐛 Nouveau rapport de bug')
    .setAuthor({ name: interaction.user.tag, iconURL: interaction.user.displayAvatarURL() })
    .addFields({ name: 'Description', value: description }, { name: 'Comment le reproduire', value: steps })
    .setTimestamp();

  const channel = settings.bugsChannelId
    ? await interaction.guild.channels.fetch(settings.bugsChannelId).catch(() => null)
    : interaction.channel;

  if (channel) await channel.send({ embeds: [embed] });

  await interaction.reply({ content: '✅ Merci, ton rapport de bug a bien été envoyé !', ephemeral: true });
}

// --- GERER-SERV (panneau de contrôle à distance, réservé au propriétaire) ---
//
// Le propriétaire choisit un serveur, puis une action. Pour chaque "entité" dont
// l'action a besoin (membre / rôle / salon), on affiche une VRAIE liste à choisir
// (construite à partir des données du serveur CIBLE, récupérées via le bot),
// plutôt que de faire taper un nom. S'il y en a trop pour tenir dans la liste
// (25 maximum, limite de Discord), une option "🔍 Autre" permet de taper un nom/ID.
//
// Limite Discord qu'on ne peut pas contourner : on ne peut pas répondre à un
// formulaire (modal) par un AUTRE formulaire. Donc si la recherche manuelle est
// utilisée et qu'il reste encore du texte à saisir après, on affiche un bouton
// "Continuer" qui, lui, peut ouvrir le formulaire suivant.

const GERERSERV_ACTIONS = {
  role_give: { label: '➕ Donner un rôle', entities: ['membre', 'role'], textFields: [] },
  role_remove: { label: '➖ Retirer un rôle', entities: ['membre', 'role'], textFields: [] },
  say: { label: '💬 Envoyer un message (say)', entities: ['salon'], textFields: ['message'] },
  dm: { label: '✉️ DM un membre', entities: ['membre'], textFields: ['message'] },
  rolesay: { label: '📨 DM tous les membres d\'un rôle', entities: ['role'], textFields: ['message'] },
  annonce: { label: '📣 Annonce', entities: ['salon'], textFields: ['titre', 'texte'] },
  kick: { label: '👢 Expulser un membre', entities: ['membre'], textFields: ['raison'] },
  ban: { label: '🔨 Bannir un membre', entities: ['membre'], textFields: ['raison'] },
  purge: { label: '🧹 Purger des messages', entities: ['salon'], textFields: ['nombre'] },
  lock: { label: '🔒 Verrouiller un salon', entities: ['salon'], textFields: [] },
  unlock: { label: '🔓 Déverrouiller un salon', entities: ['salon'], textFields: [] },
};

const GERERSERV_FIELD_LABELS = {
  message: 'Message',
  titre: 'Titre',
  texte: 'Texte',
  raison: 'Raison (optionnel)',
  nombre: 'Nombre de messages (1 à 100)',
};
const GERERSERV_LONG_FIELDS = new Set(['message', 'texte', 'raison']);

const ENTITY_NAMES = { membre: 'le membre', role: 'le rôle', salon: 'le salon' };

function checkOwner(interaction) {
  return interaction.user.id === process.env.OWNER_ID;
}

async function handleGererServPickGuild(interaction) {
  if (!checkOwner(interaction)) {
    return interaction.reply({ content: '❌ Réservé au propriétaire du bot.', ephemeral: true });
  }

  const guildId = interaction.values[0];
  const guild = interaction.client.guilds.cache.get(guildId);
  if (!guild) {
    return interaction.reply({ content: '❌ Ce serveur est introuvable (le bot l\'a peut-être quitté).', ephemeral: true });
  }

  const menu = new StringSelectMenuBuilder()
    .setCustomId(`gererserv::pickaction::${guildId}`)
    .setPlaceholder('Choisis une action...')
    .addOptions(
      Object.entries(GERERSERV_ACTIONS).map(([value, action]) => ({ label: action.label, value })),
    );

  const row = new ActionRowBuilder().addComponents(menu);

  await interaction.reply({
    content: `🎯 Serveur choisi : **${guild.name}**. Choisis une action :`,
    components: [row],
    ephemeral: true,
  });
}

async function handleGererServPickAction(interaction) {
  if (!checkOwner(interaction)) {
    return interaction.reply({ content: '❌ Réservé au propriétaire du bot.', ephemeral: true });
  }

  const guildId = interaction.customId.split('::')[2];
  const actionKey = interaction.values[0];
  if (!GERERSERV_ACTIONS[actionKey]) return;

  return gererServAdvance(interaction, { actionKey, guildId, entityIndex: 0, collected: [] });
}

// Construit la liste d'options (jusqu'à 24 vrais éléments + 1 option "recherche") pour
// un type d'entité donné, à partir des VRAIES données du serveur ciblé.
async function buildEntityOptions(guild, entityType) {
  if (entityType === 'role') {
    const roles = [...guild.roles.cache
      .filter((r) => r.id !== guild.id && !r.managed)
      .sort((a, b) => b.position - a.position)
      .values()].slice(0, 24);
    return [
      ...roles.map((r) => ({ label: r.name.slice(0, 100), value: r.id })),
      { label: '🔍 Autre (taper un nom ou ID)', value: 'SEARCH' },
    ];
  }

  if (entityType === 'salon') {
    const channels = [...guild.channels.cache
      .filter((c) => typeof c.isTextBased === 'function' && c.isTextBased())
      .sort((a, b) => a.position - b.position)
      .values()].slice(0, 24);
    return [
      ...channels.map((c) => ({ label: `#${c.name}`.slice(0, 100), value: c.id })),
      { label: '🔍 Autre (taper un nom ou ID)', value: 'SEARCH' },
    ];
  }

  // membre
  await guild.members.fetch().catch(() => null);
  const members = [...guild.members.cache
    .filter((m) => !m.user.bot)
    .sort((a, b) => a.user.username.localeCompare(b.user.username))
    .values()].slice(0, 24);
  return [
    ...members.map((m) => ({ label: m.user.tag.slice(0, 100), value: m.id })),
    { label: '🔍 Autre (taper un nom ou ID)', value: 'SEARCH' },
  ];
}

// Décide quoi afficher ensuite : le menu de la prochaine entité à choisir, un bouton
// "Continuer" (si on vient d'un formulaire et qu'un AUTRE formulaire doit suivre),
// le formulaire des derniers champs texte, ou directement le résultat de l'action.
async function gererServAdvance(interaction, { actionKey, guildId, entityIndex, collected }) {
  const action = GERERSERV_ACTIONS[actionKey];
  const guild = await interaction.client.guilds.fetch(guildId).catch(() => null);

  if (!guild) {
    const payload = { content: '❌ Ce serveur est introuvable (le bot l\'a peut-être quitté entre-temps).', embeds: [], components: [] };
    return interaction.isModalSubmit() || interaction.isMessageComponent() ? interaction.update(payload) : interaction.reply(payload);
  }

  // Toutes les entités nécessaires ont été choisies.
  if (entityIndex >= action.entities.length) {
    if (action.textFields.length > 0) {
      if (interaction.isModalSubmit()) {
        // On ne peut pas enchaîner formulaire → formulaire : on passe par un bouton.
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`gererserv::continue::${actionKey}::${guildId}::${collected.join(',')}`)
            .setLabel('Continuer')
            .setStyle(ButtonStyle.Primary),
        );
        return interaction.update({ content: '✅ Sélection faite. Clique pour saisir les derniers détails.', components: [row] });
      }
      return showGererServTextModal(interaction, actionKey, guildId, collected);
    }
    return executeGererServAction(interaction, { guild, actionKey, collected, fields: {} });
  }

  const entityType = action.entities[entityIndex];
  const options = await buildEntityOptions(guild, entityType);

  const menu = new StringSelectMenuBuilder()
    .setCustomId(`gererserv::ent::${actionKey}::${guildId}::${entityIndex}::${collected.join(',')}`)
    .setPlaceholder(`Choisis ${entityType === 'membre' ? 'un membre' : entityType === 'role' ? 'un rôle' : 'un salon'}...`)
    .addOptions(options);

  const row = new ActionRowBuilder().addComponents(menu);
  const payload = {
    content: `🎯 **${guild.name}** — ${action.label}\nÉtape ${entityIndex + 1}/${action.entities.length} : choisis ${ENTITY_NAMES[entityType]} concerné.`,
    components: [row],
  };

  return interaction.update(payload);
}

async function handleGererServEntitySelect(interaction) {
  if (!checkOwner(interaction)) {
    return interaction.reply({ content: '❌ Réservé au propriétaire du bot.', ephemeral: true });
  }

  const [, , actionKey, guildId, entityIndexStr, collectedCSV] = interaction.customId.split('::');
  const entityIndex = Number(entityIndexStr);
  const collected = collectedCSV ? collectedCSV.split(',') : [];
  const chosen = interaction.values[0];

  if (chosen === 'SEARCH') {
    const action = GERERSERV_ACTIONS[actionKey];
    const entityType = action.entities[entityIndex];
    const modal = new ModalBuilder()
      .setCustomId(`gererserv::search::${actionKey}::${guildId}::${entityIndex}::${collected.join(',')}`)
      .setTitle('Recherche manuelle');
    const input = new TextInputBuilder()
      .setCustomId('query')
      .setLabel(
        entityType === 'membre' ? 'Nom, pseudo ou ID du membre' : entityType === 'role' ? 'Nom ou ID du rôle' : 'Nom ou ID du salon',
      )
      .setStyle(TextInputStyle.Short)
      .setRequired(true);
    modal.addComponents(new ActionRowBuilder().addComponents(input));
    return interaction.showModal(modal);
  }

  return gererServAdvance(interaction, { actionKey, guildId, entityIndex: entityIndex + 1, collected: [...collected, chosen] });
}

async function handleGererServSearchModal(interaction) {
  if (!checkOwner(interaction)) {
    return interaction.reply({ content: '❌ Réservé au propriétaire du bot.', ephemeral: true });
  }

  const [, , actionKey, guildId, entityIndexStr, collectedCSV] = interaction.customId.split('::');
  const entityIndex = Number(entityIndexStr);
  const collected = collectedCSV ? collectedCSV.split(',') : [];
  const action = GERERSERV_ACTIONS[actionKey];
  const entityType = action.entities[entityIndex];
  const query = interaction.fields.getTextInputValue('query');

  const guild = await interaction.client.guilds.fetch(guildId).catch(() => null);
  if (!guild) return interaction.update({ content: '❌ Serveur introuvable.', components: [] });

  let found = null;
  if (entityType === 'membre') found = await resolveMember(guild, query);
  else if (entityType === 'role') found = resolveRole(guild, query);
  else found = resolveChannel(guild, query);

  if (!found) {
    return interaction.update({ content: `❌ Rien trouvé pour "${query}". Relance \`/gerer-serv\` pour réessayer.`, components: [] });
  }

  return gererServAdvance(interaction, { actionKey, guildId, entityIndex: entityIndex + 1, collected: [...collected, found.id] });
}

async function handleGererServContinueButton(interaction) {
  if (!checkOwner(interaction)) {
    return interaction.reply({ content: '❌ Réservé au propriétaire du bot.', ephemeral: true });
  }

  const [, , actionKey, guildId, collectedCSV] = interaction.customId.split('::');
  const collected = collectedCSV ? collectedCSV.split(',') : [];
  return showGererServTextModal(interaction, actionKey, guildId, collected);
}

async function showGererServTextModal(interaction, actionKey, guildId, collected) {
  const action = GERERSERV_ACTIONS[actionKey];

  const modal = new ModalBuilder()
    .setCustomId(`gererserv::modal2::${actionKey}::${guildId}::${collected.join(',')}`)
    .setTitle(action.label.replace(/^\p{Emoji}\s*/u, '').slice(0, 45));

  const rows = action.textFields.map((fieldName) =>
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId(fieldName)
        .setLabel(GERERSERV_FIELD_LABELS[fieldName] || fieldName)
        .setStyle(GERERSERV_LONG_FIELDS.has(fieldName) ? TextInputStyle.Paragraph : TextInputStyle.Short)
        .setRequired(fieldName !== 'raison'),
    ),
  );

  modal.addComponents(...rows);
  await interaction.showModal(modal);
}

async function handleGererServModal2(interaction) {
  if (!checkOwner(interaction)) {
    return interaction.reply({ content: '❌ Réservé au propriétaire du bot.', ephemeral: true });
  }

  const [, , actionKey, guildId, collectedCSV] = interaction.customId.split('::');
  const collected = collectedCSV ? collectedCSV.split(',') : [];
  const action = GERERSERV_ACTIONS[actionKey];

  const guild = await interaction.client.guilds.fetch(guildId).catch(() => null);
  if (!guild) return interaction.update({ content: '❌ Serveur introuvable.', components: [] });

  const fields = {};
  for (const name of action.textFields) {
    try {
      fields[name] = interaction.fields.getTextInputValue(name);
    } catch {
      fields[name] = '';
    }
  }

  return executeGererServAction(interaction, { guild, actionKey, collected, fields });
}

// Exécute réellement l'action sur le serveur ciblé, avec les entités déjà choisies
// (IDs, dans l'ordre de action.entities) et les éventuels champs texte du formulaire.
async function executeGererServAction(interaction, { guild, actionKey, collected, fields }) {
  await interaction.deferUpdate();

  try {
    let resultText;

    switch (actionKey) {
      case 'role_give':
      case 'role_remove': {
        const member = await guild.members.fetch(collected[0]).catch(() => null);
        const role = guild.roles.cache.get(collected[1]);
        if (!member || !role) { resultText = '❌ Membre ou rôle introuvable (a peut-être été supprimé entre-temps).'; break; }
        if (actionKey === 'role_give') {
          await member.roles.add(role);
          resultText = `✅ Rôle **${role.name}** donné à **${member.user.tag}** sur **${guild.name}**.`;
        } else {
          await member.roles.remove(role);
          resultText = `✅ Rôle **${role.name}** retiré à **${member.user.tag}** sur **${guild.name}**.`;
        }
        break;
      }

      case 'say': {
        const channel = guild.channels.cache.get(collected[0]);
        if (!channel?.isTextBased?.()) { resultText = '❌ Ce salon n\'existe plus ou n\'est pas textuel.'; break; }
        await channel.send(fields.message);
        resultText = `✅ Message envoyé dans #${channel.name} sur **${guild.name}**.`;
        break;
      }

      case 'dm': {
        const member = await guild.members.fetch(collected[0]).catch(() => null);
        if (!member) { resultText = '❌ Membre introuvable.'; break; }
        try {
          await member.send(fields.message);
          resultText = `✅ DM envoyé à **${member.user.tag}**.`;
        } catch {
          resultText = `❌ Impossible d'envoyer le DM à **${member.user.tag}** (ses messages privés sont fermés).`;
        }
        break;
      }

      case 'rolesay': {
        const role = guild.roles.cache.get(collected[0]);
        if (!role) { resultText = '❌ Rôle introuvable.'; break; }
        await guild.members.fetch();
        let success = 0;
        let failed = 0;
        for (const member of role.members.values()) {
          if (member.user.bot) continue;
          try {
            await member.send(fields.message);
            success += 1;
          } catch {
            failed += 1;
          }
          await new Promise((resolve) => setTimeout(resolve, 300));
        }
        resultText = `✅ Envoyé à ${success} membre(s) du rôle **${role.name}**${failed ? ` (❌ ${failed} DM fermés)` : ''}.`;
        break;
      }

      case 'annonce': {
        const channel = guild.channels.cache.get(collected[0]);
        if (!channel?.isTextBased?.()) { resultText = '❌ Ce salon n\'existe plus ou n\'est pas textuel.'; break; }
        const embed = new EmbedBuilder().setColor(0x5865f2).setTitle(`📣 ${fields.titre}`).setDescription(fields.texte).setTimestamp();
        await channel.send({ embeds: [embed] });
        resultText = `✅ Annonce postée dans #${channel.name} sur **${guild.name}**.`;
        break;
      }

      case 'kick': {
        const member = await guild.members.fetch(collected[0]).catch(() => null);
        if (!member) { resultText = '❌ Membre introuvable.'; break; }
        if (!member.kickable) { resultText = '❌ Je ne peux pas expulser ce membre (rôle trop élevé ou droits insuffisants).'; break; }
        await member.kick(fields.raison || 'Aucune raison fournie (via /gerer-serv)');
        resultText = `✅ **${member.user.tag}** expulsé de **${guild.name}**.`;
        break;
      }

      case 'ban': {
        const member = await guild.members.fetch(collected[0]).catch(() => null);
        if (!member) { resultText = '❌ Membre introuvable.'; break; }
        if (!member.bannable) { resultText = '❌ Je ne peux pas bannir ce membre (rôle trop élevé ou droits insuffisants).'; break; }
        await member.ban({ reason: fields.raison || 'Aucune raison fournie (via /gerer-serv)' });
        resultText = `✅ **${member.user.tag}** banni de **${guild.name}**.`;
        break;
      }

      case 'purge': {
        const channel = guild.channels.cache.get(collected[0]);
        if (!channel?.isTextBased?.()) { resultText = '❌ Ce salon n\'existe plus ou n\'est pas textuel.'; break; }
        const amount = Math.min(100, Math.max(1, parseInt(fields.nombre, 10) || 0));
        if (!amount) { resultText = '❌ Nombre invalide.'; break; }
        const deleted = await channel.bulkDelete(amount, true).catch(() => null);
        resultText = `✅ ${deleted ? deleted.size : 0} message(s) supprimé(s) dans #${channel.name}.`;
        break;
      }

      case 'lock':
      case 'unlock': {
        const channel = guild.channels.cache.get(collected[0]);
        if (!channel) { resultText = '❌ Ce salon n\'existe plus.'; break; }
        await channel.permissionOverwrites.edit(guild.roles.everyone, { SendMessages: actionKey === 'lock' ? false : null });
        resultText = `✅ #${channel.name} ${actionKey === 'lock' ? 'verrouillé' : 'déverrouillé'} sur **${guild.name}**.`;
        break;
      }

      default:
        resultText = '❌ Action inconnue.';
    }

    await interaction.editReply({ content: resultText, components: [] });
  } catch (err) {
    console.error('[gerer-serv] Erreur :', err);
    await interaction.editReply({ content: '❌ Une erreur est survenue pendant l\'exécution de cette action.', components: [] }).catch(() => null);
  }
}
