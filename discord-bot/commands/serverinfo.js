// /serverinfo — affiche les informations principales du serveur actuel.
const { SlashCommandBuilder, EmbedBuilder, ChannelType } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('serverinfo')
    .setDescription('Affiche les informations de ce serveur Discord'),

  async execute(interaction) {
    if (!interaction.inGuild()) {
      return interaction.reply({ content: '❌ Cette commande doit être utilisée dans un serveur.', ephemeral: true });
    }

    await interaction.deferReply();
    const guild = interaction.guild;
    const owner = await guild.fetchOwner().catch(() => null);
    const channels = guild.channels.cache;
    const textChannels = channels.filter((channel) =>
      [ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum, ChannelType.GuildMedia].includes(channel.type),
    ).size;
    const voiceChannels = channels.filter((channel) =>
      [ChannelType.GuildVoice, ChannelType.GuildStageVoice].includes(channel.type),
    ).size;
    const categories = channels.filter((channel) => channel.type === ChannelType.GuildCategory).size;
    const created = Math.floor(guild.createdTimestamp / 1000);
    const icon = guild.iconURL({ size: 512 });

    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle(`🏠 ${guild.name}`)
      .setDescription(guild.description || 'Aucune description définie.')
      .addFields(
        { name: '👑 Propriétaire', value: owner ? `${owner.user.tag}` : 'Indisponible', inline: true },
        { name: '🆔 Identifiant', value: guild.id, inline: true },
        { name: '📅 Création', value: `<t:${created}:D>\n(<t:${created}:R>)`, inline: true },
        { name: '👥 Membres', value: `${guild.memberCount}`, inline: true },
        { name: '🎭 Rôles', value: `${guild.roles.cache.size - 1}`, inline: true },
        { name: '📁 Catégories', value: `${categories}`, inline: true },
        { name: '💬 Salons textuels', value: `${textChannels}`, inline: true },
        { name: '🔊 Salons vocaux', value: `${voiceChannels}`, inline: true },
        { name: '🚀 Boosts', value: `${guild.premiumSubscriptionCount ?? 0} (niveau ${guild.premiumTier})`, inline: true },
      )
      .setFooter({ text: `Informations demandées par ${interaction.user.username}` })
      .setTimestamp();

    if (icon) embed.setThumbnail(icon);
    return interaction.editReply({ embeds: [embed] });
  },
};
