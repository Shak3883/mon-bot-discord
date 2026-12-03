// index.js
// Point d'entrée du bot : connecte le client Discord, charge les commandes et les événements.

const fs = require('fs');
const path = require('path');
const { Client, GatewayIntentBits, Collection, Partials } = require('discord.js');
const config = require('./config');
const { startKeepAliveServer } = require('./server');
const { syncAllGuildCommands, syncGuildCommands } = require('./utils/commandSync');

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

// Au démarrage, on retire les anciennes commandes globales puis on publie
// les commandes immédiatement sur chacun des serveurs où le bot est présent.
client.once('ready', async () => {
  console.log(`✅ Connecté en tant que ${client.user.tag}.`);
  try {
    await syncAllGuildCommands(client);
  } catch (error) {
    console.error('❌ Erreur pendant la synchronisation des commandes :', error);
  }
});

// Quand le bot rejoint un nouveau serveur, ses commandes y sont publiées automatiquement.
client.on('guildCreate', async (guild) => {
  try {
    await syncGuildCommands(guild.id);
    console.log(`🎉 Commandes activées sur le nouveau serveur : ${guild.name}`);
  } catch (error) {
    console.error(`❌ Impossible d’activer les commandes sur ${guild.name} :`, error);
  }
});

startKeepAliveServer();
client.login(config.token);
