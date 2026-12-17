// utils/confirm.js
// Demande une confirmation par boutons (réservée à la personne qui a lancé la commande).
// Sert aux actions qui modifient beaucoup de choses d'un coup (verrouillage, restauration...).

const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');

/**
 * @param {import('discord.js').ChatInputCommandInteraction} interaction
 * @param {{content: string, confirmLabel?: string}} options
 * @returns {Promise<boolean>} true si la personne a confirmé (le message affiche alors « en cours »)
 */
async function askConfirmation(interaction, { content, confirmLabel = 'Confirmer' }) {
  const yesId = `confirm_yes_${interaction.id}`;
  const noId = `confirm_no_${interaction.id}`;

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(yesId).setLabel(confirmLabel).setEmoji('✅').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId(noId).setLabel('Annuler').setEmoji('❌').setStyle(ButtonStyle.Secondary),
  );

  const payload = { content, components: [row] };
  if (interaction.deferred || interaction.replied) await interaction.editReply(payload);
  else await interaction.reply({ ...payload, ephemeral: true });

  const target = interaction.channel || (await interaction.fetchReply());
  try {
    const click = await target.awaitMessageComponent({
      filter: (i) => i.user.id === interaction.user.id && (i.customId === yesId || i.customId === noId),
      time: 60_000,
    });
    if (click.customId === noId) {
      await click.update({ content: '❌ Annulé, rien n\'a été modifié.', components: [] });
      return false;
    }
    await click.update({ content: '⏳ En cours... (ça peut prendre un moment)', components: [] });
    return true;
  } catch {
    await interaction.editReply({ content: '⏱️ Temps écoulé, rien n\'a été modifié.', components: [] }).catch(() => null);
    return false;
  }
}

module.exports = { askConfirmation };
