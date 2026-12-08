'use strict';

const { bot } = require('../../config/config');
const { sendText } = require('../../utils/messageUtils');

function formatUptime(ms) {
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const parts = [];
  if (d) parts.push(`${d}j`);
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  parts.push(`${sec}s`);
  return parts.join(' ');
}

module.exports = {
  name: 'status',
  aliases: [],
  description: 'État du bot (en ligne, version, uptime)',
  category: 'general',

  async execute({ sock, jid, sessionId, sessionType }) {
    const mem = process.memoryUsage();
    const rss = (mem.rss / 1024 / 1024).toFixed(1);
    const text =
      `🟢 *${bot.name}* — en ligne\n` +
      `📦 Version : *${bot.version}*\n` +
      `⏱ Uptime : *${formatUptime(process.uptime() * 1000)}*\n` +
      `💾 RAM : *${rss} Mo*\n` +
      `🔌 Session : *${sessionId || 'n/a'}* (${sessionType || '?'})\n` +
      `⚙️ Node : *${process.version}*`;

    await sendText(sock, jid, text);
  },
};