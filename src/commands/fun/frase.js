'use strict';

const { sendText } = require('../../utils/messageUtils');

const QUOTES = [
  'Le succès, c\'est d\'aller d\'échec en échec sans perdre son enthousiasme.',
  'Commence là où tu es. Utilise ce que tu as. Fais ce que tu peux.',
  'La discipline bat le talent quand le talent ne travaille pas.',
  'Ce que tu fais aujourd\'hui peut améliorer tous tes lendemains.',
  'N\'attends pas l\'occasion. Crée-la.',
  'Petit progrès chaque jour vaut mieux qu\'un grand plan jamais lancé.',
];

module.exports = {
  name: 'frase',
  aliases: ['citation', 'quote'],
  description: 'Citation motivante',
  category: 'fun',

  async execute({ sock, jid }) {
    const q = QUOTES[Math.floor(Math.random() * QUOTES.length)];
    await sendText(sock, jid, q);
  },
};