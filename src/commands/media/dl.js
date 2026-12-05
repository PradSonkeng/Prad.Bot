 'use strict';
 const { sendText } = require('../../utils/messageUtils');
 const axios        = require('axios');
 const fs           = require('fs');
 const path         = require('path');
 const { paths }    = require('../../config/config');
 const logger       = require('../../utils/logger');
 const fsPromises   = require('fs').promises;
 const glob         = require('glob');
 const { spawn }    = require('child_process');
 const { ensureWhatsAppMp4, getFfmpegPath } = require('../../utils/mediaUtils');

 const MAX_SIZE = 60 * 1024 * 1024; // 60 MB


 // Envoie une vidéo WhatsApp avec le bon mimetype (évite "impossible de lire").
async function sendVideoFile(sock, jid, filePath, caption) {
  const stat = await fsPromises.stat(filePath);
  if (stat.size > MAX_SIZE) {
    try { await fsPromises.unlink(filePath); } catch (_) {}
    await sendText(sock, jid, '❌ Vidéo trop lourde (max 60 MB).');
    return false;
  }
  const buf = await fsPromises.readFile(filePath);
  await sock.sendMessage(jid, {
    video: buf,
    mimetype: 'video/mp4',
    caption: caption || '✅ Vidéo téléchargée',
  });
  try { await fsPromises.unlink(filePath); } catch (_) {}
  return true;
}
 // Sélection de format : on PRÉFÈRE H.264 + AAC (lisibles par WhatsApp) et ≤ 720p.
 // L'ancien filtre "bv*[ext=mp4]" prenait souvent de l'AV1/VP9 dans un conteneur
 // mp4 (YouTube, Instagram) → vidéo reçue mais illisible dans WhatsApp.
 // Le fichier passe ensuite par ensureWhatsAppMp4 (remux ou réencodage).
 const YTDLP_FORMAT = 'bv*+ba/b';
 const YTDLP_SORT   = 'vcodec:h264,res:720,acodec:aac,ext:mp4:m4a';
 const USER_AGENT   = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

 function findOutput(baseName) {
   const files = glob.sync(path.join(paths.temp, `${baseName}.*`).split(path.sep).join('/'))
     .filter(f => !/\.(part|ytdl|temp)$/i.test(f) && !/\.f\d+\./.test(f));
   return files.length ? files[0] : null;
 }

 // Télécharge avec yt-dlp : binaire système d'abord (installé par scripts/install.sh,
 // toujours à jour), puis le wrapper npm (son zipapp exige Python ≥ 3.11, absent sur Koyeb).
 async function downloadWithYtDlp(url, baseName) {
   const outPattern = path.join(paths.temp, `${baseName}.%(ext)s`);
   if (!fs.existsSync(paths.temp)) fs.mkdirSync(paths.temp, { recursive: true });
   const isTikTok = /tiktok\.com/i.test(url);
   const ffmpegPath = getFfmpegPath();

   // 1) Binaire système
   try {
     const args = [
      '-f', YTDLP_FORMAT,
      '-S', YTDLP_SORT,
      '--merge-output-format', 'mp4',
      '--no-playlist',
      '--no-warnings',
      '--max-filesize', '100M',
      '-o', outPattern,
      '--user-agent', USER_AGENT,
     ];
     if (ffmpegPath) args.push('--ffmpeg-location', ffmpegPath);
     // Referer TikTok uniquement pour TikTok (il gêne les autres sites)
     if (isTikTok) args.push('--add-header', 'Referer:https://www.tiktok.com/');
     args.push(url);
     await new Promise((resolve, reject) => {
       const p = spawn('yt-dlp', args, { stdio: ['ignore', 'pipe', 'pipe'] });
       let errOut = '';
       p.stderr.on('data', (d) => { errOut += d.toString(); });
       p.on('error', reject);
       p.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error('yt-dlp exit ' + code + (errOut ? ': ' + errOut.slice(0, 300) : '')));
      });
     });

     const file = findOutput(baseName);
     if (file) return { path: file };
   } catch (e) {
     logger.warn({ err: e && (e.message || String(e)).slice(0, 500) }, 'yt-dlp binary failed');
   }

   // 2) Wrapper npm (utile en local, échoue sur Koyeb avec Python 3.10)
   try {
     let ytdlp = null;
     try { ytdlp = require('yt-dlp-exec'); } catch (_) {}
     if (!ytdlp) {
       try { ytdlp = require('youtube-dl-exec'); } catch (_) {}
     }
     if (ytdlp) {
       const opts = {
         output: outPattern,
         quiet: true,
         noWarnings: true,
         noPlaylist: true,
         format: YTDLP_FORMAT,
         formatSort: YTDLP_SORT,
         mergeOutputFormat: 'mp4',
         userAgent: USER_AGENT,
       };
       if (ffmpegPath) opts.ffmpegLocation = ffmpegPath;
       if (isTikTok) opts.addHeader = ['Referer:https://www.tiktok.com/'];
       await ytdlp(url, opts);
       const file = findOutput(baseName);
       if (file) return { path: file };
     }
   } catch (e) {
     logger.warn({ err: e && (e.message || String(e)).slice(0, 300) }, 'yt-dlp wrapper failed');
   }

   return null;
 }
 /**
 * Cobalt API moderne (POST / avec Accept: application/json).
 * Instances communautaires (peuvent changer).
 */
