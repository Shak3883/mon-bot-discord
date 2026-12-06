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
  if (interaction.customId === 'ticket_open') return openTicketModal(interaction);
  if (interaction.customId === 'ticket_close') return closeTicket(interaction);
  if (interaction.customId === 'giveaway_enter') return enterGiveaway(interaction);
  if (interaction.customId.startsWith('rolereact_')) return toggleReactionRole(interaction);
  if (interaction.customId.startsWith('quiz_')) return answerQuiz(interaction);
  if (interaction.customId.startsWith('delete_all_')) {
    const command = interaction.client.commands.get('delete-all');
    if (command?.handleButton) return command.handleButton(interaction);
  }
}

async function handleModal(interaction) {
  if (interaction.customId === 'ticket_modal') return createTicketChannel(interaction);
  if (interaction.customId === 'bug_modal') return submitBugReport(interaction);
  if (interaction.customId.startsWith('gererserv::modal::')) return handleGererServModal(interaction);
}

async function handleSelectMenu(interaction) {
  if (interaction.customId === 'help_select') return showHelpCategory(interaction);
  if (interaction.customId === 'gererserv::pickguild') return handleGererServPickGuild(interaction);
  if (interaction.customId.startsWith('gererserv::pickaction::')) return handleGererServPickAction(interaction);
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
    return interaction.reply({ content: '❌ La catégorie des tickets n\'est pas configurée (demande à un admin de faire `/config ticket-categorie`).', ephemeral: true });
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

const GERERSERV_ACTIONS = {
  role_give: { label: '➕ Donner un rôle', fields: ['membre', 'role'] },
  role_remove: { label: '➖ Retirer un rôle', fields: ['membre', 'role'] },
  say: { label: '💬 Envoyer un message (say)', fields: ['salon', 'message'] },
  dm: { label: '✉️ DM un membre', fields: ['membre', 'message'] },
  rolesay: { label: '📨 DM tous les membres d\'un rôle', fields: ['role', 'message'] },
  annonce: { label: '📣 Annonce', fields: ['salon', 'titre', 'texte'] },
  kick: { label: '👢 Expulser un membre', fields: ['membre', 'raison'] },
  ban: { label: '🔨 Bannir un membre', fields: ['membre', 'raison'] },
  purge: { label: '🧹 Purger des messages', fields: ['salon', 'nombre'] },
  lock: { label: '🔒 Verrouiller un salon', fields: ['salon'] },
  unlock: { label: '🔓 Déverrouiller un salon', fields: ['salon'] },
};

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
  const action = GERERSERV_ACTIONS[actionKey];
  if (!action) return;

  const modal = new ModalBuilder()
    .setCustomId(`gererserv::modal::${actionKey}::${guildId}`)
    .setTitle(action.label.replace(/^\p{Emoji}\s*/u, '').slice(0, 45));

  const FIELD_LABELS = {
    membre: 'Membre (ID, @mention ou pseudo)',
    role: 'Rôle (nom exact ou ID)',
    salon: 'Salon (nom ou ID)',
    message: 'Message',
    titre: 'Titre',
    texte: 'Texte',
    raison: 'Raison (optionnel)',
    nombre: 'Nombre de messages (1 à 100)',
  };
  const LONG_FIELDS = new Set(['message', 'texte', 'raison']);

  const rows = action.fields.map((fieldName) =>
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId(fieldName)
        .setLabel(FIELD_LABELS[fieldName] || fieldName)
        .setStyle(LONG_FIELDS.has(fieldName) ? TextInputStyle.Paragraph : TextInputStyle.Short)
        .setRequired(fieldName !== 'raison'),
    ),
  );

  modal.addComponents(...rows);
  await interaction.showModal(modal);
}

