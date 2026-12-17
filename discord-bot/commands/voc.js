// commands/voc.js
// Le bot rejoint un salon vocal et y parle. On peut aussi lui écrire « viens en vocal » / « quitte le vocal ».

const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const voiceChat = require('../utils/voiceChat');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('voc')
    .setDescription('Discuter avec C0dBot à l’écrit et à l’oral dans un salon vocal')
    .addSubcommand((sub) =>
      sub
        .setName('rejoindre')
        .setDescription('Le bot rejoint ton salon pour écouter et discuter avec toi')
        .addChannelOption((opt) =>
          opt.setName('salon').setDescription('Le salon vocal (défaut : celui où tu es)').addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice),
        ),
    )
    .addSubcommand((sub) => sub.setName('quitter').setDescription('Le bot quitte le salon vocal'))
    .addSubcommand((sub) =>
      sub
        .setName('dire')
        .setDescription('Le bot lit un texte à voix haute dans le vocal')
        .addStringOption((opt) => opt.setName('texte').setDescription('Ce que le bot doit dire').setRequired(true).setMaxLength(280)),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.MoveMembers),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guild = interaction.guild;

    if (sub === 'quitter') {
      return interaction.reply({ content: voiceChat.leave(guild.id) ? '👋 Je quitte le vocal.' : 'ℹ️ Je ne suis dans aucun vocal.', ephemeral: true });
    }

    if (sub === 'rejoindre') {
      await interaction.deferReply({ ephemeral: true });
      const result = await voiceChat.joinMemberChannel(guild, interaction.member, interaction.options.getChannel('salon'));
      return interaction.editReply(result.text);
    }

    // dire
    if (!voiceChat.botChannelId(guild.id)) {
      return interaction.reply({ content: 'ℹ️ Je ne suis dans aucun vocal. Utilise d\'abord `/voc rejoindre`.', ephemeral: true });
    }
    const ok = voiceChat.speak(guild.id, interaction.options.getString('texte'));
    return interaction.reply({ content: ok ? '🗣️ C\'est dit !' : '⏳ Trop de messages en attente, réessaie dans un instant.', ephemeral: true });
  },
};
