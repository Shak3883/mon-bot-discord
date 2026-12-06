// commands/pseudo.js
const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('pseudo')
    .setDescription('Change le pseudo d\'un membre sur ce serveur')
    .addUserOption((opt) => opt.setName('membre').setDescription('Le membre').setRequired(true))
    .addStringOption((opt) =>
      opt.setName('nouveau').setDescription('Nouveau pseudo (laisse vide pour le retirer)').setMaxLength(32).setRequired(false),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageNicknames),

  async execute(interaction) {
    const member = await interaction.guild.members.fetch(interaction.options.getUser('membre').id).catch(() => null);
    if (!member) {
      return interaction.reply({ content: '❌ Ce membre est introuvable sur ce serveur.', ephemeral: true });
    }

    if (!member.manageable) {
      return interaction.reply({ content: '❌ Je ne peux pas modifier le pseudo de ce membre (rôle trop élevé).', ephemeral: true });
    }

    const newNick = interaction.options.getString('nouveau') || null;
    const oldNick = member.displayName;
    await member.setNickname(newNick);

    return interaction.reply(
      newNick
        ? `✅ Pseudo de ${member} changé : **${oldNick}** → **${newNick}**.`
        : `✅ Pseudo de ${member} réinitialisé (retiré).`,
    );
  },
};
