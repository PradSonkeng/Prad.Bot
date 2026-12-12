'use strict';

const { makeGuardCommand } = require('./_guardToggle');

module.exports = {
  name: 'antilien',
  aliases: ['antilink', 'antiliens'],
  description: 'Interdit l\'envoi de liens aux membres (avertissements puis retrait)',
  category: 'admin',
  groupOnly: true,

  execute: makeGuardCommand({
    command: 'antilien',
    setting: 'antiLink',
    type: 'link',
    title: 'Anti-lien',
    what: 'l\'envoi de liens',
    forbidden: 'Les liens sont désormais interdits aux membres',
  }),
};
