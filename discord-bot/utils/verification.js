// utils/verification.js
// Vérification d'entrée : un bouton « J'accepte le règlement » qui donne un rôle, et (facultatif) le
// verrouillage du serveur pour que les salons soient cachés tant qu'on n'a pas ce rôle.

const { PermissionFlagsBits } = require('discord.js');

const BUTTON_PREFIX = 'verif_';

/** Clic sur le bouton de vérification (customId « verif_<idDuRôle> »). */
async function handleVerificationButton(interaction) {
  const roleId = interaction.customId.slice(BUTTON_PREFIX.length);
  const role = interaction.guild.roles.cache.get(roleId);
  if (!role) {
    return interaction.reply({ content: '❌ Ce rôle n\'existe plus. Préviens un administrateur.', ephemeral: true });
  }
  if (interaction.member.roles.cache.has(role.id)) {
    return interaction.reply({ content: '✅ Tu es déjà vérifié(e) !', ephemeral: true });
  }

  const me = interaction.guild.members.me;
  if (role.managed || !me.permissions.has(PermissionFlagsBits.ManageRoles) || role.position >= me.roles.highest.position) {
    return interaction.reply({
      content: '❌ Je ne peux pas te donner ce rôle (il est au-dessus du mien). Préviens un administrateur.',
      ephemeral: true,
    });
  }

  await interaction.member.roles.add(role, 'Vérification : règlement accepté');
  return interaction.reply({ content: '🎉 Merci ! Bienvenue, tu as maintenant accès au serveur.', ephemeral: true });
}

function allChannels(guild) {
  return [...guild.channels.cache.values()].filter((channel) => !channel.isThread());
}

/** Vrai si @everyone ne voit déjà pas ce salon (salon privé voulu : on n'y touche pas). */
function isHiddenFromEveryone(channel, everyone) {
  return Boolean(channel.permissionOverwrites.cache.get(everyone.id)?.deny.has(PermissionFlagsBits.ViewChannel));
}

/**
 * Cache tous les salons à @everyone et les montre au rôle de vérification.
 * - Les salons déjà privés (cachés à @everyone) ne sont pas touchés : le staff reste le staff.
 * - Le salon de vérification reste visible par tous (lecture seule) et disparaît pour les membres vérifiés.
 */
async function lockGuild(guild, role, verificationChannel) {
  const everyone = guild.roles.everyone;
  const stats = { locked: 0, skipped: 0, errors: 0 };

  await verificationChannel.permissionOverwrites.edit(everyone, {
    ViewChannel: true,
    ReadMessageHistory: true,
    SendMessages: false,
    AddReactions: false,
  }, { reason: 'Vérification : salon visible par tous' });
  await verificationChannel.permissionOverwrites.edit(role, { ViewChannel: false }, { reason: 'Vérification : masqué une fois vérifié' });

  for (const channel of allChannels(guild)) {
    if (channel.id === verificationChannel.id) continue;
    if (isHiddenFromEveryone(channel, everyone)) { stats.skipped++; continue; }
    try {
      await channel.permissionOverwrites.edit(everyone, { ViewChannel: false }, { reason: 'Vérification : serveur verrouillé' });
      await channel.permissionOverwrites.edit(role, { ViewChannel: true }, { reason: 'Vérification : accès après validation' });
      stats.locked++;
    } catch (err) {
      console.error(`[verification] ${channel.name} :`, err.message);
      stats.errors++;
    }
  }
  return stats;
}

/** Annule le verrouillage : retire les règles posées par lockGuild (reconnaissables à leur combinaison). */
async function unlockGuild(guild, role) {
  const everyone = guild.roles.everyone;
  const stats = { unlocked: 0, skipped: 0, errors: 0 };

  for (const channel of allChannels(guild)) {
    const overwriteEveryone = channel.permissionOverwrites.cache.get(everyone.id);
    const overwriteRole = channel.permissionOverwrites.cache.get(role.id);
    const lockedByUs = overwriteEveryone?.deny.has(PermissionFlagsBits.ViewChannel) && overwriteRole?.allow.has(PermissionFlagsBits.ViewChannel);
    const verificationChannel = overwriteEveryone?.allow.has(PermissionFlagsBits.ViewChannel) && overwriteRole?.deny.has(PermissionFlagsBits.ViewChannel);

    if (!lockedByUs && !verificationChannel) { stats.skipped++; continue; }
    try {
      await channel.permissionOverwrites.edit(everyone, { ViewChannel: null, ReadMessageHistory: null, SendMessages: null, AddReactions: null }, { reason: 'Vérification : serveur déverrouillé' });
      await channel.permissionOverwrites.edit(role, { ViewChannel: null }, { reason: 'Vérification : serveur déverrouillé' });
      stats.unlocked++;
    } catch (err) {
      console.error(`[verification] ${channel.name} :`, err.message);
      stats.errors++;
    }
  }
  return stats;
}

module.exports = { BUTTON_PREFIX, handleVerificationButton, lockGuild, unlockGuild };
