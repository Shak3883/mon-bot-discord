// deploy-commands.js
// Enregistre toutes les commandes sur TOUS les serveurs où le bot est présent.
// Les commandes de serveur se mettent à jour immédiatement.
// Utilisation : npm run deploy

const { Client, GatewayIntentBits } = require('discord.js');
const config = require('./config');
const { syncAllGuildCommands } = require('./utils/commandSync');

if (!config.token || !config.clientId) {
  console.error('❌ DISCORD_TOKEN et/ou CLIENT_ID manquant(s) dans le fichier .env.');
  process.exit(1);
}

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once('ready', async () => {
  try {
    const result = await syncAllGuildCommands(client);
    console.log(`✅ Déploiement terminé : ${result.commandCount} commande(s), ${result.synced}/${result.guildCount} serveur(s).`);
    if (result.failed > 0) process.exitCode = 1;
  } catch (error) {
    console.error('❌ Échec du déploiement des commandes :', error);
    process.exitCode = 1;
  } finally {
    client.destroy();
  }
});

client.login(config.token).catch((error) => {
  console.error('❌ Connexion Discord impossible :', error.message);
  process.exitCode = 1;
});
