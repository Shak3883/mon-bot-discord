// commands/role-say.js
// Commande séparée de dm-say.js (qui vise une seule personne) : celle-ci envoie
// le même message en DM à TOUS les membres qui ont un rôle donné.
const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('role-say')
    .setDescription('Envoie un message privé (DM) à tous les membres d\'un rôle')
    .addRoleOption((opt) => opt.setName('role').setDescription('Le rôle visé').setRequired(true))
    .addStringOption((opt) => opt.setName('message').setDescription('Le message à envoyer').setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    const role = interaction.options.getRole('role');
    const message = interaction.options.getString('message');

    await interaction.deferReply({ ephemeral: true });

    // On s'assure d'avoir la liste à jour des membres (nécessite l'intent GuildMembers, déjà activé).
    await interaction.guild.members.fetch();
    const members = role.members;

    if (members.size === 0) {
      return interaction.editReply(`❌ Personne n'a le rôle ${role}.`);
    }

    let success = 0;
    let failed = 0;

    for (const member of members.values()) {
      if (member.user.bot) continue; // on ne DM pas les autres bots
      try {
        await member.send(message);
        success += 1;
      } catch {
        failed += 1;
      }
      // Petite pause pour ne pas se faire limiter par Discord si le rôle a beaucoup de membres.
      await new Promise((resolve) => setTimeout(resolve, 300));
    }

    await interaction.editReply(`✅ Message envoyé à **${success}** membre(s) du rôle ${role}.${failed > 0 ? ` ❌ Échec pour ${failed} (DM fermés).` : ''}`);
  },
};