const COBALT_INSTANCES = [
  'https://api.cobalt.rpkiinval.id',
  'https://cobalt-omega.wolfy.love',
  'https://lime.clxxped.lol',
  'https://nuko-c.meowing.de',
];

async function downloadWithCobalt(url) {
  const body = {
    url,
    videoQuality: '720',
    filenameStyle: 'basic',
    downloadMode: 'auto',
  };
  const headers = {
    'Accept': 'application/json',
    'Content-Type': 'application/json',
  };

  for (const base of COBALT_INSTANCES) {
    try {
      const res = await axios.post(base + '/', body, {
        headers,
        timeout: 45000,
        validateStatus: (s) => s < 500,
      });
      const data = res.data;
      if (!data || typeof data !== 'object') continue;

      // Nouveau format cobalt (status: tunnel | redirect | picker | error)
      if (data.status === 'error') {
        logger.warn({ base, error: data.error || data.text }, 'cobalt instance error');
        continue;
      }

      let mediaUrl = null;
      if (data.status === 'tunnel' || data.status === 'redirect') {
        mediaUrl = data.url;
      } else if (data.status === 'picker' && data.picker?.[0]?.url) {
        mediaUrl = data.picker[0].url;
      } else if (data.url) {
        mediaUrl = data.url;
      }

      if (!mediaUrl) continue;

      const video = await axios.get(mediaUrl, {
        responseType: 'arraybuffer',
        timeout: 90000,
        maxContentLength: MAX_SIZE,
        headers: mediaUrl.includes(base) ? headers : {},
      });
      if (video.data && video.data.byteLength > 0) {
        return Buffer.from(video.data);
      }
    } catch (e) {
      logger.warn({ base, err: e && e.message }, 'cobalt instance failed');
    }
  }
  return null;
}

 // Detect available backend at module load
 let DL_BACKEND = 'none';
 try { require.resolve('yt-dlp-exec'); DL_BACKEND = 'yt-dlp-exec'; } catch (_) {
   try { require.resolve('youtube-dl-exec'); DL_BACKEND = 'youtube-dl-exec'; } catch (_) {}
 }
 try { logger.info({ DL_BACKEND }, 'dl backend selected at module load'); } catch (_) {}

 module.exports = {
   name: 'dl',
   aliases: ['download', 'video'],
   description: 'Télécharge une vidéo depuis un lien (YouTube, TikTok, etc.)',
   category: 'media',

   async execute({ sock, jid, args }) {
     // Premier lien http(s) trouvé dans les arguments (le texte peut contenir autre chose)
     const url = (args || []).find(a => /^https?:\/\/\S+$/i.test(a)) || '';
     if (!url) {
       return sendText(sock, jid,
         '⚠️ Envoyez un lien valide.\nEx: `||dl https://youtu.be/xxx`\nSupporte: YouTube, Instagram, TikTok, Facebook, Twitter...'
       );
     }

     await sendText(sock, jid, '⏳ Téléchargement en cours...');

     const baseName = `dl_${Date.now()}`;
     const isYt = /youtu\.?be|youtube\.com/i.test(url);
     const isTikTok = /tiktok\.com|vm\.tiktok/i.test(url);

     // ── 1) yt-dlp en premier ──
    try {
      const res = await downloadWithYtDlp(url, baseName);
      if (res && res.path) {
        const ready = await ensureWhatsAppMp4(res.path);
        const ok = await sendVideoFile(sock, jid, ready, '✅ Vidéo téléchargée');
        if (ok) return;
      }
    } catch (e) {
      logger.warn({ err: e && e.message }, 'yt-dlp primary failed');
    }

    // ── 2) Cobalt (instances communautaires) ──
     try {
         const buf = await downloadWithCobalt(url);
         if (buf) {
           // Même normalisation que yt-dlp (codec / moov en tête)
           const tmp = path.join(paths.temp, `${baseName}_cobalt.mp4`);
           await fsPromises.writeFile(tmp, buf);
           const ready = await ensureWhatsAppMp4(tmp);
           await sendVideoFile(sock, jid, ready, '✅ Vidéo téléchargée');
           return;
         }
       } catch (e) {
         logger.warn({ err: e && e.message }, 'cobalt fallback failed');
       }

       // ── Messages d'erreur ciblés ──
    if (isYt) {
      return sendText(sock, jid,
        '❌ YouTube bloqué (anti-bot).\n' +
        '➡️ Sur le serveur, installez une version récente de *yt-dlp* et éventuellement des cookies YouTube.\n' +
        'Commande admin: `yt-dlp -U`'
      );
    }
    if (isTikTok) {
      return sendText(sock, jid,
        '❌ TikTok indisponible pour le moment.\n' +
        '➡️ Réessayez plus tard, ou mettez à jour yt-dlp (`yt-dlp -U`).'
      );
    }

    return sendText(sock, jid,
      '❌ Impossible de télécharger cette vidéo.\n' +
      'Vérifiez le lien ou réessayez plus tard.'
    );
  },
};