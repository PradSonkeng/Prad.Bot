'use strict';

const { makeGuardCommand } = require('./_guardToggle');

module.exports = {
  name: 'antistatus',
  aliases: ['antistory', 'antistatut'],
  description: 'Interdit les statuts de groupe aux membres (avertissements puis retrait)',
  category: 'admin',
  groupOnly: true,

  execute: makeGuardCommand({
    command: 'antistatus',
    setting: 'antiStatus',
    type: 'status',
    title: 'Anti-statut',
    what: 'la publication de statuts de groupe',
    forbidden: 'Les statuts de groupe sont désormais interdits aux membres',
  }),
};
