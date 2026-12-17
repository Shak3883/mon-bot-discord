// commands/vocal-temporaire.js
// Installe et règle les salons vocaux temporaires (voir utils/tempVoice.js).

const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const { getSettings, updateSettings } = require('../utils/settingsStore');
const { isTempChannel } = require('../utils/tempVoice');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('vocal-temporaire')
    .setDescription('Salons vocaux temporaires : un salon « Créer », chacun obtient son propre vocal')
    .addSubcommand((sub) =>
      sub
        .setName('installer')
        .setDescription('Crée le salon vocal « ➕ Créer ton vocal » et active la fonction')
        .addChannelOption((opt) =>
          opt.setName('categorie').setDescription('Catégorie où le créer (défaut : aucune)').addChannelTypes(ChannelType.GuildCategory),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('definir')
        .setDescription('Utilise un salon vocal existant comme salon « Créer »')
        .addChannelOption((opt) =>
          opt.setName('salon').setDescription('Le salon vocal à rejoindre pour créer son vocal').setRequired(true).addChannelTypes(ChannelType.GuildVoice),
        ),
    )
    .addSubcommand((sub) => sub.setName('desactiver').setDescription('Désactive la fonction (les salons existants ne sont pas supprimés)'))
    .addSubcommand((sub) => sub.setName('statut').setDescription('Montre la configuration actuelle'))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),

  async execute(interaction) {
    const guild = interaction.guild;
    const sub = interaction.options.getSubcommand();
    const settings = getSettings(guild.id);
    const me = guild.members.me;

    if (sub === 'installer' || sub === 'definir') {
      const needed = [PermissionFlagsBits.ManageChannels, PermissionFlagsBits.MoveMembers];
      if (!me.permissions.has(needed)) {
        return interaction.reply({
          content: '❌ Il me faut les permissions **Gérer les salons** et **Déplacer des membres** pour créer et gérer les vocaux.',
          ephemeral: true,
        });
      }
    }

    if (sub === 'installer') {
      const category = interaction.options.getChannel('categorie');
      const channel = await guild.channels.create({
        name: '➕ Créer ton vocal',
        type: ChannelType.GuildVoice,
        parent: category?.id,
        reason: 'Vocaux temporaires',
      });
      updateSettings(guild.id, { tempVoiceTriggerId: channel.id });
      return interaction.reply({
        content: `✅ C'est prêt ! Rejoins ${channel} : le bot te crée un vocal à ton nom et t'y déplace. Il se supprime tout seul quand il est vide.`,
        ephemeral: true,
      });
    }

    if (sub === 'definir') {
      const channel = interaction.options.getChannel('salon');
      updateSettings(guild.id, { tempVoiceTriggerId: channel.id });
      return interaction.reply({ content: `✅ ${channel} est maintenant le salon « Créer ton vocal ».`, ephemeral: true });
    }

    if (sub === 'desactiver') {
      updateSettings(guild.id, { tempVoiceTriggerId: null });
      return interaction.reply({ content: '✅ Vocaux temporaires désactivés. Les salons déjà créés restent en place.', ephemeral: true });
    }

    // statut
    const trigger = settings.tempVoiceTriggerId && guild.channels.cache.get(settings.tempVoiceTriggerId);
    if (!trigger) {
      return interaction.reply({ content: 'ℹ️ Les vocaux temporaires ne sont pas activés. Utilise `/vocal-temporaire installer`.', ephemeral: true });
    }
    const active = guild.channels.cache.filter((c) => isTempChannel(c, settings)).size;
    return interaction.reply({
      content: `🎧 Salon « Créer » : ${trigger}\nVocaux temporaires en ce moment : **${active}**`,
      ephemeral: true,
    });
  },
};
