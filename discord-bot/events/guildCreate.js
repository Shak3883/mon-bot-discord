const { Events } = require('discord.js');

module.exports = {
  name: Events.GuildCreate,

  async execute(guild) {
    try {
      const client = guild.client;
      const body = [...client.commands.values()].map(c => c.data.toJSON());

      // Commandes enregistrées directement sur CE serveur = disponibles instantanément
      await guild.commands.set(body);

      console.log(`✅ Commandes enregistrées sur le nouveau serveur : ${guild.name}`);
    } catch (err) {
      console.error(`❌ Impossible d'enregistrer les commandes sur ${guild.name} :`, err);
    }
  },
};