async function handleGererServModal(interaction) {
  if (!checkOwner(interaction)) {
    return interaction.reply({ content: '❌ Réservé au propriétaire du bot.', ephemeral: true });
  }

  const [, , actionKey, guildId] = interaction.customId.split('::');
  await interaction.deferReply({ ephemeral: true });

  const guild = await interaction.client.guilds.fetch(guildId).catch(() => null);
  if (!guild) {
    return interaction.editReply('❌ Ce serveur est introuvable (le bot l\'a peut-être quitté entre-temps).');
  }

  const get = (name) => {
    try {
      return interaction.fields.getTextInputValue(name);
    } catch {
      return null;
    }
  };

  try {
    switch (actionKey) {
      case 'role_give':
      case 'role_remove': {
        const member = await resolveMember(guild, get('membre'));
        if (!member) return interaction.editReply('❌ Membre introuvable sur ce serveur.');
        const role = resolveRole(guild, get('role'));
        if (!role) return interaction.editReply('❌ Rôle introuvable sur ce serveur.');

        if (actionKey === 'role_give') {
          await member.roles.add(role);
          return interaction.editReply(`✅ Rôle **${role.name}** donné à **${member.user.tag}** sur **${guild.name}**.`);
        }
        await member.roles.remove(role);
        return interaction.editReply(`✅ Rôle **${role.name}** retiré à **${member.user.tag}** sur **${guild.name}**.`);
      }

      case 'say': {
        const channel = resolveChannel(guild, get('salon'));
        if (!channel?.isTextBased?.()) return interaction.editReply('❌ Salon introuvable (ou ce n\'est pas un salon textuel).');
        await channel.send(get('message'));
        return interaction.editReply(`✅ Message envoyé dans #${channel.name} sur **${guild.name}**.`);
      }

      case 'dm': {
        const member = await resolveMember(guild, get('membre'));
        if (!member) return interaction.editReply('❌ Membre introuvable sur ce serveur.');
        await member.send(get('message')).catch(() => {
          throw new Error('DM_FERME');
        });
        return interaction.editReply(`✅ DM envoyé à **${member.user.tag}**.`);
      }

      case 'rolesay': {
        const role = resolveRole(guild, get('role'));
        if (!role) return interaction.editReply('❌ Rôle introuvable sur ce serveur.');
        await guild.members.fetch();
        let success = 0;
        let failed = 0;
        for (const member of role.members.values()) {
          if (member.user.bot) continue;
          try {
            await member.send(get('message'));
            success += 1;
          } catch {
            failed += 1;
          }
          await new Promise((resolve) => setTimeout(resolve, 300));
        }
        return interaction.editReply(`✅ Envoyé à ${success} membre(s) du rôle **${role.name}**${failed ? ` (❌ ${failed} DM fermés)` : ''}.`);
      }

      case 'annonce': {
        const channel = resolveChannel(guild, get('salon'));
        if (!channel?.isTextBased?.()) return interaction.editReply('❌ Salon introuvable (ou ce n\'est pas un salon textuel).');
        const embed = new EmbedBuilder()
          .setColor(0x5865f2)
          .setTitle(`📣 ${get('titre')}`)
          .setDescription(get('texte'))
          .setTimestamp();
        await channel.send({ embeds: [embed] });
        return interaction.editReply(`✅ Annonce postée dans #${channel.name} sur **${guild.name}**.`);
      }

      case 'kick': {
        const member = await resolveMember(guild, get('membre'));
        if (!member) return interaction.editReply('❌ Membre introuvable sur ce serveur.');
        if (!member.kickable) return interaction.editReply('❌ Je ne peux pas expulser ce membre (rôle trop élevé ou droits insuffisants).');
        await member.kick(get('raison') || 'Aucune raison fournie (via /gerer-serv)');
        return interaction.editReply(`✅ **${member.user.tag}** expulsé de **${guild.name}**.`);
      }

      case 'ban': {
        const member = await resolveMember(guild, get('membre'));
        if (!member) return interaction.editReply('❌ Membre introuvable sur ce serveur.');
        if (!member.bannable) return interaction.editReply('❌ Je ne peux pas bannir ce membre (rôle trop élevé ou droits insuffisants).');
        await member.ban({ reason: get('raison') || 'Aucune raison fournie (via /gerer-serv)' });
        return interaction.editReply(`✅ **${member.user.tag}** banni de **${guild.name}**.`);
      }

      case 'purge': {
        const channel = resolveChannel(guild, get('salon'));
        if (!channel?.isTextBased?.()) return interaction.editReply('❌ Salon introuvable (ou ce n\'est pas un salon textuel).');
        const amount = Math.min(100, Math.max(1, parseInt(get('nombre'), 10) || 0));
        if (!amount) return interaction.editReply('❌ Nombre invalide.');
        const deleted = await channel.bulkDelete(amount, true).catch(() => null);
        return interaction.editReply(`✅ ${deleted ? deleted.size : 0} message(s) supprimé(s) dans #${channel.name}.`);
      }

      case 'lock':
      case 'unlock': {
        const channel = resolveChannel(guild, get('salon'));
        if (!channel) return interaction.editReply('❌ Salon introuvable.');
        await channel.permissionOverwrites.edit(guild.roles.everyone, {
          SendMessages: actionKey === 'lock' ? false : null,
        });
        return interaction.editReply(`✅ #${channel.name} ${actionKey === 'lock' ? 'verrouillé' : 'déverrouillé'} sur **${guild.name}**.`);
      }

      default:
        return interaction.editReply('❌ Action inconnue.');
    }
  } catch (err) {
    if (err.message === 'DM_FERME') {
      return interaction.editReply('❌ Impossible d\'envoyer le DM (ses messages privés sont fermés).');
    }
    console.error('[gerer-serv] Erreur :', err);
    return interaction.editReply('❌ Une erreur est survenue pendant l\'exécution de cette action.');
  }
}
