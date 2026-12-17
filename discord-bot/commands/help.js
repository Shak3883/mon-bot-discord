// commands/help.js
const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder } = require('discord.js');
const config = require('../config');

const CATEGORIES = {
  moderation: {
    label: '🛡️ Modération',
    commands: ['ban', 'kick', 'mute', 'unmute', 'tempban', 'warn', 'warnings', 'purge', 'slowmode', 'lock', 'unlock', 'lockdown', 'automod'],
  },
  communaute: {
    label: '💬 Communauté',
    commands: ['ticket-setup', 'suggestion', 'poll', 'giveaway', 'roles-reaction', 'annonce', 'say', 'dm-say', 'role-say', 'verification', 'vocal-temporaire', 'voc'],
  },
  economie: {
    label: '💰 Économie & niveaux',
    commands: ['rank', 'classement', 'daily', 'balance', 'pay', 'boutique'],
  },
  fun: {
    label: '🎉 Fun',
    commands: ['8ball', 'dice', 'coinflip', 'meme', 'blague', 'calin', 'gifle', 'quiz', 'devine-le-nombre'],
  },
  ia: {
    label: '🤖 IA',
    commands: ['ia'],
  },
  utilitaire: {
    label: '🔧 Utilitaire',
    commands: ['userinfo', 'serverinfo', 'avatar', 'ping', 'rappel', 'embed', 'resume', 'help'],
  },
  jeu: {
    label: '🎮 Beat a Beast',
    commands: ['jeu', 'patchnotes', 'bug'],
  },
  admin: {
    label: '⚙️ Administration',
    commands: ['config', 'setup-serveur', 'delete-all', 'role', 'sauvegarde', 'restaurer'],
  },
};

module.exports = {
  data: new SlashCommandBuilder().setName('help').setDescription('Affiche toutes les commandes du bot, par catégorie'),

  async execute(interaction) {
    const embed = new EmbedBuilder()
      .setColor(config.colors.info)
      .setTitle('📖 Aide — Commandes du bot')
      .setDescription('Choisis une catégorie dans le menu ci-dessous pour voir les commandes.');

    const menu = new StringSelectMenuBuilder()
      .setCustomId('help_select')
      .setPlaceholder('Choisis une catégorie...')
      .addOptions(
        Object.entries(CATEGORIES).map(([key, cat]) => ({ label: cat.label, value: key })),
      );

    const row = new ActionRowBuilder().addComponents(menu);

    await interaction.reply({ embeds: [embed], components: [row], ephemeral: true });
  },

  CATEGORIES, // exporté pour que interactionCreate.js affiche la bonne catégorie au clic
};
