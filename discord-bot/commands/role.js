// commands/role.js
const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const config = require('../config');
const { sendModLog } = require('../utils/modLog');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('role')
    .setDescription('Gère les rôles d\'un membre')
    .addSubcommand((sub) =>
      sub
        .setName('ajouter')
        .setDescription('Ajoute un rôle à un membre')
        .addUserOption((opt) => opt.setName('membre').setDescription('Le membre').setRequired(true))
        .addRoleOption((opt) => opt.setName('role').setDescription('Le rôle à ajouter').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('retirer')
        .setDescription('Retire un rôle à un membre')
        .addUserOption((opt) => opt.setName('membre').setDescription('Le membre').setRequired(true))
        .addRoleOption((opt) => opt.setName('role').setDescription('Le rôle à retirer').setRequired(true)),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const target = interaction.options.getUser('membre');
    const role = interaction.options.getRole('role');

    const member = await interaction.guild.members.fetch(target.id).catch(() => null);
    if (!member) {
      return interaction.reply({ content: '❌ Membre introuvable.', ephemeral: true });
    }

    // Le rôle du bot doit être plus haut que le rôle à gérer
    const botMember = interaction.guild.members.me;
    if (role.position >= botMember.roles.highest.position) {
      return interaction.reply({
        content: '❌ Je ne peux pas gérer ce rôle : il est placé plus haut que mon propre rôle dans la liste des rôles du serveur.',
        ephemeral: true,
      });
    }

    if (sub === 'ajouter') {
      if (member.roles.cache.has(role.id)) {
        return interaction.reply({ content: `ℹ️ **${target.tag}** a déjà le rôle **${role.name}**.`, ephemeral: true });
      }
      await member.roles.add(role);

      const embed = new EmbedBuilder()
        .setColor(config.colors.success)
        .setDescription(`✅ Le rôle **${role.name}** a été ajouté à **${target.tag}**.`);
      await interaction.reply({ embeds: [embed] });

      await sendModLog(interaction.client, {
        guildId: interaction.guild.id,
        action: '🏷️ Ajout de rôle',
        target: `${target.tag} (${target.id})`,
        moderator: interaction.user.tag,
        reason: `Rôle : ${role.name}`,
        color: config.colors.success,
      });
    } else {
      if (!member.roles.cache.has(role.id)) {
        return interaction.reply({ content: `ℹ️ **${target.tag}** n'a pas le rôle **${role.name}**.`, ephemeral: true });
      }
      await member.roles.remove(role);

      const embed = new EmbedBuilder()
        .setColor(config.colors.warning)
        .setDescription(`✅ Le rôle **${role.name}** a été retiré à **${target.tag}**.`);
      await interaction.reply({ embeds: [embed] });

      await sendModLog(interaction.client, {
        guildId: interaction.guild.id,
        action: '🏷️ Retrait de rôle',
        target: `${target.tag} (${target.id})`,
        moderator: interaction.user.tag,
        reason: `Rôle : ${role.name}`,
        color: config.colors.warning,
      });
    }
  },
};
