// utils/giveaway.js
// Logique partagée pour terminer un giveaway (tirage au sort), utilisée à la fois par
// la commande /giveaway end et par la vérification automatique périodique.

const { EmbedBuilder } = require('discord.js');
const config = require('../config');
const { getGiveaway, markEnded } = require('./giveawayStore');

/**
 * Tire au sort `count` gagnants uniques parmi `participants`.
 */
function pickWinners(participants, count) {
  const shuffled = [...participants].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}

/**
 * Termine un giveaway : tire les gagnants, édite le message original, annonce le résultat.
 * Ne fait rien si le giveaway n'existe pas ou est déjà terminé.
 * @param {import('discord.js').Client} client
 * @param {string} messageId
 */
async function endGiveaway(client, messageId) {
  const giveaway = getGiveaway(messageId);
  if (!giveaway || giveaway.ended) return;

  const winners = pickWinners(giveaway.participants, giveaway.winnersCount);
  markEnded(messageId, winners);

  try {
    const channel = await client.channels.fetch(giveaway.channelId);
    if (!channel || !channel.isTextBased()) return;

    const message = await channel.messages.fetch(messageId).catch(() => null);

    const resultEmbed = new EmbedBuilder()
      .setColor(winners.length ? config.colors.success : config.colors.warning)
      .setTitle('🎉 Giveaway terminé !')
      .setDescription(
        `**Prix :** ${giveaway.prize}\n` +
          (winners.length
            ? `**Gagnant(s) :** ${winners.map((id) => `<@${id}>`).join(', ')}`
            : 'Personne n\'a participé, aucun gagnant.'),
      )
      .setFooter({ text: `${giveaway.participants.length} participant(s)` });

    if (message) {
      await message.edit({ embeds: [resultEmbed], components: [] }).catch(() => null);
    }

    if (winners.length) {
      await channel.send({
        content: `🎉 Félicitations ${winners.map((id) => `<@${id}>`).join(', ')} ! Tu remportes **${giveaway.prize}** !`,
      });
    } else {
      await channel.send(`😢 Le giveaway pour **${giveaway.prize}** est terminé, mais personne n'a participé.`);
    }
  } catch (err) {
    console.error('[giveaway] Erreur lors de la fin du giveaway :', err.message);
  }
}

module.exports = { endGiveaway, pickWinners };
