// commands/rappel.js
// ⚠️ Le rappel vit en mémoire : si le bot redémarre avant l'échéance (ex: déploiement
// sur Render), le rappel est perdu. Pour un usage ponctuel ça suffit largement.
const { SlashCommandBuilder } = require('discord.js');
const { parseDuration, formatDuration } = require('../utils/duration');

const MAX_DELAY_MS = 7 * 24 * 60 * 60 * 1000; // 7 jours max

module.exports = {
  data: new SlashCommandBuilder()
    .setName('rappel')
    .setDescription('Le bot t\'envoie un rappel en DM après un délai')
    .addStringOption((opt) => opt.setName('duree').setDescription('Ex: 10m, 2h, 1d (max 7 jours)').setRequired(true))
    .addStringOption((opt) => opt.setName('texte').setDescription('Ce que le bot doit te rappeler').setRequired(true)),

  async execute(interaction) {
    const durationInput = interaction.options.getString('duree');
    const text = interaction.options.getString('texte');
    const delayMs = parseDuration(durationInput);

    if (!delayMs || delayMs > MAX_DELAY_MS) {
      return interaction.reply({ content: '❌ Durée invalide (max 7 jours). Utilise un format comme `10m`, `2h`, `1d`.', ephemeral: true });
    }

    await interaction.reply({ content: `✅ D'accord, je te rappellerai ça en DM dans **${formatDuration(delayMs)}**.`, ephemeral: true });

    setTimeout(async () => {
      await interaction.user
        .send(`⏰ **Rappel** : ${text}`)
        .catch(() => null); // si les DM sont fermés, on abandonne silencieusement
    }, delayMs);
  },
};
