'use strict';

/**
 * Générateur de logos 100 % local (sharp), sans IA ni service externe.
 * Coût : ~1 à 2 s de CPU pour une image 1024×1024, aucune écriture disque.
 */

const path = require('path');

let _sharp = null;
function sharp(...args) {
  if (!_sharp) _sharp = require('sharp');
  return _sharp(...args);
}

const FONT_DIR = path.join(__dirname, '../../assets/fonts');
const SIZE = 1024;

const FONTS = {
  anton:      { file: 'anton.ttf',            family: 'Anton' },
  bungee:     { file: 'bungee.ttf',           family: 'Bungee' },
  cinzel:     { file: 'cinzel.ttf',           family: 'Cinzel' },
  marker:     { file: 'permanent-marker.ttf', family: 'Permanent Marker' },
  monoton:    { file: 'monoton.ttf',          family: 'Monoton' },
  montserrat: { file: 'montserrat.ttf',       family: 'Montserrat Black' }, // fichier graisse 900
  orbitron:   { file: 'orbitron.ttf',         family: 'Orbitron' },
  pacifico:   { file: 'pacifico.ttf',         family: 'Pacifico' },
  righteous:  { file: 'righteous.ttf',        family: 'Righteous' },
};

// ── Petits utilitaires ──────────────────────────────────────────────────────

