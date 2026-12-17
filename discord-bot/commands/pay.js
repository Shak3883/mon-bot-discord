// commands/pay.js
const { SlashCommandBuilder } = require('discord.js');
const { getUser, updateUser } = require('../utils/economyStore');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('pay')
    .setDescription('Donne des pièces à un autre membre')
    .addUserOption((opt) => opt.setName('membre').setDescription('À qui donner des pièces').setRequired(true))
    .addIntegerOption((opt) => opt.setName('montant').setDescription('Montant à donner').setMinValue(1).setRequired(true)),

  async execute(interaction) {
    const target = interaction.options.getUser('membre');
    const amount = interaction.options.getInteger('montant');

    if (target.id === interaction.user.id) {
      return interaction.reply({ content: '❌ Tu ne peux pas te payer toi-même.', ephemeral: true });
    }
    if (target.bot) {
      return interaction.reply({ content: '❌ Tu ne peux pas payer un bot.', ephemeral: true });
    }

    const sender = getUser(interaction.guild.id, interaction.user.id);
    if (sender.balance < amount) {
      return interaction.reply({ content: `❌ Tu n'as que **${sender.balance}** pièce(s), impossible d'en donner ${amount}.`, ephemeral: true });
    }

    updateUser(interaction.guild.id, interaction.user.id, { balance: sender.balance - amount });
    const receiver = getUser(interaction.guild.id, target.id);
    updateUser(interaction.guild.id, target.id, { balance: receiver.balance + amount });

    await interaction.reply(`💸 ${interaction.user} a donné **${amount} pièce(s)** à ${target} !`);
  },
};
