'use strict';

const axios = require('axios');
const { sendText } = require('../../utils/messageUtils');

const ENT = {
  nbsp: '&' + 'nbsp;',
  amp: '&' + 'amp;',
  quot: '&' + 'quot;',
  apos: '&' + 'apos;',
  lt: '&' + 'lt;',
  gt: '&' + 'gt;',
};

function publicUrl(raw) {
  let u;
  try {
    u = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw);
  } catch (_) {
    return null;
  }
  if (!['http:', 'https:'].includes(u.protocol)) return null;
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host === '0.0.0.0' ||
    host === '::1' ||
    /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(host)
  ) return null;
  return u.toString();
}

function decode(s) {
  return String(s || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(new RegExp(ENT.nbsp, 'gi'), ' ')
    .replace(new RegExp(ENT.amp, 'gi'), '&')
    .replace(new RegExp(ENT.quot, 'gi'), '"')
    .replace(new RegExp('&#39;|' + ENT.apos, 'gi'), "'")
    .replace(new RegExp(ENT.lt, 'gi'), '<')
    .replace(new RegExp(ENT.gt, 'gi'), '>')
    .replace(/&#(\d+);/g, (_, n) => {
      const c = Number(n);
      return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function looksLikeProse(text) {
  if (!text || text.length < 60) return false;
  if (/[{}<>]|wt":|function\s*\(|<\/?[a-z]/i.test(text)) return false;
  const letters = (text.match(/[A-Za-zÀ-ÿ]/g) || []).length;
  return letters / text.length > 0.55;
}

function clip(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (t.length <= 700) return t;
  return t.slice(0, 697).replace(/\s+\S*$/, '') + '…';
}

function fromHtml(html) {
  const src = String(html || '').slice(0, 800000);
  const title = decode((src.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').slice(0, 180);
  const meta = decode(
    (src.match(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']+)["']/i) || [])[1] ||
    (src.match(/<meta[^>]+content=["']([^"']+)["'][^>]*name=["']description["']/i) || [])[1] ||
    (src.match(/<meta[^>]+property=["']og:description["'][^>]*content=["']([^"']+)["']/i) || [])[1] ||
    ''
  );
  const clean = src
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ');
  const paras = [...clean.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
    .map(m => decode(m[1]))
    .filter(looksLikeProse)
    .slice(0, 3);
  let body = paras.join(' ');
  if (meta && looksLikeProse(meta)) body = meta + (body ? ' ' + body : '');
  if (!looksLikeProse(body) && meta.length > 40) body = meta;
  return { title, body: clip(body) };
}

async function fromWikipedia(url) {
  const m = url.match(/^https?:\/\/([a-z-]+)\.wikipedia\.org\/wiki\/([^#?]+)/i);
  if (!m) return null;
  const title = decodeURIComponent(m[2]).replace(/_/g, ' ');
  const { data } = await axios.get(
    `https://${m[1]}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`,
    { timeout: 12000, headers: { 'User-Agent': 'PradBot/2.0', Accept: 'application/json' } }
  );
  const extract = data?.extract || '';
  if (extract.length < 40) return null;
  return { title: data.title || title, body: clip(extract) };
}

module.exports = {
  name: 'resumo',
  aliases: ['resume', 'summary'],
  description: 'Résumé d\'un article (lien)',
  category: 'tools',
  heavy: true,
  async execute({ sock, jid, args, prefix }) {
    const url = publicUrl((args[0] || '').trim());
    if (!url) return sendText(sock, jid, `Usage : ${prefix}resumo <lien>`);

    try {
      let summary = null;
      try { summary = await fromWikipedia(url); } catch (_) {}

      if (!summary) {
        try {
          const jina = await axios.get('https://r.jina.ai/' + url, {
            timeout: 12000,
            headers: { Accept: 'text/plain', 'User-Agent': 'PradBot/2.0' },
            responseType: 'text',
            maxContentLength: 800000,
          });
          const text = clip(jina.data);
          if (looksLikeProse(text)) summary = { title: '', body: text };
        } catch (_) {}
      }

      if (!summary) {
        const page = await axios.get(url, {
          timeout: 15000,
          headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'text/html' },
          responseType: 'text',
          maxRedirects: 4,
          maxContentLength: 1500000,
        });
        summary = fromHtml(page.data);
      }

      if (!summary?.body || summary.body.length < 40) {
        return sendText(sock, jid, `Pas assez de texte à résumer.\n${url}`);
      }
      await sendText(sock, jid, `📰 *Résumé*\n${summary.title ? summary.title + '\n\n' : ''}${summary.body}\n\n${url}`);
    } catch (_) {
      await sendText(sock, jid, 'Impossible de lire cet article.');
    }
  },
};