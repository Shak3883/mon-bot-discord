// commands/giveaway.js
const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
} = require('discord.js');
const config = require('../config');
const { parseDuration, formatDuration } = require('../utils/duration');
const { createGiveaway, getGiveaway } = require('../utils/giveawayStore');
const { endGiveaway, pickWinners } = require('../utils/giveaway');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('giveaway')
    .setDescription('Gère les giveaways (concours)')
    .addSubcommand((sub) =>
      sub
        .setName('start')
        .setDescription('Démarre un nouveau giveaway')
        .addStringOption((opt) => opt.setName('prix').setDescription('Ce que le gagnant remporte').setRequired(true))
        .addStringOption((opt) => opt.setName('duree').setDescription('Ex: 10m, 2h, 1d').setRequired(true))
        .addIntegerOption((opt) =>
          opt.setName('gagnants').setDescription('Nombre de gagnants (défaut : 1)').setMinValue(1).setMaxValue(20).setRequired(false),
        )
        .addChannelOption((opt) =>
          opt
            .setName('salon')
            .setDescription('Salon où poster le giveaway (défaut : ce salon)')
            .addChannelTypes(ChannelType.GuildText)
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('end')
        .setDescription('Termine un giveaway immédiatement')
        .addStringOption((opt) => opt.setName('message_id').setDescription('ID du message du giveaway').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('reroll')
        .setDescription('Retire un nouveau gagnant pour un giveaway déjà terminé')
        .addStringOption((opt) => opt.setName('message_id').setDescription('ID du message du giveaway').setRequired(true)),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();

    if (sub === 'start') {
      const prize = interaction.options.getString('prix');
      const durationInput = interaction.options.getString('duree');
      const winnersCount = interaction.options.getInteger('gagnants') || 1;
      const channel = interaction.options.getChannel('salon') || interaction.channel;

      const durationMs = parseDuration(durationInput);
      if (!durationMs) {
        return interaction.reply({
          content: '❌ Durée invalide. Utilise un format comme `10m`, `2h`, `1d`.',
          ephemeral: true,
        });
      }

      const endsAt = Date.now() + durationMs;
      const endsAtSeconds = Math.round(endsAt / 1000);

      const embed = new EmbedBuilder()
        .setColor(config.colors.info)
        .setTitle('🎉 Giveaway !')
        .setDescription(
          `**Prix :** ${prize}\n**Se termine :** <t:${endsAtSeconds}:R>\n**Nombre de gagnants :** ${winnersCount}\n\nClique sur 🎉 pour participer !`,
        )
        .setFooter({ text: '0 participant(s)' });

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('giveaway_enter').setLabel('Participer').setStyle(ButtonStyle.Success).setEmoji('🎉'),
      );

      const message = await channel.send({ embeds: [embed], components: [row] });

      createGiveaway(message.id, {
        guildId: interaction.guild.id,
        channelId: channel.id,
        prize,
        endsAt,
        winnersCount,
      });

      await interaction.reply({ content: `✅ Giveaway lancé dans ${channel} !`, ephemeral: true });
      return;
    }

    if (sub === 'end') {
      const messageId = interaction.options.getString('message_id');
      const giveaway = getGiveaway(messageId);
      if (!giveaway) {
        return interaction.reply({ content: '❌ Giveaway introuvable avec cet ID de message.', ephemeral: true });
      }
      if (giveaway.ended) {
        return interaction.reply({ content: '❌ Ce giveaway est déjà terminé.', ephemeral: true });
      }
      await endGiveaway(interaction.client, messageId);
      return interaction.reply({ content: '✅ Giveaway terminé.', ephemeral: true });
    }

    if (sub === 'reroll') {
      const messageId = interaction.options.getString('message_id');
      const giveaway = getGiveaway(messageId);
      if (!giveaway || !giveaway.ended) {
        return interaction.reply({ content: '❌ Ce giveaway n\'existe pas ou n\'est pas encore terminé.', ephemeral: true });
      }
      if (giveaway.participants.length === 0) {
        return interaction.reply({ content: '❌ Personne n\'a participé à ce giveaway.', ephemeral: true });
      }
      const [newWinner] = pickWinners(giveaway.participants, 1);
      const channel = await interaction.client.channels.fetch(giveaway.channelId).catch(() => null);
      if (channel) {
        await channel.send(`🎉 Nouveau tirage : félicitations <@${newWinner}>, tu remportes **${giveaway.prize}** !`);
      }
      return interaction.reply({ content: '✅ Nouveau gagnant tiré au sort.', ephemeral: true });
    }
  },
};
