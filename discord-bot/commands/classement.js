// commands/classement.js
const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const config = require('../config');
const { getLeaderboard } = require('../utils/economyStore');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('classement')
    .setDescription('Affiche le top 10 du serveur')
    .addStringOption((opt) =>
      opt
        .setName('type')
        .setDescription('Classer par XP ou par pièces')
        .setRequired(false)
        .addChoices({ name: 'XP / Niveaux', value: 'xp' }, { name: 'Pièces', value: 'balance' }),
    ),

  async execute(interaction) {
    const type = interaction.options.getString('type') || 'xp';
    const top = getLeaderboard(interaction.guild.id, type, 10);

    if (top.length === 0) {
      return interaction.reply('❌ Personne n\'a encore de score sur ce serveur.');
    }

    const medailles = ['🥇', '🥈', '🥉'];
    const lines = top.map((entry, i) => {
      const rang = medailles[i] || `**${i + 1}.**`;
      const valeur = type === 'xp' ? `Niveau ${entry.level} (${entry.xp} XP)` : `${entry.balance} 🪙`;
      return `${rang} <@${entry.userId}> — ${valeur}`;
    });

    const embed = new EmbedBuilder()
      .setColor(config.colors.info)
      .setTitle(type === 'xp' ? '🏆 Classement — XP & Niveaux' : '🏆 Classement — Pièces')
      .setDescription(lines.join('\n'));

    await interaction.reply({ embeds: [embed] });
  },
};
