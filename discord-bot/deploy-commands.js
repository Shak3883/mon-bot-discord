// deploy-commands.js
// Script à lancer une fois (puis à chaque fois qu'on ajoute/modifie une commande)
// pour déclarer les commandes slash auprès de Discord.
//
// Utilisation : node deploy-commands.js

const fs = require('fs');
const path = require('path');
const { REST, Routes } = require('discord.js');
const config = require('./config');

const commands = [];
const commandsPath = path.join(__dirname, 'commands');
for (const file of fs.readdirSync(commandsPath).filter((f) => f.endsWith('.js'))) {
  const command = require(path.join(commandsPath, file));
  if (command?.data) commands.push(command.data.toJSON());
}

const rest = new REST().setToken(config.token);

(async () => {
  try {
    console.log(`🔄 Enregistrement de ${commands.length} commande(s) slash...`);

    if (config.guildId) {
      // Mode développement : la commande apparaît instantanément, mais seulement sur ce serveur.
      await rest.put(Routes.applicationGuildCommands(config.clientId, config.guildId), {
        body: commands,
      });
      console.log(`✅ Commandes enregistrées sur le serveur ${config.guildId}.`);
    } else {
      // Mode production : apparaît sur tous les serveurs où le bot est invité,
      // mais peut prendre jusqu'à 1h pour se propager.
      await rest.put(Routes.applicationCommands(config.clientId), { body: commands });
      console.log('✅ Commandes enregistrées globalement (peut prendre jusqu\'à 1h pour apparaître).');
    }
  } catch (err) {
    console.error('❌ Erreur lors de l\'enregistrement des commandes :', err);
  }
})();
