'use strict';

// Chargement paresseux : si le module natif sharp est absent / cassé,
// seules les fonctions d'image échouent (pas le démarrage des sessions).
let _sharp = null;
function sharp(...args) {
  if (!_sharp) _sharp = require('sharp');
  return _sharp(...args);
}
const path    = require('path');
const fs      = require('fs');
const { paths } = require('../config/config');
const logger  = require('./logger');

if (!fs.existsSync(paths.temp)) fs.mkdirSync(paths.temp, { recursive: true });

// Detect and set ffmpeg path at module load
let ffmpegPath = null;
let ffprobePath = null;
try {
  ffmpegPath = require('@ffmpeg-installer/ffmpeg').path;
  logger.info({ ffmpegPath }, 'ffmpeg path detected from @ffmpeg-installer/ffmpeg');
} catch (e) {
  logger.warn('ffmpeg not found via @ffmpeg-installer/ffmpeg, will try system ffmpeg');
}

// Try to detect ffprobe (used by ffmpeg.ffprobe). Optional dependency: @ffmpeg-installer/ffprobe
try {
  ffprobePath = require('@ffprobe-installer/ffprobe').path;
  logger.info({ ffprobePath }, 'ffprobe path detected from @ffprobe-installer/ffprobe');
} catch (e) {
  logger.warn('ffprobe not found via @ffprobe-installer/ffprobe; ffprobe-based checks will fail unless ffprobe is available on PATH');
}

function configureFfmpeg(ffmpeg) {
  if (ffmpegPath) ffmpeg.setFfmpegPath(ffmpegPath);
  if (ffprobePath) {
    try { ffmpeg.setFfprobePath(ffprobePath); } catch (_) {}
  }
}

/**
 * WebP animé si le fichier contient un chunk ANIM (ou ANMF).
 */
function isAnimatedWebp(buffer) {
  if (!buffer || buffer.length < 16) return false;
  // RIFF....WEBP
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WEBP') {
    return false;
  }
  // Cherche "ANIM" ou "ANMF" dans les premiers ~64 Ko
  const slice = buffer.subarray(0, Math.min(buffer.length, 65536));
  const str = slice.toString('binary');
  return str.includes('ANIM') || str.includes('ANMF');
}

/**
 * Convertit une image en sticker WebP statique.
 */
