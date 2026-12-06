// commands/boutique.js
// La liste des rôles en vente se configure avec /config boutique-ajouter et boutique-retirer.
const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const config = require('../config');
const { getSettings } = require('../utils/settingsStore');
const { getUser, updateUser } = require('../utils/economyStore');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('boutique')
    .setDescription('Achète des rôles avec tes pièces')
    .addSubcommand((sub) => sub.setName('voir').setDescription('Affiche les rôles en vente'))
    .addSubcommand((sub) =>
      sub
        .setName('acheter')
        .setDescription('Achète un rôle de la boutique')
        .addRoleOption((opt) => opt.setName('role').setDescription('Le rôle à acheter').setRequired(true)),
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const settings = getSettings(interaction.guild.id);

    if (settings.shopRoles.length === 0) {
      return interaction.reply({ content: '❌ La boutique est vide pour l\'instant (demande à un admin de faire `/config boutique-ajouter`).', ephemeral: true });
    }

    if (sub === 'voir') {
      const embed = new EmbedBuilder()
        .setColor(config.colors.info)
        .setTitle('🛒 Boutique')
        .setDescription(settings.shopRoles.map((r) => `<@&${r.roleId}> — **${r.price} 🪙**`).join('\n'));
      return interaction.reply({ embeds: [embed] });
    }

    if (sub === 'acheter') {
      const role = interaction.options.getRole('role');
      const item = settings.shopRoles.find((r) => r.roleId === role.id);

      if (!item) {
        return interaction.reply({ content: '❌ Ce rôle n\'est pas en vente.', ephemeral: true });
      }

      const member = interaction.member;
      if (member.roles.cache.has(role.id)) {
        return interaction.reply({ content: `ℹ️ Tu as déjà le rôle ${role}.`, ephemeral: true });
      }

      const user = getUser(interaction.guild.id, interaction.user.id);
      if (user.balance < item.price) {
        return interaction.reply({ content: `❌ Il te faut **${item.price} 🪙**, tu n'en as que **${user.balance}**.`, ephemeral: true });
      }

      await member.roles.add(role).catch(() => null);
      updateUser(interaction.guild.id, interaction.user.id, { balance: user.balance - item.price });

      return interaction.reply(`✅ ${interaction.user} a acheté le rôle ${role} pour **${item.price} 🪙** !`);
    }
  },
};
