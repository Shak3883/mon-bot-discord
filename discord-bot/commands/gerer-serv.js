// commands/gerer-serv.js
// Panneau de contrôle réservé au propriétaire du bot (toi).
// Permet de choisir N'IMPORTE QUEL serveur où le bot est présent, puis d'y exécuter
// une action (donner un rôle, envoyer un message, bannir, etc.) SANS avoir à être
// toi-même sur ce serveur ni à y taper la commande.
//
// ⚠️ Limite technique importante : Discord ne permet pas d'afficher un menu "choisis
// un rôle/membre/salon" pour un AUTRE serveur que celui où la commande est lancée.
// C'est pour ça que les étapes suivantes (rôle, membre, salon) se font en tapant un nom
// ou un ID dans un petit formulaire, plutôt qu'avec un menu déroulant classique.
//
// La suite du processus (clics sur les menus, formulaires) est gérée dans
// events/interactionCreate.js (tout ce qui commence par le préfixe "gererserv::").

const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('gerer-serv')
    .setDescription('[Propriétaire uniquement] Gère n\'importe quel serveur où le bot est présent, à distance')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    if (interaction.user.id !== process.env.OWNER_ID) {
      return interaction.reply({ content: '❌ Cette commande est réservée au propriétaire du bot.', ephemeral: true });
    }

    if (!process.env.OWNER_ID) {
      return interaction.reply({
        content: '❌ La variable OWNER_ID n\'est pas configurée sur Render. Ajoute-la dans Environment avec ton propre ID Discord.',
        ephemeral: true,
      });
    }

    const guilds = [...interaction.client.guilds.cache.values()];

    if (guilds.length === 0) {
      return interaction.reply({ content: '❌ Le bot n\'est présent sur aucun serveur.', ephemeral: true });
    }

    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle('🛠️ Panneau de gestion à distance')
      .setDescription('Choisis le serveur sur lequel tu veux agir :');

    const menu = new StringSelectMenuBuilder()
      .setCustomId('gererserv::pickguild')
      .setPlaceholder('Choisis un serveur...')
      .addOptions(
        guilds.slice(0, 25).map((g) => ({
          label: g.name.slice(0, 100),
          description: `${g.memberCount} membre(s)`,
          value: g.id,
        })),
      );

    const row = new ActionRowBuilder().addComponents(menu);

    await interaction.reply({
      embeds: [embed],
      components: [row],
      ephemeral: true,
      ...(guilds.length > 25 ? { content: `⚠️ Le bot est sur ${guilds.length} serveurs, seuls les 25 premiers sont affichés.` } : {}),
    });
  },
};