async function imageToSticker(buffer) {
  return sharp(buffer)
    .resize(512, 512, {
      fit:        'contain',
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .webp({ quality: 80 })
    .toBuffer();
}

/**
 * Convertit une vidéo en sticker WebP animé via ffmpeg.
 * Retourne null si ffmpeg n'est pas disponible.
 */
async function videoToSticker(buffer) {
  return new Promise((resolve) => {
    let resolved = false;
    const WATCHDOG_MS = 120000; // 2 minutes watchdog
    let watchdog = null;

    const done = (val) => {
      if (resolved) return;
      resolved = true;
      if (watchdog) clearTimeout(watchdog);
      resolve(val);
    };

    const resetWatchdog = () => {
      if (watchdog) clearTimeout(watchdog);
      watchdog = setTimeout(() => {
        logger.error('videoToSticker: ffmpeg watchdog timeout after 120s');
        done(null);
      }, WATCHDOG_MS);
    };

    try {
      const ffmpeg = require('fluent-ffmpeg');
      configureFfmpeg(ffmpeg);
      
      const id = Date.now() + '_' + Math.random().toString(36).slice(2, 7);
      const tmpIn  = path.join(paths.temp, `vin_${id}.mp4`);
      const tmpOut = path.join(paths.temp, `vout_${id}.webp`);
      
      fs.writeFileSync(tmpIn, buffer);
      resetWatchdog();
      
      // Pipeline fiable pour WebP animé WhatsApp :
      // - fps 15, max 30s, 512x512, loop infini, sans audio
      // - libwebp + yuva420p pour transparence éventuelle
      const run = (outPath, extraVf) => new Promise((res, rej) => {
        const vf = extraVf ||
          'fps=15,scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000,setsar=1';

        ffmpeg(tmpIn)
          .inputOptions(['-t', '30'])
          .outputOptions([
            '-y',
            '-vf', vf,
            '-vcodec', 'libwebp',
            '-lossless', '0',
            '-compression_level', '6',
            '-q:v', '60',
            '-loop', '0',
            '-an',
            '-vsync', '0',
            '-pix_fmt', 'yuva420p',
          ])
          .toFormat('webp')
          .on('start', (cmd) => {
            logger.info({ cmd }, 'videoToSticker: ffmpeg start');
            resetWatchdog();
          })
          .on('progress', () => resetWatchdog())
          .on('end', () => res())
          .on('error', (err) => rej(err))
          .save(outPath);
      });
      
      (async () => {
        try {
          await run(tmpOut);

          if (!fs.existsSync(tmpOut)) throw new Error('output missing');
          let result = fs.readFileSync(tmpOut);

          // Si pas animé → 2e essai avec filtre plus simple
          if (!isAnimatedWebp(result)) {
            logger.warn('videoToSticker: first pass not animated, fallback');
            const tmpOut2 = path.join(paths.temp, `vout2_${id}.webp`);
            try {
              await run(tmpOut2, 'fps=12,scale=512:512:force_original_aspect_ratio=decrease:flags=lanczos');
              if (fs.existsSync(tmpOut2)) {
                const alt = fs.readFileSync(tmpOut2);
                if (isAnimatedWebp(alt) || alt.length > result.length) result = alt;
                try { fs.unlinkSync(tmpOut2); } catch (_) {}
              }
            } catch (e) {
              logger.warn({ err: e.message }, 'videoToSticker: fallback failed');
            }
          }

          logger.info({
            size: result.length,
            animated: isAnimatedWebp(result),
          }, 'videoToSticker: done');

          try { fs.unlinkSync(tmpIn); } catch (_) {}
          try { fs.unlinkSync(tmpOut); } catch (_) {}
          done(result);
        } catch (err) {
          logger.error({ err: err && err.message, stderr: err && err.stderr }, 'videoToSticker: error');
          try { fs.unlinkSync(tmpIn); } catch (_) {}
          try { fs.unlinkSync(tmpOut); } catch (_) {}
          done(null);
        }
      })();
    } catch (err) {
      logger.error({ err: err && err.message }, 'videoToSticker: init failed');
      done(null);
    }
  });
}

/* Sticker WebP animé → MP4 (pour unstick vidéo). */
const MAX_STICKER_FRAMES = 300;

/**
 * Sticker WebP (statique ou animé) → PNG de la première image.
 */
async function stickerToPng(buffer) {
  return sharp(buffer, { page: 0, pages: 1 }).png().toBuffer();
}

async function stickerToVideo(buffer) {
  const id  = Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  const dir = path.join(paths.temp, `sv_${id}`);
  const tmpOut = path.join(paths.temp, `sout_${id}.mp4`);

  try {
    const meta = await sharp(buffer, { animated: true }).metadata();
    const pages = Math.min(meta.pages || 1, MAX_STICKER_FRAMES);
    const delays = Array.isArray(meta.delay) ? meta.delay : [];

    fs.mkdirSync(dir, { recursive: true });

    // 1) Images une par une, fond blanc (le MP4 n'a pas de transparence),
    //    dimensions paires exigées par libx264/yuv420p.
    const list = [];
    for (let i = 0; i < pages; i++) {
      const file = path.join(dir, `f${String(i).padStart(4, '0')}.png`);
      await sharp(buffer, { page: i, pages: 1 })
        .flatten({ background: '#ffffff' })
        .resize(512, 512, { fit: 'contain', background: '#ffffff' })
        .png({ compressionLevel: 1 })
        .toFile(file);
      // Délai WebP en ms ; 0 ou absent → 100 ms (comportement des navigateurs)
      const d = delays[i] > 10 ? delays[i] : 100;
      // Nom seul : le démuxeur concat résout les chemins relatifs par rapport
      // au dossier de list.txt (un chemin "temp/sv_x/f0000.png" devenait
      // "temp/sv_x/temp/sv_x/f0000.png" → échec de la conversion vidéo).
      list.push(`file '${path.basename(file)}'`, `duration ${(d / 1000).toFixed(3)}`);
    }
    // Le démuxeur concat ignore la durée de la dernière entrée : on la répète.
    list.push(list[list.length - 2]);
    const listFile = path.resolve(dir, 'list.txt');
    fs.writeFileSync(listFile, list.join('\n'));

    // 2) Assemblage MP4 (lisible partout, y compris sur iPhone)
    const ffmpeg = require('fluent-ffmpeg');
    configureFfmpeg(ffmpeg);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout ffmpeg (60 s)')), 60000);
      ffmpeg()
        .input(listFile)
        .inputOptions(['-f', 'concat', '-safe', '0'])
        .outputOptions([
          '-y',
          '-c:v', 'libx264',
          '-preset', 'veryfast',
          '-pix_fmt', 'yuv420p',
          '-r', '25',
          '-movflags', '+faststart',
          '-an',
        ])
        .toFormat('mp4')
        .on('end', () => { clearTimeout(timer); resolve(); })
        .on('error', (err, _out, stderr) => {
          clearTimeout(timer);
          err.stderr = stderr;
          reject(err);
        })
        .save(tmpOut);
    });

    const out = fs.readFileSync(tmpOut);
    logger.info({ frames: pages, size: out.length }, 'stickerToVideo: terminé');
    return out;
  } catch (err) {
    logger.error({
      err: err && err.message,
      stderr: err && err.stderr && String(err.stderr).slice(-500),
    }, 'stickerToVideo: échec');
    return null;
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
    try { fs.unlinkSync(tmpOut); } catch (_) {}
  }
}


