// commands/sauvegarde.js
// Exporte la structure du serveur (rôles, salons, permissions, réglages du bot) dans un fichier JSON.

const { SlashCommandBuilder, PermissionFlagsBits, AttachmentBuilder } = require('discord.js');
const { buildBackup } = require('../utils/backup');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('sauvegarde')
    .setDescription('Exporte la structure du serveur (rôles, salons, permissions) dans un fichier')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    await interaction.deferReply({ ephemeral: true });

    const backup = buildBackup(interaction.guild);
    const slug = interaction.guild.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'serveur';
    const date = new Date().toISOString().slice(0, 10);
    const file = new AttachmentBuilder(Buffer.from(JSON.stringify(backup, null, 2), 'utf8'), { name: `sauvegarde-${slug}-${date}.json` });

    const categories = backup.channels.filter((c) => c.type === 4).length;
    await interaction.editReply({
      content:
        `📦 **Sauvegarde créée** : ${backup.roles.length} rôle(s), ${categories} catégorie(s), ${backup.channels.length - categories} salon(s), permissions et réglages du bot.\n` +
        '**Garde ce fichier** sur ton ordinateur : le disque de Render est effacé à chaque redéploiement, pas ton fichier. ' +
        'Pour tout recréer plus tard : `/restaurer` avec ce fichier. Il ne contient ni messages ni mots de passe.',
      files: [file],
    });
  },
};
