const { SlashCommandBuilder } = require('discord.js');
module.exports = {
  data: new SlashCommandBuilder().setName('choisir').setDescription('Le bot choisit à ta place')
    .addStringOption((o) => o.setName('options').setDescription('Sépare les choix par des virgules').setRequired(true).setMaxLength(500)),
  async execute(interaction) {
    const liste = interaction.options.getString('options').split(',').map((s) => s.trim()).filter(Boolean);
    if (liste.length < 2) return interaction.reply({ content: 'Donne au moins 2 choix, séparés par des virgules.', flags: 64 });
    await interaction.reply({ content: `🎯 Je choisis : **${liste[Math.floor(Math.random() * liste.length)]}**`, allowedMentions: { parse: [] } });
  },
};
