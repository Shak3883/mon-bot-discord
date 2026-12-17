// commands/daily.js
const { SlashCommandBuilder } = require('discord.js');
const { getUser, updateUser } = require('../utils/economyStore');
const { formatDuration } = require('../utils/duration');

const COOLDOWN_MS = 24 * 60 * 60 * 1000;
const REWARD = 100;

module.exports = {
  data: new SlashCommandBuilder().setName('daily').setDescription('Récupère ta récompense quotidienne de pièces'),

  async execute(interaction) {
    const user = getUser(interaction.guild.id, interaction.user.id);
    const elapsed = Date.now() - user.lastDaily;

    if (elapsed < COOLDOWN_MS) {
      const remaining = COOLDOWN_MS - elapsed;
      return interaction.reply({
        content: `⏳ Tu as déjà récupéré ta récompense aujourd'hui. Reviens dans **${formatDuration(remaining)}**.`,
        ephemeral: true,
      });
    }

    const updated = updateUser(interaction.guild.id, interaction.user.id, {
      balance: user.balance + REWARD,
      lastDaily: Date.now(),
    });

    await interaction.reply(`💰 ${interaction.user} a récupéré sa récompense quotidienne de **${REWARD} pièces** ! (solde : ${updated.balance} 🪙)`);
  },
};
