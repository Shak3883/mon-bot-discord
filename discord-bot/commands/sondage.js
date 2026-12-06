// /sondage — crée un sondage à boutons avec un vote par personne.
const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  PermissionFlagsBits,
} = require('discord.js');
const { parseDuration, formatDuration } = require('../utils/duration');

const DEFAULT_DURATION = '1h';
const MAX_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

module.exports = {
  data: new SlashCommandBuilder()
    .setName('sondage')
    .setDescription('Crée un sondage avec 2 à 4 choix et un vote par membre')
    .addStringOption((option) =>
      option.setName('question').setDescription('La question du sondage').setMaxLength(180).setRequired(true),
    )
    .addStringOption((option) =>
      option.setName('choix1').setDescription('Premier choix').setMaxLength(80).setRequired(true),
    )
    .addStringOption((option) =>
      option.setName('choix2').setDescription('Deuxième choix').setMaxLength(80).setRequired(true),
    )
    .addStringOption((option) =>
      option.setName('choix3').setDescription('Troisième choix (facultatif)').setMaxLength(80).setRequired(false),
    )
    .addStringOption((option) =>
      option.setName('choix4').setDescription('Quatrième choix (facultatif)').setMaxLength(80).setRequired(false),
    )
    .addStringOption((option) =>
      option
        .setName('duree')
        .setDescription('Durée du sondage, ex. 30m, 2h, 1d (défaut : 1h, maximum 7d)')
        .setRequired(false),
    ),

  async execute(interaction) {
    if (!interaction.inGuild()) {
      return interaction.reply({ content: '❌ Un sondage doit être créé dans un serveur.', ephemeral: true });
    }

    const question = interaction.options.getString('question', true);
    const options = [1, 2, 3, 4]
      .map((number) => interaction.options.getString(`choix${number}`))
      .filter(Boolean);
    const durationText = interaction.options.getString('duree') || DEFAULT_DURATION;
    const durationMs = parseDuration(durationText);

    if (!durationMs || durationMs <= 0 || durationMs > MAX_DURATION_MS) {
      return interaction.reply({
        content: '❌ Durée invalide. Utilise `30m`, `2h` ou `1d` (maximum `7d`).',
        ephemeral: true,
      });
    }

    const botMember = interaction.guild.members.me || await interaction.guild.members.fetchMe().catch(() => null);
    const permissions = botMember && interaction.channel
      ? interaction.channel.permissionsFor(botMember)
      : null;
    const canPublish = permissions && [
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.EmbedLinks,
      PermissionFlagsBits.ReadMessageHistory,
    ].every((permission) => permissions.has(permission));
    if (!canPublish) {
      return interaction.reply({
        content: '❌ Je n’ai pas les permissions nécessaires pour publier et gérer ce sondage dans ce salon.',
        ephemeral: true,
      });
    }

    await interaction.deferReply({ ephemeral: true });

    const votes = new Map();
    const counts = options.map(() => 0);
    const prefix = `poll_${interaction.id}`;

    const buildEmbed = (ended = false) => {
      const total = counts.reduce((sum, count) => sum + count, 0);
      const description = options
        .map((choice, index) => `**${index + 1}. ${choice}** — ${counts[index]} vote(s)`)
        .join('\n');
      return new EmbedBuilder()
        .setColor(ended ? 0x57f287 : 0x5865f2)
        .setTitle(`📊 ${question}`)
        .setDescription(`${description}\n\n**Total : ${total} vote(s)**`)
        .setFooter({
          text: ended
            ? 'Sondage terminé'
            : `Un seul choix par personne • Fin dans ${formatDuration(durationMs)} • Créé par ${interaction.user.username}`,
        })
        .setTimestamp();
    };

    const buildButtons = (disabled = false) => {
      const row = new ActionRowBuilder();
      options.forEach((choice, index) => {
        row.addComponents(
          new ButtonBuilder()
            .setCustomId(`${prefix}_${index}`)
            .setLabel(`${index + 1}. ${choice}`.slice(0, 80))
            .setStyle(ButtonStyle.Primary)
            .setDisabled(disabled),
        );
      });
      return row;
    };

    let message;
    try {
      message = await interaction.channel.send({
        embeds: [buildEmbed()],
        components: [buildButtons()],
        allowedMentions: { parse: [] },
      });
    } catch (error) {
      console.error('[sondage] Impossible de publier :', error);
      return interaction.editReply('❌ Je n’ai pas réussi à publier le sondage. Vérifie mes permissions.');
    }

    await interaction.editReply(`✅ Ton sondage a été publié : ${message.url}`);

    const collector = message.createMessageComponentCollector({
      componentType: ComponentType.Button,
      time: durationMs,
    });

    collector.on('collect', async (buttonInteraction) => {
      const index = Number(buttonInteraction.customId.slice(prefix.length + 1));
      if (!Number.isInteger(index) || index < 0 || index >= options.length) {
        return buttonInteraction.reply({ content: '❌ Ce choix de sondage est invalide.', ephemeral: true });
      }

      const previousVote = votes.get(buttonInteraction.user.id);
      if (previousVote === index) {
        return buttonInteraction.reply({ content: 'ℹ️ Tu as déjà voté pour ce choix.', ephemeral: true });
      }
      if (previousVote !== undefined) counts[previousVote] -= 1;
      votes.set(buttonInteraction.user.id, index);
      counts[index] += 1;

      await buttonInteraction.reply({
        content: `✅ Ton vote pour **${options[index]}** a été enregistré${previousVote === undefined ? '.' : ' (ton ancien vote a été remplacé).'}`,
        ephemeral: true,
      });
      await message.edit({ embeds: [buildEmbed()], components: [buildButtons()] }).catch((error) => {
        console.error('[sondage] Impossible de mettre à jour les résultats :', error);
      });
    });

    collector.on('end', async () => {
      await message.edit({ embeds: [buildEmbed(true)], components: [buildButtons(true)] }).catch((error) => {
        console.error('[sondage] Impossible de clôturer le sondage :', error);
      });
    });
  },
};
