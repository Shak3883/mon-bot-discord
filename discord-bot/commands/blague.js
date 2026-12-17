// commands/blague.js
const { SlashCommandBuilder } = require('discord.js');

const BLAGUES = [
  'Pourquoi les plongeurs plongent-ils toujours en arrière et jamais en avant ? Parce que sinon ils tombent dans le bateau.',
  'Qu\'est-ce qu\'un crocodile qui surveille la pharmacie ? Un crocodile aux aguets.',
  'Comment appelle-t-on un chat tombé dans un pot de peinture le jour de Noël ? Un chat-peint de Noël.',
  'Pourquoi les poissons détestent l\'ordinateur ? Parce qu\'ils ont peur du net.',
  'Quel est le comble pour un électricien ? De ne pas être au courant.',
  'Que dit une imprimante à une autre imprimante ? "Ce bouton est à toi ou à moi ?"',
  'Pourquoi le football c\'est beau ? Parce que ça se joue à onze contre onze et à la fin c\'est l\'Allemagne qui gagne.',
  'Quel est le comble pour un jardinier ? De se faire mettre à la porte alors qu\'il tient les clés des champs.',
  'Qu\'est-ce qu\'un geek met dans ses céréales ? Des octets.',
  'Pourquoi les développeurs confondent Halloween et Noël ? Parce que Oct 31 == Dec 25.',
  'Deux antennes se marient. La cérémonie était nulle mais la réception excellente.',
  'Que dit un informaticien quand il s\'ennuie ? Rien, il reste bug.',
  'Pourquoi le livre de maths est triste ? Parce qu\'il a trop de problèmes.',
  'Comment appelle-t-on un os qui ne sert à rien ? Un os-cessoire.',
  'Qu\'est-ce qui est jaune et qui attend ? Jonathan.',
];

module.exports = {
  data: new SlashCommandBuilder().setName('blague').setDescription('Raconte une blague aléatoire'),

  async execute(interaction) {
    const blague = BLAGUES[Math.floor(Math.random() * BLAGUES.length)];
    await interaction.reply(`😂 ${blague}`);
  },
};
