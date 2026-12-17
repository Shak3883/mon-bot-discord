// /role-temp — donne un rôle pendant une durée définie, puis le retire automatiquement.
// Attention : les minuteurs sont en mémoire. Un redémarrage de Render avant l’échéance
// interrompt le minuteur ; le rôle ne sera alors pas retiré automatiquement.
const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { parseDuration, formatDuration } = require('../utils/duration');

const MAX_DURATION_MS = 7 * 24 * 60 * 60 * 1000; // 7 jours
const activeTimers = new Map();

module.exports = {
  data: new SlashCommandBuilder()
    .setName('role-temp')
    .setDescription('Donne temporairement un rôle à un membre')
    .addUserOption((option) =>
      option.setName('membre').setDescription('Le membre qui recevra le rôle').setRequired(true),
    )
    .addRoleOption((option) =>
      option.setName('role').setDescription('Le rôle à donner temporairement').setRequired(true),
    )
    .addStringOption((option) =>
      option
        .setName('duree')
        .setDescription('Durée : 10m, 2h, 1d (maximum 7 jours)')
        .setRequired(true),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles),

  async execute(interaction) {
    if (!interaction.inGuild()) {
      return interaction.reply({ content: '❌ Cette commande doit être utilisée dans un serveur.', ephemeral: true });
    }

    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageRoles)) {
      return interaction.reply({ content: '❌ Il te faut la permission **Gérer les rôles**.', ephemeral: true });
    }

    const targetUser = interaction.options.getUser('membre', true);
    const role = interaction.options.getRole('role', true);
    const durationInput = interaction.options.getString('duree', true);
    const durationMs = parseDuration(durationInput);

    if (!durationMs || durationMs <= 0 || durationMs > MAX_DURATION_MS) {
      return interaction.reply({
        content: '❌ Durée invalide. Utilise par exemple `10m`, `2h` ou `1d` (maximum `7d`).',
        ephemeral: true,
      });
    }

    if (role.id === interaction.guild.id || role.managed) {
      return interaction.reply({ content: '❌ Ce rôle ne peut pas être attribué manuellement.', ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });

    const [target, actor, botMember] = await Promise.all([
      interaction.guild.members.fetch(targetUser.id).catch(() => null),
      interaction.guild.members.fetch(interaction.user.id).catch(() => null),
      interaction.guild.members.fetchMe().catch(() => null),
    ]);

    if (!target) {
      return interaction.editReply('❌ Ce membre ne se trouve plus sur le serveur.');
    }
    if (!actor || !botMember) {
      return interaction.editReply('❌ Impossible de vérifier les rôles et permissions sur ce serveur.');
    }
    if (!botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
      return interaction.editReply('❌ Je n’ai pas la permission **Gérer les rôles**.');
    }
    if (role.position >= botMember.roles.highest.position) {
      return interaction.editReply('❌ Ce rôle est au-dessus de mon rôle le plus élevé. Remonte mon rôle dans la hiérarchie.');
    }
    if (
      !actor.permissions.has(PermissionFlagsBits.Administrator) &&
      role.position >= actor.roles.highest.position
    ) {
      return interaction.editReply('❌ Tu ne peux pas gérer un rôle égal ou supérieur à ton rôle le plus élevé.');
    }
    if (target.roles.cache.has(role.id)) {
      return interaction.editReply(`ℹ️ ${target} possède déjà le rôle ${role}.`);
    }

    try {
      await target.roles.add(role, `Rôle temporaire de ${formatDuration(durationMs)} — demandé par ${interaction.user.tag}`);
    } catch (error) {
      console.error('[role-temp] Échec de l’attribution :', error);
      return interaction.editReply('❌ Je n’ai pas réussi à attribuer ce rôle. Vérifie ma hiérarchie et mes permissions.');
    }

    const timerKey = `${interaction.guild.id}:${target.id}:${role.id}`;
    const previousTimer = activeTimers.get(timerKey);
    if (previousTimer) clearTimeout(previousTimer);

    const guildId = interaction.guild.id;
    const memberId = target.id;
    const roleId = role.id;
    const timer = setTimeout(async () => {
      activeTimers.delete(timerKey);
      try {
        const guild = await interaction.client.guilds.fetch(guildId).catch(() => null);
        if (!guild) return;
        const [member, freshRole] = await Promise.all([
          guild.members.fetch(memberId).catch(() => null),
          guild.roles.fetch(roleId).catch(() => null),
        ]);
        if (member && freshRole && member.roles.cache.has(roleId)) {
          await member.roles.remove(freshRole, 'Fin du rôle temporaire');
          console.log(`[role-temp] Rôle ${roleId} retiré à ${memberId} sur ${guildId}.`);
        }
      } catch (error) {
        console.error('[role-temp] Échec du retrait automatique :', error);
      }
    }, durationMs);
    timer.unref?.();
    activeTimers.set(timerKey, timer);

    return interaction.editReply(
      `✅ Le rôle ${role} a été donné à ${target} pendant **${formatDuration(durationMs)}**. Il sera retiré automatiquement à la fin de cette durée.`,
    );
  },
};
