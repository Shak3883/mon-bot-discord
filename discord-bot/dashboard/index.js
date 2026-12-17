// index.js
// Point d'entrée du bot : connecte le client Discord, charge les commandes et les événements.

const fs = require('fs');
const path = require('path');
const { Client, GatewayIntentBits, Collection, Partials, ActivityType, Events } = require('discord.js');
const config = require('./config');
const { startKeepAliveServer } = require('./server');
const { syncAllGuildCommands, syncGuildCommands } = require('./utils/commandSync');
const { listAll: listTempbans, removeTempban } = require('./utils/tempbanStore');
const { listActive: listActiveGiveaways } = require('./utils/giveawayStore');
const { endGiveaway } = require('./utils/giveaway');
const { sweepEmptyTempChannels } = require('./utils/tempVoice');

if (!config.token || !config.clientId) {
  console.error(
    '❌ DISCORD_TOKEN et/ou CLIENT_ID manquant(s) dans le fichier .env. Regarde .env.example pour savoir quoi remplir.',
  );
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers, // nécessaire pour bienvenue/départ + gestion des rôles
    GatewayIntentBits.GuildMessages, // nécessaire pour voir les messages (anti-spam)
    GatewayIntentBits.MessageContent, // nécessaire pour analyser le contenu des messages
    GatewayIntentBits.GuildVoiceStates, // nécessaire pour les vocaux temporaires (/vocal-temporaire)
  ],
  partials: [Partials.GuildMember, Partials.User],
});

client.commands = new Collection();

// --- Chargement automatique des commandes dans /commands ---
const commandsPath = path.join(__dirname, 'commands');
for (const file of fs.readdirSync(commandsPath).filter((f) => f.endsWith('.js'))) {
  const command = require(path.join(commandsPath, file));
  if (command?.data && command?.execute) {
    client.commands.set(command.data.name, command);
  } else {
    console.warn(`⚠️ La commande ${file} n'a pas la bonne structure (data/execute manquant).`);
  }
}

// --- Chargement automatique des événements dans /events ---
const eventsPath = path.join(__dirname, 'events');
for (const file of fs.readdirSync(eventsPath).filter((f) => f.endsWith('.js'))) {
  const event = require(path.join(eventsPath, file));
  if (event.once) {
    client.once(event.name, (...args) => event.execute(...args, client));
  } else {
    client.on(event.name, (...args) => event.execute(...args, client));
  }
}

// --- Vérifications périodiques : tempbans et giveaways arrivés à échéance ---
async function checkTempbans() {
  const now = Date.now();
  for (const { guildId, userId, unbanAt } of listTempbans()) {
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

async function checkGiveaways() {
  const now = Date.now();
  for (const giveaway of listActiveGiveaways()) {
    if (now >= giveaway.endsAt) {
      await endGiveaway(client, giveaway.messageId).catch((err) => console.error('[giveaway] Erreur :', err.message));
    }
  }
}

// Au démarrage, on retire les anciennes commandes globales puis on publie
// les commandes immédiatement sur chacun des serveurs où le bot est présent.
// Events.ClientReady vaut 'ready' ou 'clientReady' selon la version de discord.js : plus d'avertissement de dépréciation.
client.once(Events.ClientReady, async () => {
  console.log(`✅ Connecté en tant que ${client.user.tag}.`);
  try {
    await syncAllGuildCommands(client);
  } catch (error) {
    console.error('❌ Erreur pendant la synchronisation des commandes :', error);
  }

  client.user.setActivity('Beat a Beast', { type: ActivityType.Playing });

  // Supprime les vocaux temporaires restés vides pendant que le bot était hors ligne.
  await sweepEmptyTempChannels(client).catch((err) => console.error('[vocal-temporaire] Nettoyage :', err.message));

  // Si un ban temporaire ou un giveaway est arrivé à échéance pendant que le bot
  // était hors ligne (redémarrage, etc.), on le traite tout de suite...
  await checkTempbans();
  await checkGiveaways();
  // ...puis on revérifie régulièrement.
  setInterval(checkTempbans, 60 * 1000);
  setInterval(checkGiveaways, 30 * 1000);
});

// Quand le bot rejoint un nouveau serveur, ses commandes y sont publiées automatiquement.
client.on('guildCreate', async (guild) => {
  try {
    await syncGuildCommands(guild.id);
    console.log(`🎉 Commandes activées sur le nouveau serveur : ${guild.name}`);
  } catch (error) {
    console.error(`❌ Impossible d'activer les commandes sur ${guild.name} :`, error);
  }
});

startKeepAliveServer(client);
client.login(config.token);
