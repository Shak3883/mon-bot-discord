// commands/devine-le-nombre.js
// Un petit jeu par salon : le bot choisit un nombre entre 1 et 100, les membres devinent.
// L'état du jeu vit en mémoire (pas besoin de fichier, une partie ne dure jamais longtemps).
const { SlashCommandBuilder } = require('discord.js');

// Map<channelId, { secret: number, attempts: number }>
const games = new Map();

module.exports = {
  data: new SlashCommandBuilder()
    .setName('devine-le-nombre')
    .setDescription('Devine le nombre secret entre 1 et 100 (ou lance une nouvelle partie)')
    .addIntegerOption((opt) =>
      opt.setName('nombre').setDescription('Ta proposition').setMinValue(1).setMaxValue(100).setRequired(false),
    ),

  async execute(interaction) {
    const channelId = interaction.channel.id;
    const guess = interaction.options.getInteger('nombre');

    let game = games.get(channelId);

    if (!game) {
      game = { secret: Math.floor(Math.random() * 100) + 1, attempts: 0 };
      games.set(channelId, game);

      if (guess === null) {
        return interaction.reply('🎯 Nouvelle partie lancée dans ce salon ! Devine un nombre entre **1** et **100** avec `/devine-le-nombre nombre:50`.');
      }
    }

    if (guess === null) {
      return interaction.reply(`🎯 Une partie est déjà en cours ici (${game.attempts} tentative(s)). Propose un nombre avec \`/devine-le-nombre nombre:...\`.`);
    }

    game.attempts += 1;

    if (guess === game.secret) {
      games.delete(channelId);
      return interaction.reply(`🎉 **Gagné !** Le nombre était bien **${guess}**. Trouvé en ${game.attempts} tentative(s) par ${interaction.user} !`);
    }

    const hint = guess < game.secret ? '📈 Plus grand !' : '📉 Plus petit !';
    return interaction.reply(`${hint} (tentative n°${game.attempts})`);
  },
};
