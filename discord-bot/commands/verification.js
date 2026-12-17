// commands/verification.js
// Vérification d'entrée par bouton (rôle donné au clic) et verrouillage optionnel du serveur.
// Le clic sur le bouton est géré dans events/interactionCreate.js (customId « verif_<idDuRôle> »).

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
const { askConfirmation } = require('../utils/confirm');
const { BUTTON_PREFIX, lockGuild, unlockGuild } = require('../utils/verification');

function checkRole(interaction, role) {
  const me = interaction.guild.members.me;
  if (role.managed || role.id === interaction.guild.id) return '❌ Ce rôle ne peut pas être donné par un bouton.';
  if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) return '❌ Il me faut la permission **Gérer les rôles**.';
  if (role.position >= me.roles.highest.position) {
    return `❌ Le rôle ${role} est plus haut que mon propre rôle. Monte mon rôle dans Paramètres du serveur → Rôles.`;
  }
  return null;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('verification')
    .setDescription('Vérification d\'entrée : un bouton pour accepter le règlement et obtenir un rôle')
    .addSubcommand((sub) =>
      sub
        .setName('poster')
        .setDescription('Poste le message avec le bouton « J\'accepte le règlement »')
        .addRoleOption((opt) => opt.setName('role').setDescription('Le rôle donné quand on clique (ex: ✅ Membre)').setRequired(true))
        .addChannelOption((opt) =>
          opt.setName('salon').setDescription('Où poster le message (défaut : ce salon)').addChannelTypes(ChannelType.GuildText),
        )
        .addStringOption((opt) => opt.setName('titre').setDescription('Titre du message').setMaxLength(100))
        .addStringOption((opt) => opt.setName('message').setDescription('Texte du message (règles, consignes...)').setMaxLength(1500))
        .addStringOption((opt) => opt.setName('bouton').setDescription('Texte du bouton (défaut : J\'accepte le règlement)').setMaxLength(60)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('verrouiller')
        .setDescription('Cache tous les salons tant qu\'on n\'a pas cliqué sur le bouton')
        .addRoleOption((opt) => opt.setName('role').setDescription('Le rôle qui donne accès au serveur').setRequired(true))
        .addChannelOption((opt) =>
          opt.setName('salon').setDescription('Le salon où se trouve le bouton de vérification').setRequired(true).addChannelTypes(ChannelType.GuildText),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('deverrouiller')
        .setDescription('Annule le verrouillage : les salons redeviennent visibles par tous')
        .addRoleOption((opt) => opt.setName('role').setDescription('Le rôle utilisé lors du verrouillage').setRequired(true)),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const role = interaction.options.getRole('role');

    if (sub === 'poster') {
      const problem = checkRole(interaction, role);
      if (problem) return interaction.reply({ content: problem, ephemeral: true });

      const channel = interaction.options.getChannel('salon') || interaction.channel;
      const embed = new EmbedBuilder()
        .setColor(config.colors.success)
        .setTitle(interaction.options.getString('titre') || '✅ Vérification')
        .setDescription(
          interaction.options.getString('message') ||
            'Bienvenue ! Lis le règlement, puis clique sur le bouton ci-dessous pour accéder au reste du serveur.',
        );
      const button = new ButtonBuilder()
        .setCustomId(`${BUTTON_PREFIX}${role.id}`)
        .setLabel(interaction.options.getString('bouton') || 'J\'accepte le règlement')
        .setEmoji('✅')
        .setStyle(ButtonStyle.Success);

      await channel.send({ embeds: [embed], components: [new ActionRowBuilder().addComponents(button)] });
      return interaction.reply({
        content: `✅ Message posté dans ${channel}. Pour cacher les salons tant qu'on n'a pas validé : \`/verification verrouiller\`.`,
        ephemeral: true,
      });
    }

    if (sub === 'verrouiller') {
      const problem = checkRole(interaction, role);
      if (problem) return interaction.reply({ content: problem, ephemeral: true });

      // Le bot doit voir tous les salons même une fois @everyone bloqué : le plus sûr est qu'il soit administrateur.
      if (!interaction.guild.members.me.permissions.has(PermissionFlagsBits.Administrator)) {
        return interaction.reply({
          content: '❌ Pour verrouiller sans me couper l\'accès aux salons, mon rôle doit avoir la permission **Administrateur**.',
          ephemeral: true,
        });
      }

      const verificationChannel = interaction.options.getChannel('salon');
      const confirmed = await askConfirmation(interaction, {
        content:
          `⚠️ **Verrouiller le serveur ?**\nTous les salons seront **cachés** à @everyone et visibles uniquement avec le rôle ${role}. ` +
          `Les salons déjà privés (staff...) ne sont pas touchés. ${verificationChannel} restera visible par tous, en lecture seule, et disparaîtra une fois vérifié.\n` +
          '**Les membres actuels qui n\'ont pas ce rôle perdront l\'accès** : donne-le-leur avant si besoin (`/role ajouter`).',
        confirmLabel: 'Verrouiller',
      });
      if (!confirmed) return;

      const stats = await lockGuild(interaction.guild, role, verificationChannel);
      return interaction.editReply({
        content:
          `✅ **Serveur verrouillé.** ${stats.locked} salon(s) protégé(s), ${stats.skipped} déjà privé(s) laissé(s) tel quel` +
          `${stats.errors ? `, ⚠️ ${stats.errors} erreur(s) (permissions manquantes)` : ''}.\n` +
          `Pense à poster le bouton avec \`/verification poster\` dans ${verificationChannel} si ce n'est pas déjà fait.`,
        components: [],
      });
    }

    // deverrouiller
    const confirmed = await askConfirmation(interaction, {
      content: `⚠️ **Déverrouiller le serveur ?** Les salons cachés par \`/verification verrouiller\` redeviendront visibles par tous.`,
      confirmLabel: 'Déverrouiller',
    });
    if (!confirmed) return;

    const stats = await unlockGuild(interaction.guild, role);
    return interaction.editReply({
      content: `✅ **Serveur déverrouillé.** ${stats.unlocked} salon(s) remis en accès libre${stats.errors ? `, ⚠️ ${stats.errors} erreur(s)` : ''}.`,
      components: [],
    });
  },
};
