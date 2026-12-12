'use strict';

const crypto = require('crypto');
const axios = require('axios');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const { sendText } = require('../../utils/messageUtils');

const MAX_BYTES = 25 * 1024 * 1024;

module.exports = {
  name: 'scan',
  aliases: ['virus', 'vt'],
  description: 'Analyser un fichier (VirusTotal)',
  category: 'tools',
  heavy: true,
  cooldown: 20,
  timeout: 90,

  async execute({ sock, jid, msg, prefix }) {
    const quoted = msg?.message?.extendedTextMessage?.contextInfo?.quotedMessage
      || msg?.message?.quotedMessage;
    if (!quoted) {
      return sendText(sock, jid, `Réponds à un document, une image ou une vidéo avec ${prefix}scan`);
    }

    const key = process.env.VT_API_KEY;
    if (!key) {
      return sendText(sock, jid, 'Scan non configuré. Ajoute VT_API_KEY (clé VirusTotal) dans .env.');
    }

    const media = pickMedia(quoted);
    if (!media) {
      return sendText(sock, jid, 'Aucun fichier dans le message cité.');
    }

    try {
      await sendText(sock, jid, 'Analyse en cours…');
      const buf = await readMedia(media.node, media.type);
      if (buf.length > MAX_BYTES) {
        return sendText(sock, jid, 'Fichier trop gros pour le scan (25 MB max).');
      }
      const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
      const report = await virustotal(sha256, buf, key, media.fileName || 'fichier');
      await sendText(sock, jid, report);
    } catch (err) {
      await sendText(sock, jid, 'Scan impossible : ' + (err.message || 'erreur').slice(0, 160));
    }
  },
};

function pickMedia(quoted) {
  const map = [
    ['documentMessage', 'document'],
    ['imageMessage', 'image'],
    ['videoMessage', 'video'],
    ['audioMessage', 'audio'],
    ['stickerMessage', 'sticker'],
  ];
  for (const [field, type] of map) {
    if (quoted[field]) {
      return {
        type,
        node: quoted[field],
        fileName: quoted[field].fileName || quoted[field].mimetype || type,
      };
    }
  }
  return null;
}

async function readMedia(node, type) {
  const stream = await downloadContentFromMessage(node, type);
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function virustotal(sha256, buf, key, fileName) {
  const headers = { 'x-apikey': key };
  let data;
  try {
    const res = await axios.get(`https://www.virustotal.com/api/v3/files/${sha256}`, {
      headers,
      timeout: 20000,
    });
    data = res.data?.data?.attributes;
  } catch (err) {
    if (err.response && err.response.status === 404) {
      const FormData = require('form-data');
      const form = new FormData();
      form.append('file', buf, { filename: String(fileName).slice(0, 80) });
      await axios.post('https://www.virustotal.com/api/v3/files', form, {
        headers: { ...headers, ...form.getHeaders() },
        timeout: 60000,
        maxBodyLength: MAX_BYTES + 1024 * 1024,
      });
      return (
        `Fichier envoyé à VirusTotal.\n` +
        `SHA-256 : ${sha256}\n` +
        `Le rapport n'est pas encore prêt. Relance scan dans une minute.`
      );
    }
    throw err;
  }

  const stats = data.last_analysis_stats || {};
  const mal = stats.malicious || 0;
  const sus = stats.suspicious || 0;
  const harm = stats.harmless || 0;
  const und = stats.undetected || 0;
  const verdict = mal > 0 ? 'DANGEREUX' : sus > 0 ? 'SUSPECT' : 'rien de signalé';
  return (
    `Scan VirusTotal — ${verdict}\n` +
    `Malveillant : ${mal}\n` +
    `Suspect : ${sus}\n` +
    `Inoffensif : ${harm}\n` +
    `Non détecté : ${und}\n` +
    `SHA-256 : ${sha256}\n` +
    `https://www.virustotal.com/gui/file/${sha256}`
  );
}