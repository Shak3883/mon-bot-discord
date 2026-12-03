// clear-commands.js
// À lancer UNE SEULE FOIS pour effacer toutes les anciennes commandes slash
// (par exemple celles créées avec un autre outil/site avant), qu'elles aient été
// enregistrées "globalement" ou "pour un serveur précis".
//
// Utilisation :
//   1. Remplis GUILD_ID dans ton .env avec l'ID de ton serveur Discord
//      (clic droit sur l'icône du serveur > Copier l'identifiant du serveur,
//      il faut le mode développeur activé : Discord > Réglages > Avancés).
//   2. node clear-commands.js
//   3. npm run deploy   (pour réenregistrer proprement les commandes actuelles)

const { REST, Routes } = require('discord.js');
const config = require('./config');

const rest = new REST().setToken(config.token);

(async () => {
  try {
    console.log('🧹 Suppression des commandes globales...');
    await rest.put(Routes.applicationCommands(config.clientId), { body: [] });
    console.log('✅ Commandes globales effacées.');

    if (config.guildId) {
      console.log(`🧹 Suppression des commandes spécifiques au serveur ${config.guildId}...`);
      await rest.put(Routes.applicationGuildCommands(config.clientId, config.guildId), { body: [] });
      console.log('✅ Commandes du serveur effacées.');
    } else {
      console.log('ℹ️ GUILD_ID non renseigné dans .env : les éventuelles commandes "serveur" n\'ont pas pu être nettoyées.');
      console.log('   Si des anciennes commandes traînent encore, remplis GUILD_ID et relance ce script.');
    }

    console.log('\n👉 Prochaine étape : lance "npm run deploy" pour réenregistrer les commandes actuelles.');
  } catch (err) {
    console.error('❌ Erreur :', err);
  }
})();