/**
 * Codecs vidéo / audio d'un fichier (via ffprobe). null si ffprobe échoue.
 */
function probeCodecs(filePath) {
  return new Promise((resolve) => {
    try {
      const ffmpeg = require('fluent-ffmpeg');
      configureFfmpeg(ffmpeg);
      ffmpeg.ffprobe(filePath, (err, data) => {
        if (err || !data) return resolve(null);
        const v = (data.streams || []).find(s => s.codec_type === 'video');
        const a = (data.streams || []).find(s => s.codec_type === 'audio');
        resolve({
          video: v ? v.codec_name : null,
          audio: a ? a.codec_name : null,
          pixFmt: v ? v.pix_fmt : null,
        });
      });
    } catch (_) { resolve(null); }
  });
}

/**
 * Rend une vidéo lisible par WhatsApp : MP4 H.264 (yuv420p) + AAC, moov en tête.
 * - déjà H.264/AAC → simple remux (copie, quasi gratuit en CPU) ;
 * - sinon (AV1, VP9, HEVC, Opus…) → réencodage, plus petit côté ≤ 720 px.
 * Retourne le chemin du fichier prêt (le fichier d'entrée est supprimé),
 * ou le chemin d'origine si ffmpeg échoue.
 */
async function ensureWhatsAppMp4(inPath) {
  const ffmpeg = require('fluent-ffmpeg');
  configureFfmpeg(ffmpeg);
  const outPath = inPath.replace(/\.[^.\\/]+$/, '') + '_wa.mp4';
  const info = await probeCodecs(inPath);
  const compatible = info && info.video === 'h264' &&
    (!info.pixFmt || info.pixFmt === 'yuv420p') &&
    (!info.audio || info.audio === 'aac');

  const outputOptions = compatible
    ? ['-c', 'copy', '-movflags', '+faststart']
    : [
        '-vf', "scale='if(gt(iw,ih),-2,min(720,iw))':'if(gt(iw,ih),min(720,ih),-2)',format=yuv420p",
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-profile:v', 'main',
        '-c:a', 'aac', '-b:a', '128k', '-ac', '2',
        '-movflags', '+faststart',
      ];

  logger.info({ codecs: info, mode: compatible ? 'remux' : 'transcode' }, 'ensureWhatsAppMp4');
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout ffmpeg (150 s)')), 150000);
      ffmpeg(inPath)
        .outputOptions(['-y', '-map', '0:v:0', '-map', '0:a:0?', ...outputOptions])
        .toFormat('mp4')
        .on('end', () => { clearTimeout(timer); resolve(); })
        .on('error', (err, _o, stderr) => {
          clearTimeout(timer);
          err.stderr = stderr;
          reject(err);
        })
        .save(outPath);
    });
    try { fs.unlinkSync(inPath); } catch (_) {}
    return outPath;
  } catch (err) {
    logger.warn({
      err: err && err.message,
      stderr: err && err.stderr && String(err.stderr).slice(-400),
    }, 'ensureWhatsAppMp4: échec, envoi du fichier brut');
    try { fs.unlinkSync(outPath); } catch (_) {}
    return inPath;
  }
}

/**
 * Construit un objet message correct pour un média cité (quoted).
 * Nécessaire pour que downloadMediaMessage / updateMediaMessage
 * aient la bonne clé (stanzaId) et puissent re-uploader si besoin.
 */
