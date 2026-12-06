// commands/meme.js
// Récupère un meme aléatoire depuis une API publique (subreddit "wholesomememes",
// choisi exprès pour éviter le contenu problématique). Le bot ne contrôle pas ce
// que l'API renvoie : si ça pose un souci sur ton serveur, dis-le moi, je retire la commande.
const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const config = require('../config');

module.exports = {
  data: new SlashCommandBuilder().setName('meme').setDescription('Affiche un meme aléatoire'),

  async execute(interaction) {
    await interaction.deferReply();

    try {
      const res = await fetch('https://meme-api.com/gimme/wholesomememes');
      const data = await res.json();

      if (!data || data.nsfw || !data.url) {
        return interaction.editReply('❌ Impossible de récupérer un meme pour le moment, réessaie.');
      }

      const embed = new EmbedBuilder()
        .setColor(config.colors.info)
        .setTitle(data.title?.slice(0, 250) || 'Meme')
        .setImage(data.url)
        .setFooter({ text: `👍 ${data.ups ?? '?'} — r/${data.subreddit ?? 'memes'}` });

      await interaction.editReply({ embeds: [embed] });
    } catch (err) {
      console.error('[meme] Erreur :', err.message);
      await interaction.editReply('❌ Impossible de récupérer un meme pour le moment, réessaie plus tard.');
    }
  },
};
