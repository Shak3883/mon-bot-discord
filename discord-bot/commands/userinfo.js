// /userinfo — affiche les informations d'un membre du serveur.
const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('userinfo')
    .setDescription('Affiche les informations d’un membre du serveur')
    .addUserOption((option) =>
      option
        .setName('membre')
        .setDescription('Le membre à consulter (par défaut : toi)')
        .setRequired(false),
    ),

  async execute(interaction) {
    if (!interaction.inGuild()) {
      return interaction.reply({ content: '❌ Cette commande doit être utilisée dans un serveur.', ephemeral: true });
    }

    await interaction.deferReply();
    const user = interaction.options.getUser('membre') || interaction.user;
    const member = await interaction.guild.members.fetch(user.id).catch(() => null);
    if (!member) {
      return interaction.editReply('❌ Ce membre ne se trouve pas (ou plus) sur ce serveur.');
    }

    const accountCreated = Math.floor(user.createdTimestamp / 1000);
    const joined = member.joinedTimestamp ? Math.floor(member.joinedTimestamp / 1000) : null;
    const roles = member.roles.cache
      .filter((role) => role.id !== interaction.guild.id)
      .sort((a, b) => b.position - a.position)
      .map((role) => role.toString());
    let rolesText = roles.length ? roles.join(', ') : 'Aucun rôle';
    if (rolesText.length > 1000) rolesText = `${rolesText.slice(0, 997)}…`;

    const embed = new EmbedBuilder()
      .setColor(member.displayColor || 0x5865f2)
      .setTitle(`👤 ${user.username}`)
      .setThumbnail(user.displayAvatarURL({ size: 512 }))
      .addFields(
        { name: '🏷️ Nom Discord', value: user.tag || user.username, inline: true },
        { name: '🆔 Identifiant', value: user.id, inline: true },
        { name: '🤖 Type de compte', value: user.bot ? 'Bot' : 'Utilisateur', inline: true },
        { name: '📅 Compte créé', value: `<t:${accountCreated}:D>\n(<t:${accountCreated}:R>)`, inline: true },
        { name: '📥 Arrivée sur le serveur', value: joined ? `<t:${joined}:D>\n(<t:${joined}:R>)` : 'Date indisponible', inline: true },
        { name: `🎭 Rôles (${roles.length})`, value: rolesText, inline: false },
      )
      .setFooter({ text: `Informations demandées par ${interaction.user.username}` })
      .setTimestamp();

    return interaction.editReply({ embeds: [embed] });
  },
};
