// events/ready.js
// Se déclenche une seule fois, quand le bot vient de se connecter.

const { listAll, removeTempban } = require('../utils/tempbanStore');
const { listActive } = require('../utils/giveawayStore');
const { endGiveaway } = require('../utils/giveaway');

module.exports = {
  name: 'ready',
  once: true,

  async execute(client) {
    console.log(`✅ Connecté en tant que ${client.user.tag}`);
    const body = [...client.commands.values()].map(c => c.data.toJSON());
await client.application.commands.set([]);
for (const guild of client.guilds.cache.values()) {
  try { await guild.commands.set(body); } catch (e) { console.error(e); }
}
    const { ActivityType } = require('discord.js');
client.user.setActivity('Beat a Beast', { type: ActivityType.Watching });
    client.user.setActivity('/ping pour me tester', { type: 3 }); // type 3 = "Regarde"

    // Au démarrage : si un ban temporaire ou un giveaway est arrivé à échéance pendant
    // que le bot était hors ligne (redémarrage, etc.), on le traite tout de suite.
    await checkTempbans(client);
    await checkGiveaways(client);
    // Puis on revérifie toutes les minutes.
    setInterval(() => checkTempbans(client), 60 * 1000);
    setInterval(() => checkGiveaways(client), 30 * 1000);
  },
};

async function checkGiveaways(client) {
  const now = Date.now();
  for (const giveaway of listActive()) {
    if (now >= giveaway.endsAt) {
      await endGiveaway(client, giveaway.messageId);
    }
  }
}

async function checkTempbans(client) {
  const now = Date.now();
  for (const { guildId, userId, unbanAt } of listAll()) {
    if (now < unbanAt) continue;

    try {
      const guild = await client.guilds.fetch(guildId);
      await guild.members.unban(userId, 'Durée du bannissement temporaire écoulée').catch(() => null);
      console.log(`⏳ Débanni automatiquement : ${userId} sur ${guild.name}`);
    } catch (err) {
      console.error('[tempban] Erreur lors du déban automatique :', err.message);
    } finally {
      removeTempban(guildId, userId);
    }
  }
}
