'use strict';

const axios = require('axios');
const { sendText } = require('../../utils/messageUtils');

const LANG = /^[a-z]{2}$/i;
const PAIR = /^([a-z]{2})>([a-z]{2})$/i;

function parse(args) {
  if (!args.length) return null;
  const pair = args[0].match(PAIR);
  if (pair && args.length > 1) {
    return { sl: pair[1].toLowerCase(), tl: pair[2].toLowerCase(), q: args.slice(1).join(' ') };
  }
  if (LANG.test(args[0]) && args.length > 1) {
    return { sl: 'auto', tl: args[0].toLowerCase(), q: args.slice(1).join(' ') };
  }
  return { sl: 'auto', tl: 'fr', q: args.join(' ') };
}

module.exports = {
  name: 'traduzir',
  aliases: ['traduire', 'translate', 'tr'],
  description: 'Traduction instantanée',
  category: 'tools',
  async execute({ sock, jid, args, prefix }) {
    const parsed = parse(args);
    if (!parsed?.q) {
      return sendText(
        sock,
        jid,
        `Usage :\n${prefix}traduzir bonjour tout le monde\n${prefix}traduzir en bonjour\n${prefix}traduzir fr>pt bonjour`
      );
    }

    try {
      const { data } = await axios.get('https://translate.googleapis.com/translate_a/single', {
        params: { client: 'gtx', sl: parsed.sl, tl: parsed.tl, dt: 't', q: parsed.q.slice(0, 1500) },
        timeout: 15000,
      });
      const text = (data?.[0] || []).map(part => part?.[0] || '').join('').trim();
      const detected = data?.[2] || parsed.sl;
      if (!text) return sendText(sock, jid, 'Traduction vide.');
      await sendText(sock, jid, `🌐 *${detected}* → *${parsed.tl}*\n${text}`);
    } catch (_) {
      await sendText(sock, jid, 'Traduction indisponible pour le moment.');
    }
  },
};