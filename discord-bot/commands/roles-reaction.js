// commands/roles-reaction.js
// Poste un message avec des boutons : cliquer dessus ajoute/retire le rôle correspondant.
// Le clic est géré dans events/interactionCreate.js (customId "rolereact_<roleId>").
const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const config = require('../config');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('roles-reaction')
    .setDescription('Poste un message où les membres peuvent cliquer pour obtenir un rôle')
    .addStringOption((opt) => opt.setName('titre').setDescription('Titre du message').setRequired(true))
    .addRoleOption((opt) => opt.setName('role1').setDescription('1er rôle').setRequired(true))
    .addStringOption((opt) => opt.setName('emoji1').setDescription('Emoji pour ce rôle (ex: 🎮)').setRequired(true))
    .addRoleOption((opt) => opt.setName('role2').setDescription('2e rôle').setRequired(false))
    .addStringOption((opt) => opt.setName('emoji2').setDescription('Emoji pour ce rôle').setRequired(false))
    .addRoleOption((opt) => opt.setName('role3').setDescription('3e rôle').setRequired(false))
    .addStringOption((opt) => opt.setName('emoji3').setDescription('Emoji pour ce rôle').setRequired(false))
    .addRoleOption((opt) => opt.setName('role4').setDescription('4e rôle').setRequired(false))
    .addStringOption((opt) => opt.setName('emoji4').setDescription('Emoji pour ce rôle').setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    const entries = [1, 2, 3, 4]
      .map((i) => ({
        role: interaction.options.getRole(`role${i}`),
        emoji: interaction.options.getString(`emoji${i}`),
      }))
      .filter((e) => e.role);

    const botMember = interaction.guild.members.me;
    const tooHigh = entries.find((e) => e.role.position >= botMember.roles.highest.position);
    if (tooHigh) {
      return interaction.reply({
        content: `❌ Le rôle ${tooHigh.role} est plus haut que mon propre rôle, je ne peux pas le donner. Monte mon rôle dans Paramètres du serveur → Rôles.`,
        ephemeral: true,
      });
    }

    const embed = new EmbedBuilder()
      .setColor(config.colors.info)
      .setTitle(interaction.options.getString('titre'))
      .setDescription(entries.map((e) => `${e.emoji} — ${e.role}`).join('\n'))
      .setFooter({ text: 'Clique sur un bouton pour obtenir ou retirer le rôle.' });

    const row = new ActionRowBuilder().addComponents(
      entries.map((e) =>
        new ButtonBuilder()
          .setCustomId(`rolereact_${e.role.id}`)
          .setLabel(e.role.name)
          .setEmoji(e.emoji)
          .setStyle(ButtonStyle.Secondary),
      ),
    );

    await interaction.channel.send({ embeds: [embed], components: [row] });
    await interaction.reply({ content: '✅ Message de rôles posté !', ephemeral: true });
  },
};
