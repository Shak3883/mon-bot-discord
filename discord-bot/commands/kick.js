// commands/kick.js
const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const config = require('../config');
const { sendModLog } = require('../utils/modLog');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('kick')
    .setDescription('Expulse un membre du serveur (il peut revenir avec une invitation)')
    .addUserOption((opt) =>
      opt.setName('membre').setDescription('Le membre à expulser').setRequired(true),
    )
    .addStringOption((opt) =>
      opt.setName('raison').setDescription('Raison de l\'expulsion').setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers),

  async execute(interaction) {
    const target = interaction.options.getUser('membre');
    const reason = interaction.options.getString('raison') || 'Aucune raison fournie';

    const member = await interaction.guild.members.fetch(target.id).catch(() => null);
    if (!member) {
      return interaction.reply({ content: '❌ Ce membre est introuvable sur ce serveur.', ephemeral: true });
    }
    if (!member.kickable) {
      return interaction.reply({
        content: '❌ Je ne peux pas expulser ce membre (rôle trop élevé ou permissions insuffisantes).',
        ephemeral: true,
      });
    }

    await member.kick(reason);

    const embed = new EmbedBuilder()
      .setColor(config.colors.warning)
      .setDescription(`👢 **${target.tag}** a été expulsé(e).\n**Raison :** ${reason}`);
    await interaction.reply({ embeds: [embed] });

    await sendModLog(interaction.client, {
      guildId: interaction.guild.id,
      action: '👢 Expulsion (kick)',
      target: `${target.tag} (${target.id})`,
      moderator: interaction.user.tag,
      reason,
      color: config.colors.warning,
    });
  },
};
