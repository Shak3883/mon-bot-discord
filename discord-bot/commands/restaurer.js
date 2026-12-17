// commands/restaurer.js
// Recrée la structure d'un serveur depuis un fichier créé par /sauvegarde.
// Restauration additive : elle crée ce qui manque et ne supprime ni ne modifie jamais l'existant.

const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { askConfirmation } = require('../utils/confirm');
const { validateBackup, summarizeBackup, restoreBackup } = require('../utils/backup');

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const DISCORD_CDN = /(^|\.)discord(app)?\.(com|net)$/i;

module.exports = {
  data: new SlashCommandBuilder()
    .setName('restaurer')
    .setDescription('Recrée rôles et salons depuis un fichier de /sauvegarde (ne supprime rien)')
    .addAttachmentOption((opt) => opt.setName('fichier').setDescription('Le fichier .json créé par /sauvegarde').setRequired(true))
    .addBooleanOption((opt) => opt.setName('reglages').setDescription('Restaurer aussi les réglages du bot : salon de bienvenue, logs... (défaut : oui)'))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    const attachment = interaction.options.getAttachment('fichier');
    const restoreSettings = interaction.options.getBoolean('reglages') ?? true;

    let hostname = '';
    try {
      hostname = new URL(attachment.url).hostname;
    } catch {
      /* hostname vide : refusé juste après */
    }
    if (!DISCORD_CDN.test(hostname)) {
      return interaction.reply({ content: '❌ Le fichier doit être envoyé directement dans Discord.', ephemeral: true });
    }
    if (attachment.size > MAX_FILE_BYTES) {
      return interaction.reply({ content: '❌ Fichier trop gros (2 Mo maximum).', ephemeral: true });
    }
    if (!/\.json$/i.test(attachment.name || '')) {
      return interaction.reply({ content: '❌ Il faut le fichier **.json** créé par `/sauvegarde`.', ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });

    let data;
    try {
      const response = await fetch(attachment.url);
      if (!response.ok) throw new Error(`téléchargement impossible (${response.status})`);
      data = validateBackup(JSON.parse(await response.text()));
    } catch (err) {
      const message = err instanceof SyntaxError ? 'Le fichier n\'est pas un JSON valide.' : err.message;
      return interaction.editReply(`❌ ${message}`);
    }

    const summary = summarizeBackup(interaction.guild, data);
    if (summary.missingRoles + summary.missingCategories + summary.missingChannels === 0 && !restoreSettings) {
      return interaction.editReply('✅ Tout existe déjà : rien à restaurer.');
    }

    const confirmed = await askConfirmation(interaction, {
      content:
        `📦 **Restaurer la sauvegarde « ${data.guild?.name ?? 'serveur'} » ?**\n` +
        `• Rôles à créer : **${summary.missingRoles}** (sur ${summary.roles})\n` +
        `• Catégories à créer : **${summary.missingCategories}** (sur ${summary.categories})\n` +
        `• Salons à créer : **${summary.missingChannels}** (sur ${summary.channels})\n` +
        `• Réglages du bot : ${restoreSettings ? 'restaurés' : 'non restaurés'}\n` +
        '**Rien n\'est supprimé ni modifié** : seul ce qui manque est créé.',
      confirmLabel: 'Restaurer',
    });
    if (!confirmed) return;

    const report = await restoreBackup(interaction.guild, data, { restoreSettings });
    const lines = [
      '✅ **Restauration terminée.**',
      `• Rôles créés : **${report.rolesCreated}** (déjà présents : ${report.rolesSkipped})`,
      `• Catégories créées : **${report.categoriesCreated}**`,
      `• Salons créés : **${report.channelsCreated}** (déjà présents : ${report.channelsSkipped})`,
      `• Réglages du bot restaurés : **${report.settingsRestored}**`,
    ];
    if (report.errors.length) {
      lines.push(`\n⚠️ **${report.errors.length} élément(s) n'ont pas pu être recréés :**`, ...report.errors.slice(0, 8).map((e) => `• ${e}`));
      lines.push('Cause la plus fréquente : mon rôle est trop bas ou il me manque des permissions.');
    }
    await interaction.editReply({ content: lines.join('\n').slice(0, 1900), components: [] });
  },
};
