// events/interactionCreate.js
// Se déclenche à chaque interaction : commande slash, clic sur un bouton, ou envoi
// d'un formulaire (modal).

const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChannelType,
  PermissionFlagsBits,
} = require('discord.js');
const config = require('../config');
const { getSettings } = require('../utils/settingsStore');
const { findOpenTicketChannel, createTicket, getTicket, removeTicket } = require('../utils/ticketStore');
const { addParticipant, getGiveaway } = require('../utils/giveawayStore');
const { sendModLog } = require('../utils/modLog');

module.exports = {
  name: 'interactionCreate',
  once: false,

  async execute(interaction) {
    try {
      if (interaction.isChatInputCommand()) return handleCommand(interaction);
      if (interaction.isButton()) return handleButton(interaction);
      if (interaction.isModalSubmit()) return handleModal(interaction);
    } catch (err) {
      console.error('Erreur dans interactionCreate :', err);
      const errorMessage = { content: '❌ Une erreur est survenue.', ephemeral: true };
      if (interaction.replied || interaction.deferred) {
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
}

async function handleModal(interaction) {
  if (interaction.customId === 'ticket_modal') return createTicketChannel(interaction);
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
