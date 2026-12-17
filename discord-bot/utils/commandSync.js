// utils/commandSync.js
// Enregistre les commandes comme commandes de serveur (guild commands).
// Contrairement aux commandes globales, les commandes de serveur se mettent à jour
// immédiatement. On les synchronise sur chaque serveur où le bot est présent.

const fs = require('fs');
const path = require('path');
const { REST, Routes } = require('discord.js');
const config = require('../config');

function loadCommandPayload() {
  const commandsPath = path.join(__dirname, '..', 'commands');
  const files = fs.readdirSync(commandsPath).filter((file) => file.endsWith('.js'));
  const commands = [];
  const names = new Set();

  for (const file of files) {
    const command = require(path.join(commandsPath, file));
    if (!command?.data?.toJSON || typeof command.execute !== 'function') {
      console.warn(`⚠️ Commande ignorée pendant la synchronisation : ${file}`);
      continue;
    }

    const data = command.data.toJSON();
    if (names.has(data.name)) {
      throw new Error(`Deux fichiers utilisent le même nom de commande : /${data.name}`);
    }
    names.add(data.name);
    commands.push(data);
  }

  return commands;
}

function createRestClient() {
  if (!config.token || !config.clientId) {
    throw new Error('DISCORD_TOKEN ou CLIENT_ID manquant dans les variables d’environnement.');
  }
  return new REST({ version: '10' }).setToken(config.token);
}

async function clearGlobalCommands(rest) {
  await rest.put(Routes.applicationCommands(config.clientId), { body: [] });
  console.log('🧹 Anciennes commandes globales supprimées.');
}

async function syncGuildCommands(guildId, options = {}) {
  const rest = options.rest || createRestClient();
  const commands = options.commands || loadCommandPayload();

  await rest.put(Routes.applicationGuildCommands(config.clientId, guildId), {
    body: commands,
  });

  console.log(`✅ ${commands.length} commande(s) synchronisée(s) sur le serveur ${guildId}.`);
  return commands.length;
}

async function syncAllGuildCommands(client) {
  const rest = createRestClient();
  const commands = loadCommandPayload();
  const guildIds = [...client.guilds.cache.keys()];
  let synced = 0;
  let failed = 0;

  try {
    await clearGlobalCommands(rest);
  } catch (error) {
    console.error('⚠️ Impossible de nettoyer les commandes globales :', error.message);
  }

  console.log(`🔄 Synchronisation de ${commands.length} commande(s) sur ${guildIds.length} serveur(s)...`);

  for (const guildId of guildIds) {
    try {
      await syncGuildCommands(guildId, { rest, commands });
      synced += 1;
    } catch (error) {
      failed += 1;
      console.error(`❌ Synchronisation impossible sur le serveur ${guildId} :`, error.message);
    }
  }

  console.log(`🏁 Synchronisation terminée : ${synced} serveur(s) réussi(s), ${failed} échec(s).`);
  return { commandCount: commands.length, guildCount: guildIds.length, synced, failed };
}

module.exports = {
  loadCommandPayload,
  syncGuildCommands,
  syncAllGuildCommands,
};