function getTargetMediaMsg(msg) {
  const ctx =
    msg.message?.extendedTextMessage?.contextInfo ||
    msg.message?.imageMessage?.contextInfo ||
    msg.message?.videoMessage?.contextInfo ||
    msg.message?.stickerMessage?.contextInfo ||
    msg.message?.documentMessage?.contextInfo ||
    msg.message?.audioMessage?.contextInfo ||
    null;

  const quoted = ctx?.quotedMessage;
  if (!quoted || !ctx.stanzaId) {
    return msg;
  }

  return {
    key: {
      remoteJid: msg.key.remoteJid,
      id: ctx.stanzaId,
      fromMe: false,
      participant: ctx.participant || undefined,
    },
    message: quoted,
  };
}

/**
 * Normalise mediaKey (parfois sérialisé en objet plain au lieu de Buffer/Uint8Array).
 */
function normalizeMediaKey(mediaNode) {
  if (!mediaNode || !mediaNode.mediaKey) return mediaNode;
  const mk = mediaNode.mediaKey;
  if (Buffer.isBuffer(mk) || mk instanceof Uint8Array) return mediaNode;
  if (typeof mk === 'object' && mk !== null) {
    try {
      const values = Object.values(mk);
      if (values.length && values.every((v) => typeof v === 'number')) {
        mediaNode.mediaKey = Uint8Array.from(values);
      }
    } catch (_) {}
  }
  return mediaNode;
}


/**
 * Télécharge le buffer d'un message média.
 * Gère les messages cités, normalise mediaKey, et tente un re-upload si la clé est absente.
 */
async function downloadMedia(sock, msg, { resolved = false } = {}) {
  const { downloadMediaMessage } = require('@whiskeysockets/baileys');
  // resolved : msg est déjà le message média (évite de suivre une citation
  // contenue dans ce média, qui pointerait vers un autre message).
  const target = resolved ? msg : getTargetMediaMsg(msg);

  // Normalise mediaKey sur le nœud média (stickerMessage, imageMessage, …)
  const msgObj = target.message || {};
  const viewOnce =
    msgObj.viewOnceMessage?.message ||
    msgObj.viewOnceMessageV2?.message ||
    msgObj.viewOnceMessageV2Extension?.message;
  const content = viewOnce || msgObj;
  for (const t of ['stickerMessage', 'imageMessage', 'videoMessage', 'audioMessage', 'documentMessage']) {
    if (content[t]) {
      normalizeMediaKey(content[t]);
      break;
    }
  }

  const opts = {
    logger: require('./logger'),
    reuploadRequest: sock.updateMediaMessage,
  };

  try {
    return await downloadMediaMessage(target, 'buffer', {}, opts);
  } catch (err) {
    const msgErr = err && (err.message || String(err));
    // Cas fréquent : mediaKey vide → tenter un updateMediaMessage puis retry
    if (msgErr && /empty media key|Cannot derive from empty media key/i.test(msgErr)) {
      logger.warn('downloadMedia: empty media key, trying updateMediaMessage then retry');
      try {
        if (typeof sock.updateMediaMessage === 'function') {
          await sock.updateMediaMessage(target);
        }
        return await downloadMediaMessage(target, 'buffer', {}, opts);
      } catch (retryErr) {
        logger.error({ err: retryErr && retryErr.message }, 'downloadMedia: retry after updateMediaMessage failed');
        throw retryErr;
      }
    }
    throw err;
  }
}

/**
 * Détecte le type de média d'un message (y compris vue unique).
 */
function getMediaType(msg) {
  const types  = ['imageMessage','videoMessage','audioMessage',
                  'stickerMessage','documentMessage'];
  const msgObj = msg.message || {};

  const viewOnce =
    msgObj.viewOnceMessage?.message ||
    msgObj.viewOnceMessageV2?.message ||
    msgObj.viewOnceMessageV2Extension?.message;

  const target = viewOnce || msgObj;

  for (const t of types) {
    if (target[t]) {
      const raw = target[t];
      return {
        type: t.replace('Message', ''),
        raw,
        isAnimated: !!(raw.isAnimated || raw.gifPlayback),
      };
    }
  }
  return null;
}

module.exports = {
  imageToSticker,
  videoToSticker,
  stickerToVideo,
  stickerToPng,
  isAnimatedWebp,
  ensureWhatsAppMp4,
  getFfmpegPath: () => ffmpegPath,
  downloadMedia,
  getMediaType,
  getTargetMediaMsg,
};