const hex = (h) => {
  const n = parseInt(h.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const rawOpt = (w, h, c = 4) => ({ raw: { width: w, height: h, channels: c } });
const escXml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Générateur pseudo-aléatoire déterministe (même texte → même fond). */
function rng(seedText) {
  let h = 2166136261;
  for (const ch of seedText) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => {
    h ^= h << 13; h ^= h >>> 17; h ^= h << 5;
    return ((h >>> 0) % 100000) / 100000;
  };
}

/**
 * Dessine le texte et renvoie son masque (1 canal, 0-255), avec une marge
 * `pad` autour pour laisser de la place aux effets.
 */
async function textMask(text, { font, maxW, maxH, spacing = 0, pad }) {
  const f = FONTS[font];
  const markup = `<span foreground="#ffffff"${spacing ? ` letter_spacing="${Math.round(spacing * 1024)}"` : ''}>${escXml(text)}</span>`;
  const { data, info } = await sharp({
    text: {
      text: markup,
      font: f.family,
      fontfile: path.join(FONT_DIR, f.file),
      rgba: true,
      width: maxW,
      height: maxH,   // largeur + hauteur : sharp choisit la taille qui tient
      align: 'centre',
      // Titre court : une seule ligne (sinon sharp coupe pour grossir la police)
      wrap: text.length <= 16 ? 'none' : 'word',
    },
  })
    .extractChannel(3)
    .extend({ top: pad, bottom: pad, left: pad, right: pad, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { mask: data, w: info.width, h: info.height };
}

/** Image RGBA d'une couleur unie, dont l'opacité suit le masque. */
function tint(mask, w, h, color, alpha = 1) {
  const [r, g, b] = hex(color);
  const out = Buffer.alloc(w * h * 4);
  for (let i = 0, j = 0; i < w * h; i++, j += 4) {
    out[j] = r; out[j + 1] = g; out[j + 2] = b; out[j + 3] = mask[i] * alpha;
  }
  return out;
}

/**
 * Lignes de texte : plages de rangées contenant de l'encre, séparées par
 * au moins quelques rangées vides. Renvoie, pour chaque rangée, la plage
 * [haut, bas] de sa ligne, plus le haut et le bas de tout le bloc.
 */
function textLines(mask, w, h) {
  const inked = new Uint8Array(h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) if (mask[y * w + x] > 20) { inked[y] = 1; break; }
  }
  const runs = [];
  for (let y = 0; y < h; y++) {
    if (!inked[y]) continue;
    const last = runs[runs.length - 1];
    if (last && y - last[1] <= 6) last[1] = y; else runs.push([y, y]);
  }
  if (!runs.length) runs.push([0, h - 1]);
  const lineOf = new Array(h);
  for (let y = 0; y < h; y++) {
    // ligne la plus proche (les rangées vides prennent celle du dessus)
    let best = runs[0];
    for (const r of runs) if (y >= r[0]) best = r;
    lineOf[y] = best;
  }
  return { lineOf, top: runs[0][0], bottom: runs[runs.length - 1][1] };
}

/** Dégradé vertical (liste de couleurs) appliqué à chaque ligne du texte. */
function gradientFill(mask, w, h, stops) {
  const cols = stops.map(hex);
  const out = Buffer.alloc(w * h * 4);
  const { lineOf, top, bottom } = textLines(mask, w, h);
  for (let y = 0; y < h; y++) {
    const [lt, lb] = lineOf[y];
    const t = Math.min(1, Math.max(0, (y - lt) / Math.max(1, lb - lt))) * (cols.length - 1);
    const k = Math.min(cols.length - 2, Math.floor(t));
    const f = t - k;
    const c0 = cols[k], c1 = cols[k + 1];
    const r = c0[0] + (c1[0] - c0[0]) * f;
    const g = c0[1] + (c1[1] - c0[1]) * f;
    const b = c0[2] + (c1[2] - c0[2]) * f;
    for (let x = 0; x < w; x++) {
      const i = y * w + x, j = i * 4;
      out[j] = r; out[j + 1] = g; out[j + 2] = b; out[j + 3] = mask[i];
    }
  }
  return { img: out, top, bottom, lineOf };
}

/** Reflet brillant sur la moitié haute de chaque ligne. */
function shine(mask, w, h, lineOf, strength = 0.55) {
  const out = Buffer.alloc(w * h * 4, 0);
  for (let y = 0; y < h; y++) {
    const [lt, lb] = lineOf[y];
    const mid = lt + (lb - lt) * 0.48;
    if (y < lt || y >= mid) continue;
    const a = strength * (1 - (y - lt) / Math.max(1, mid - lt));
    for (let x = 0; x < w; x++) {
      const i = y * w + x, j = i * 4;
      out[j] = 255; out[j + 1] = 255; out[j + 2] = 255; out[j + 3] = mask[i] * a;
    }
  }
  return out;
}

/** Épaissit le masque (contours). */
async function dilate(mask, w, h, radius) {
  // extractChannel : sans lui, sharp renvoie 3 canaux après le flou
  const b = await sharp(mask, rawOpt(w, h, 1)).blur(radius).extractChannel(0).raw().toBuffer();
  const out = Buffer.alloc(w * h);
  for (let i = 0; i < w * h; i++) out[i] = Math.min(255, b[i] * 3);
  return out;
}

async function blur(rgba, w, h, sigma) {
  return sharp(rgba, rawOpt(w, h)).blur(sigma).raw().toBuffer();
}

/**
 * Bloc de texte stylé (RGBA) : ombre → lueur → relief 3D → contour(s)
 * → remplissage dégradé → reflet.
 */
async function styledText(text, s, maxW, maxH) {
  const pad = 70;
  const { mask, w, h } = await textMask(s.upper ? text.toUpperCase() : text, {
    font: s.font, maxW, maxH, spacing: s.spacing || 0, pad,
  });
  const layers = [];
  const add = (buf, top = 0, left = 0) => layers.push({ input: buf, raw: rawOpt(w, h).raw, top, left });

  if (s.shadow) {
    add(await blur(tint(mask, w, h, '#000000', s.shadow.alpha ?? 0.6), w, h, s.shadow.blur ?? 10),
      s.shadow.y ?? 16, s.shadow.x ?? 0);
  }
  if (s.glow) {
    for (const g of [].concat(s.glow)) {
      const base = g.spread ? await dilate(mask, w, h, g.spread) : mask;
      add(await blur(tint(base, w, h, g.color, g.alpha ?? 1), w, h, g.blur));
    }
  }
  if (s.outerStroke) {
    add(tint(await dilate(mask, w, h, s.outerStroke.width), w, h, s.outerStroke.color));
  }
  if (s.extrude) {
    const { depth, color, dx = 1, dy = 1, edge } = s.extrude;
    const base = s.stroke ? await dilate(mask, w, h, s.stroke.width) : mask;
    const body = tint(base, w, h, color);
    for (let i = depth; i >= 1; i--) add(body, Math.round(i * dy), Math.round(i * dx));
    if (edge) add(tint(base, w, h, edge), Math.round(depth * dy), Math.round(depth * dx));
  }
  if (s.stroke) add(tint(await dilate(mask, w, h, s.stroke.width), w, h, s.stroke.color));

  const { img, top, bottom, lineOf } = gradientFill(mask, w, h, s.fill);
  add(img);
  if (s.shine) add(shine(mask, w, h, lineOf, s.shine));

  const png = await sharp({ create: { width: w, height: h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(layers)
    .png()
    .toBuffer();
  return { png, w, h, pad, textTop: top, textBottom: bottom };
}

// ── Fonds (SVG sans texte) ──────────────────────────────────────────────────

function stars(rand, n, color, maxR = 2.2, area = { y0: 0, y1: SIZE }) {
  let s = '';
  for (let i = 0; i < n; i++) {
    const x = rand() * SIZE, y = area.y0 + rand() * (area.y1 - area.y0);
    s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(0.4 + rand() * maxR).toFixed(2)}" fill="${color}" opacity="${(0.25 + rand() * 0.75).toFixed(2)}"/>`;
  }
  return s;
}

const vignette = (op = 0.75) =>
  `<radialGradient id="vig" cx="50%" cy="50%" r="72%"><stop offset="55%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity="${op}"/></radialGradient>`;

const BACKGROUNDS = {
  neon: (rand) => {
    let grid = '';
    const horizon = 700;
    for (let i = 0; i <= 22; i++) {
      const x = -1100 + i * 150;
      grid += `<line x1="${SIZE / 2}" y1="${horizon}" x2="${x + SIZE / 2}" y2="${SIZE}" stroke="#ff2bd6" stroke-width="2" opacity="0.55"/>`;
    }
    for (let k = 1; k <= 9; k++) {
      const y = horizon + Math.pow(k / 9, 2) * (SIZE - horizon);
      grid += `<line x1="0" y1="${y.toFixed(1)}" x2="${SIZE}" y2="${y.toFixed(1)}" stroke="#ff2bd6" stroke-width="2" opacity="${(0.25 + k * 0.06).toFixed(2)}"/>`;
    }
    return `<defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#07021a"/><stop offset="0.62" stop-color="#2a0a4a"/><stop offset="0.69" stop-color="#4b0f5e"/><stop offset="1" stop-color="#090018"/></linearGradient>
      <radialGradient id="sun" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffcf4a"/><stop offset="0.55" stop-color="#ff3f8e"/><stop offset="1" stop-color="#ff3f8e" stop-opacity="0"/></radialGradient>
      <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#090018" stop-opacity="0.9"/><stop offset="1" stop-color="#090018" stop-opacity="0"/></linearGradient>
      ${vignette(0.7)}
    </defs>
    <rect width="100%" height="100%" fill="url(#sky)"/>
    ${stars(rand, 140, '#ffffff', 1.6, { y0: 0, y1: 640 })}
    <circle cx="512" cy="700" r="300" fill="url(#sun)" opacity="0.55"/>
    ${grid}
    <rect x="0" y="${horizon}" width="${SIZE}" height="90" fill="url(#fade)"/>
    <rect width="100%" height="100%" fill="url(#vig)"/>`;
  },

  gold: (rand) => `<defs>
      <radialGradient id="bg" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#2b2116"/><stop offset="0.6" stop-color="#110d09"/><stop offset="1" stop-color="#050404"/></radialGradient>
      <pattern id="dia" width="46" height="46" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="46" height="46" fill="none" stroke="#c9a14a" stroke-opacity="0.06" stroke-width="2"/></pattern>
      <linearGradient id="frame" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f7e08a"/><stop offset="0.5" stop-color="#a8781e"/><stop offset="1" stop-color="#f7e08a"/></linearGradient>
      ${vignette(0.8)}
    </defs>
    <rect width="100%" height="100%" fill="url(#bg)"/>
    <rect width="100%" height="100%" fill="url(#dia)"/>
    ${stars(rand, 60, '#f7d774', 1.4)}
    <rect x="46" y="46" width="932" height="932" fill="none" stroke="url(#frame)" stroke-width="5"/>
    <rect x="62" y="62" width="900" height="900" fill="none" stroke="url(#frame)" stroke-width="1.5" opacity="0.8"/>
    <rect width="100%" height="100%" fill="url(#vig)"/>`,

  chrome: (rand) => {
    let rays = '';
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + rand() * 0.1;
      const x = 512 + Math.cos(a) * 1100, y = 470 + Math.sin(a) * 1100;
      const a2 = a + 0.07;
      const x2 = 512 + Math.cos(a2) * 1100, y2 = 470 + Math.sin(a2) * 1100;
      rays += `<polygon points="512,470 ${x.toFixed(0)},${y.toFixed(0)} ${x2.toFixed(0)},${y2.toFixed(0)}" fill="#5fb4ff" opacity="0.06"/>`;
    }
    return `<defs>
      <radialGradient id="bg" cx="50%" cy="46%" r="70%"><stop offset="0" stop-color="#1d3d6e"/><stop offset="0.55" stop-color="#0b1a33"/><stop offset="1" stop-color="#03070f"/></radialGradient>
      <pattern id="hex" width="56" height="97" patternUnits="userSpaceOnUse"><path d="M28 0 L56 16 L56 48 L28 64 L0 48 L0 16 Z M28 64 L28 97" fill="none" stroke="#7fc3ff" stroke-opacity="0.07" stroke-width="2"/></pattern>
      ${vignette(0.8)}
    </defs>
    <rect width="100%" height="100%" fill="url(#bg)"/>
    ${rays}
    <rect width="100%" height="100%" fill="url(#hex)"/>
    ${stars(rand, 50, '#bfe3ff', 1.5)}
    <rect width="100%" height="100%" fill="url(#vig)"/>`;
  },

  fire: (rand) => {
    let embers = '';
    for (let i = 0; i < 90; i++) {
      const x = rand() * SIZE, y = 300 + rand() * 724, r = 1 + rand() * 3.5;
      embers += `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${r.toFixed(1)}" fill="${rand() > 0.5 ? '#ffb02e' : '#ff5a1f'}" opacity="${(0.3 + rand() * 0.7).toFixed(2)}"/>`;
    }
    return `<defs>
      <radialGradient id="bg" cx="50%" cy="100%" r="95%"><stop offset="0" stop-color="#8a1c05"/><stop offset="0.45" stop-color="#3a0904"/><stop offset="1" stop-color="#0a0202"/></radialGradient>
      <radialGradient id="heat" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ff6a00" stop-opacity="0.35"/><stop offset="1" stop-color="#ff6a00" stop-opacity="0"/></radialGradient>
      ${vignette(0.7)}
    </defs>
    <rect width="100%" height="100%" fill="url(#bg)"/>
    <ellipse cx="512" cy="520" rx="520" ry="300" fill="url(#heat)"/>
    ${embers}
    <rect width="100%" height="100%" fill="url(#vig)"/>`;
  },

  graffiti: (rand) => {
    const colors = ['#ff2e88', '#00d1ff', '#ffe600', '#7cff4f', '#a64dff'];
    let splats = '';
    for (let i = 0; i < 9; i++) {
      const c = colors[i % colors.length];
      const x = rand() * SIZE, y = rand() * SIZE, r = 60 + rand() * 160;
      splats += `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${r.toFixed(0)}" fill="${c}" opacity="0.35" filter="url(#soft)"/>`;
      for (let k = 0; k < 10; k++) {
        const a = rand() * Math.PI * 2, d = r * (0.9 + rand() * 0.9);
        splats += `<circle cx="${(x + Math.cos(a) * d).toFixed(0)}" cy="${(y + Math.sin(a) * d).toFixed(0)}" r="${(2 + rand() * 9).toFixed(1)}" fill="${c}" opacity="0.6"/>`;
      }
    }
    let bricks = '';
    for (let row = 0; row < 18; row++) {
      const y = row * 58, off = row % 2 ? 0 : 60;
      bricks += `<line x1="0" y1="${y}" x2="${SIZE}" y2="${y}" stroke="#000" stroke-opacity="0.25" stroke-width="3"/>`;
      for (let x = off; x < SIZE; x += 120) bricks += `<line x1="${x}" y1="${y}" x2="${x}" y2="${y + 58}" stroke="#000" stroke-opacity="0.25" stroke-width="3"/>`;
    }
    return `<defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3a3d44"/><stop offset="1" stop-color="#1b1c20"/></linearGradient>
      <filter id="soft"><feGaussianBlur stdDeviation="22"/></filter>
      ${vignette(0.65)}
    </defs>
    <rect width="100%" height="100%" fill="url(#bg)"/>
    ${bricks}
    ${splats}
    <rect width="100%" height="100%" fill="url(#vig)"/>`;
  },

  pop: (rand) => {
    let rays = '';
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2, a2 = a + Math.PI / 24;
      rays += `<polygon points="512,512 ${(512 + Math.cos(a) * 1000).toFixed(0)},${(512 + Math.sin(a) * 1000).toFixed(0)} ${(512 + Math.cos(a2) * 1000).toFixed(0)},${(512 + Math.sin(a2) * 1000).toFixed(0)}" fill="#ffffff" opacity="0.16"/>`;
    }
    let dots = '';
    for (let y = 20; y < SIZE; y += 34) for (let x = (y / 34) % 2 ? 37 : 20; x < SIZE; x += 34) {
      const d = Math.hypot(x - 512, y - 512) / 724;
      if (d > 0.55) dots += `<circle cx="${x}" cy="${y}" r="${(d * 7).toFixed(1)}" fill="#c2185b" opacity="0.35"/>`;
    }
    return `<defs>
      <radialGradient id="bg" cx="50%" cy="50%" r="70%"><stop offset="0" stop-color="#ffe14d"/><stop offset="0.6" stop-color="#ff9a1f"/><stop offset="1" stop-color="#ff4f6d"/></radialGradient>
    </defs>
    <rect width="100%" height="100%" fill="url(#bg)"/>
    ${rays}
    ${dots}`;
  },

  minimal: () => `<defs>
      <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#eef1f5"/></linearGradient>
    </defs>
    <rect width="100%" height="100%" fill="url(#bg)"/>`,

  elegant: (rand) => {
    let sparkles = '';
    for (let i = 0; i < 26; i++) {
      const x = rand() * SIZE, y = rand() * SIZE, r = 4 + rand() * 10;
      sparkles += `<path d="M${x} ${y - r} Q${x} ${y} ${x + r} ${y} Q${x} ${y} ${x} ${y + r} Q${x} ${y} ${x - r} ${y} Q${x} ${y} ${x} ${y - r}Z" fill="#ffffff" opacity="${(0.4 + rand() * 0.6).toFixed(2)}"/>`;
    }
    return `<defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff9a9e"/><stop offset="0.5" stop-color="#fad0c4"/><stop offset="1" stop-color="#a18cd1"/></linearGradient>
      <radialGradient id="blob" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffffff" stop-opacity="0.55"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>
    </defs>
    <rect width="100%" height="100%" fill="url(#bg)"/>
    <circle cx="200" cy="230" r="320" fill="url(#blob)"/>
    <circle cx="860" cy="820" r="360" fill="url(#blob)"/>
    ${sparkles}`;
  },
};

// ── Styles ──────────────────────────────────────────────────────────────────

const STYLES = {
  neon: {
    label: 'Néon rétro (synthwave)',
    bg: 'neon',
    title: {
      font: 'monoton', upper: true,
      fill: ['#ffffff', '#ffd6f6', '#ff7ae6'],
      glow: [{ color: '#ff2bd6', blur: 26, alpha: 1, spread: 6 }, { color: '#ff7ae6', blur: 8, alpha: 0.9 }],
    },
    sub: { font: 'orbitron', upper: true, spacing: 8, fill: ['#b8f7ff', '#29e3ff'], glow: { color: '#00c8ff', blur: 10, alpha: 0.9 } },
    deco: 'neonLine',
  },
  or: {
    label: 'Or luxe',
    bg: 'gold',
    title: {
      font: 'cinzel', upper: true,
      fill: ['#fff6c2', '#f3cf55', '#b07c12', '#f7dc7a', '#8a5c06'],
      extrude: { depth: 9, color: '#4a3005', dx: 0.6, dy: 1, edge: '#2a1b02' },
      shine: 0.45,
      shadow: { y: 22, blur: 14, alpha: 0.8 },
      glow: { color: '#ffcf4a', blur: 30, alpha: 0.25 },
    },
    sub: { font: 'cinzel', upper: true, spacing: 10, fill: ['#f7e08a', '#c9962c'] },
    deco: 'goldOrnament',
  },
  chrome: {
    label: 'Chrome 3D futuriste',
    bg: 'chrome',
    title: {
      font: 'orbitron', upper: true,
      fill: ['#ffffff', '#d7e3ef', '#7d8ea3', '#1f2a37', '#a9c2dc', '#f2f7ff'],
      stroke: { width: 4, color: '#0b1220' },
      extrude: { depth: 18, color: '#16365e', dx: 0.55, dy: 1, edge: '#0a1a30' },
      shine: 0.35,
      glow: { color: '#3fa2ff', blur: 34, alpha: 0.55, spread: 8 },
      shadow: { y: 30, blur: 18, alpha: 0.7 },
    },
    sub: { font: 'orbitron', upper: true, spacing: 9, fill: ['#e3f1ff', '#7fc3ff'], glow: { color: '#3fa2ff', blur: 8, alpha: 0.6 } },
  },
  feu: {
    label: 'Feu',
    bg: 'fire',
    title: {
      font: 'anton', upper: true,
      fill: ['#fff7b0', '#ffd23f', '#ff8c1a', '#e8340c', '#9e1204'],
      stroke: { width: 3, color: '#2a0500' },
      extrude: { depth: 10, color: '#3d0a02', dx: 0, dy: 1 },
      glow: [{ color: '#ff5a00', blur: 40, alpha: 0.9, spread: 10 }, { color: '#ffb02e', blur: 12, alpha: 0.6 }],
      shine: 0.3,
    },
    sub: { font: 'anton', upper: true, spacing: 8, fill: ['#ffe8a3', '#ffb02e'], glow: { color: '#ff5a00', blur: 10, alpha: 0.7 } },
  },
  graffiti: {
    label: 'Graffiti street',
    bg: 'graffiti',
    title: {
      font: 'marker',
      fill: ['#fff35c', '#ff9f1c', '#ff2e88', '#a64dff'],
      stroke: { width: 6, color: '#111111' },
      outerStroke: { width: 13, color: '#ffffff' },
      extrude: { depth: 10, color: '#111111', dx: 1, dy: 1 },
      shadow: { y: 26, x: 12, blur: 12, alpha: 0.7 },
      shine: 0.35,
    },
    sub: { font: 'marker', spacing: 2, fill: ['#ffffff', '#e6e6e6'], stroke: { width: 3, color: '#111111' } },
  },
  pop: {
    label: 'Pop cartoon',
    bg: 'pop',
    title: {
      font: 'bungee', upper: true,
      fill: ['#ffffff', '#fff3c4'],
      stroke: { width: 6, color: '#2b0a3d' },
      extrude: { depth: 20, color: '#6a1b9a', dx: 0.7, dy: 1, edge: '#2b0a3d' },
      shadow: { y: 34, x: 18, blur: 6, alpha: 0.35 },
      shine: 0.0,
    },
    sub: { font: 'bungee', upper: true, spacing: 4, fill: ['#2b0a3d', '#2b0a3d'] },
  },
  minimal: {
    label: 'Minimaliste pro',
    bg: 'minimal',
    title: { font: 'montserrat', upper: true, spacing: 2, fill: ['#111827', '#1f2937'] },
    sub: { font: 'montserrat', upper: true, spacing: 12, fill: ['#6b7280', '#6b7280'] },
    deco: 'minimalMark',
  },
  elegant: {
    label: 'Élégant manuscrit',
    bg: 'elegant',
    title: {
      font: 'pacifico',
      fill: ['#ffffff', '#fff5f7'],
      shadow: { y: 12, blur: 12, alpha: 0.28 },
      glow: { color: '#ffffff', blur: 18, alpha: 0.6 },
    },
    sub: { font: 'righteous', upper: true, spacing: 10, fill: ['#ffffff', '#ffffff'], shadow: { y: 4, blur: 4, alpha: 0.25 } },
  },
};

// Décors placés selon la position réelle du texte
const DECOS = {
  neonLine: ({ subY }) => subY
    ? `<rect x="312" y="${subY - 26}" width="400" height="4" rx="2" fill="#29e3ff" filter="url(#g)"/><defs><filter id="g"><feGaussianBlur stdDeviation="3"/></filter></defs><rect x="312" y="${subY - 26}" width="400" height="3" rx="1.5" fill="#d9fbff"/>`
    : '',
  goldOrnament: ({ subY, titleBottom }) => {
    const y = subY ? subY - 30 : titleBottom + 40;
    return `<defs><linearGradient id="og" x1="0" x2="1"><stop offset="0" stop-color="#c9962c" stop-opacity="0"/><stop offset="0.5" stop-color="#f7e08a"/><stop offset="1" stop-color="#c9962c" stop-opacity="0"/></linearGradient></defs>
      <rect x="252" y="${y - 1}" width="520" height="2.5" fill="url(#og)"/>
      <rect x="500" y="${y - 12}" width="24" height="24" transform="rotate(45 512 ${y})" fill="#f3cf55" stroke="#5a3d06" stroke-width="2"/>`;
  },
  minimalMark: ({ titleTop, subY, titleBottom, accent }) => {
    const y = subY ? subY - 34 : titleBottom + 40;
    return `<rect x="472" y="${titleTop - 150}" width="80" height="80" rx="20" fill="${accent}"/>
      <rect x="494" y="${titleTop - 128}" width="36" height="36" rx="8" fill="#ffffff"/>
      <rect x="462" y="${y}" width="100" height="5" rx="2.5" fill="${accent}"/>`;
  },
};

const STYLE_ALIASES = {
  neon: 'neon', néon: 'neon', synthwave: 'neon',
  or: 'or', gold: 'or', luxe: 'or',
  chrome: 'chrome', metal: 'chrome', '3d': 'chrome',
  feu: 'feu', fire: 'feu', flamme: 'feu',
  graffiti: 'graffiti', street: 'graffiti', tag: 'graffiti',
  pop: 'pop', cartoon: 'pop', bd: 'pop',
  minimal: 'minimal', minimaliste: 'minimal', pro: 'minimal',
  elegant: 'elegant', élégant: 'elegant', script: 'elegant',
};

function resolveStyle(name) {
  return STYLE_ALIASES[String(name || '').toLowerCase()] || null;
}

/**
 * Génère un logo PNG 1024×1024.
 * @param {string} title  texte principal (≤ 40 caractères conseillé)
 * @param {object} [opts] { style, subtitle }
 * @returns {Promise<{ png: Buffer, style: string }>}
 */
async function makeLogo(title, opts = {}) {
  const styleName = resolveStyle(opts.style) || 'chrome';
  const st = STYLES[styleName];
  const subtitle = (opts.subtitle || '').trim();
  const rand = rng(styleName + '|' + title);

  const t = await styledText(title, st.title, 860, subtitle ? 300 : 360);
  const s = subtitle ? await styledText(subtitle, st.sub, 720, 64) : null;

  // Hauteurs visibles (sans les marges d'effets) pour centrer le tout
  const titleH = t.textBottom - t.textTop;
  const subH = s ? s.textBottom - s.textTop : 0;
  const gap = s ? 70 : 0;
  const total = titleH + gap + subH;
  const startY = Math.round((SIZE - total) / 2 + (styleName === 'neon' ? -90 : 0) + (styleName === 'minimal' ? 40 : 0));

  const titleTop = startY;
  const titleBottom = startY + titleH;
  const subY = s ? titleBottom + gap : null;

  const accent = ['#2563eb', '#7c3aed', '#db2777', '#059669', '#ea580c'][Math.floor(rand() * 5)];
  const deco = st.deco ? DECOS[st.deco]({ titleTop, titleBottom, subY, accent }) : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}">${BACKGROUNDS[st.bg](rand)}${deco}</svg>`;

  const layers = [{
    input: t.png,
    left: Math.round((SIZE - t.w) / 2),
    top: titleTop - t.textTop,
  }];
  if (s) layers.push({ input: s.png, left: Math.round((SIZE - s.w) / 2), top: subY - s.textTop });

  // Les blocs peuvent dépasser du cadre (marges d'effets) : on rogne proprement
  const clipped = [];
  for (const l of layers) {
    const meta = await sharp(l.input).metadata();
    const cropLeft = Math.max(0, -l.left), cropTop = Math.max(0, -l.top);
    const width = Math.min(meta.width - cropLeft, SIZE - Math.max(0, l.left));
    const height = Math.min(meta.height - cropTop, SIZE - Math.max(0, l.top));
    if (width <= 0 || height <= 0) continue;
    clipped.push({
      input: await sharp(l.input).extract({ left: cropLeft, top: cropTop, width, height }).toBuffer(),
      left: Math.max(0, l.left),
      top: Math.max(0, l.top),
    });
  }

  const png = await sharp(Buffer.from(svg)).composite(clipped).png({ compressionLevel: 8 }).toBuffer();
  return { png, style: styleName };
}

module.exports = { makeLogo, resolveStyle, STYLES };
