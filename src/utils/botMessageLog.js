'use strict';

const logs = new Map();
const MAX = 200;

function trackBotMessage(jid, key) {
  if (!jid || !key) return;
  const list = logs.get(jid) || [];
  list.push(key);
  if (list.length > MAX) list.splice(0, list.length - MAX);
  logs.set(jid, list);
}

function takeBotMessages(jid) {
  const list = logs.get(jid) || [];
  logs.delete(jid);
  return list;
}

module.exports = { trackBotMessage, takeBotMessages };