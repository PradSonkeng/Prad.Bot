'use strict';

/**
 * Pages HTML (générées côté serveur, sans dépendance ni ressource externe :
 * la CSP n'autorise que 'self', donc pas de polices ni de CDN).
 *
 *  - connectPage('main') : accueil + présentation + état du numéro du bot
 *  - connectPage('user') : même page, avec la connexion d'un WhatsApp perso
 *  - commandsPage()      : mode d'emploi détaillé de chaque commande
 *  - adminPage()         : panneau d'administration
 *
 * Les scripts et styles sont écrits en String.raw : pas de ${...} dedans.
 * Les valeurs du serveur passent par window.__CFG (voir cfgScript).
 */

const { bot, rateLimit } = require('../config/config');
const registry = require('../commands/index');
const { isHeavy } = require('../handlers/commandRunner');
const DOCS = require('./commandDocs');

const P = bot.prefix;
const VIEW_ONCE_EMOJI = process.env.VIEW_ONCE_EMOJI || '❇️';
const MAX_USER_SESSIONS = parseInt(process.env.MAX_USER_SESSIONS, 10) || 20;
const GITHUB_URL = 'https://github.com/PradSonkeng';

const CATS = {
  general: { label: 'Général', blurb: 'Les commandes de tous les jours.' },
  media:   { label: 'Médias', blurb: 'Stickers, vues uniques et téléchargements. Plus lourdes : une à la fois sur le serveur.' },
  admin:   { label: 'Groupes', blurb: 'Pour les admins d\'un groupe. Le bot doit souvent être admin lui aussi.' },
};
const CAT_ORDER = ['general', 'media', 'admin'];

// ── Utilitaires ─────────────────────────────────────────────────────────────

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** JSON sûr à placer dans une balise <script>. */
function json(v) {
  const unsafe = ['<', String.fromCharCode(0x2028), String.fromCharCode(0x2029)];
  return JSON.stringify(v).split('').map(c => (unsafe.includes(c) ? '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0') : c)).join('');
}

function cfgScript(cfg) {
  return '<script>window.__CFG=' + json(cfg) + ';</script>';
}

function fill(s) {
  return String(s).split('{p}').join(P).split('{emoji}').join(VIEW_ONCE_EMOJI);
}

// Icônes (tracés type « feather », dessinés en currentColor)
const ICONS = {
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>',
  phone: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  x: '<path d="M18 6L6 18"/><path d="M6 6l12 12"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
  terminal: '<path d="M4 17l6-6-6-6"/><path d="M12 19h8"/>',
  server: '<rect x="2" y="2" width="20" height="8" rx="2"/><rect x="2" y="14" width="20" height="8" rx="2"/><path d="M6 6h.01"/><path d="M6 18h.01"/>',
  refresh: '<path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  arrow: '<path d="M5 12h14"/><path d="M12 5l7 7-7 7"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  power: '<path d="M18.36 6.64a9 9 0 1 1-12.73 0"/><path d="M12 2v10"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/>',
  activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  menu: '<path d="M3 12h18M3 6h18M3 18h18"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  layers: '<path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/>',
};

function icon(name, size) {
  const s = size || 18;
  return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" stroke-width="2" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
}

/** Commandes du registre + leur mode d'emploi (commandDocs.js). */
function commandList() {
  return registry.list()
    .filter(c => !c.hidden)
    .map(c => {
      const d = DOCS[c.name] || {};
      return {
        name: c.name,
        aliases: (c.aliases || []).slice(),
        category: CATS[c.category] ? c.category : 'general',
        description: c.description || '',
        usage: (d.usage || [P + c.name]).map(fill),
        how: d.how ? fill(d.how) : '',
        where: d.where || (c.groupOnly ? 'groupe' : 'partout'),
        who: d.who || (c.ownerOnly ? 'propriétaire' : 'tous'),
        botAdmin: !!d.botAdmin,
        heavy: isHeavy(c),
        chat: (d.chat || []).map(([w, t]) => [w, fill(t)]),
        notes: (d.notes || []).map(fill),
      };
    })
    .sort((a, b) => (CAT_ORDER.indexOf(a.category) - CAT_ORDER.indexOf(b.category)) || a.name.localeCompare(b.name));
}

function chatHtml(chat, label) {
  if (!chat || !chat.length) return '';
  const lines = chat.map(([who, text]) => {
    if (who === 'note') return '<div class="ln note">// ' + esc(text) + '</div>';
    return '<div class="ln"><span class="who ' + (who === 'toi' ? 'me' : 'bot') + '">' + (who === 'toi' ? 'toi' : 'bot') +
      '</span><span class="txt">' + esc(text) + '</span></div>';
  }).join('');
  return '<div class="term"><div class="term-bar"><i></i><i></i><i></i><span>' + esc(label || 'whatsapp') + '</span></div>' +
    '<div class="term-body">' + lines + '</div></div>';
}

// ── Thème commun ────────────────────────────────────────────────────────────

const BASE_CSS = String.raw`
:root{
  --bg:#0a0c0f;--bg2:#0d1014;--panel:#11151a;--panel2:#161b21;--line:#1d232b;--line2:#29313b;
  --text:#e7eaee;--soft:#b6bec8;--muted:#8b95a1;--dim:#5e6874;
  --acc:#25d366;--acc-d:#1aa350;--acc-s:rgba(37,211,102,.1);--acc-l:rgba(37,211,102,.3);
  --warn:#f2b54a;--warn-s:rgba(242,181,74,.1);--err:#f0646f;--err-s:rgba(240,100,111,.1);--info:#6cb2f5;--info-s:rgba(108,178,245,.1);
  --mono:ui-monospace,"JetBrains Mono","Cascadia Code","SF Mono",Menlo,Consolas,monospace;
  --sans:"Inter",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
}
*{margin:0;padding:0;box-sizing:border-box}
[hidden]{display:none!important}
html{scroll-behavior:smooth;-webkit-text-size-adjust:100%}
body{background:var(--bg);color:var(--text);font:15px/1.6 var(--sans);-webkit-font-smoothing:antialiased;min-height:100vh}
a{color:inherit;text-decoration:none}
::selection{background:var(--acc-l)}
code,kbd,.mono{font-family:var(--mono)}
code{font-size:.88em;background:var(--panel2);border:1px solid var(--line);border-radius:6px;padding:1px 6px;color:var(--acc)}
.wrap{max-width:1140px;margin:0 auto;padding:0 24px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:40px;padding:0 16px;border-radius:10px;border:1px solid transparent;
  font:600 14px var(--sans);cursor:pointer;transition:background .15s,border-color .15s,color .15s;white-space:nowrap;color:var(--text);background:none}
.btn:active{transform:translateY(1px)}
.btn:disabled{opacity:.45;cursor:not-allowed}
.btn-primary{background:var(--acc);color:#04120a}
.btn-primary:hover{background:#34e27b}
.btn-ghost{border-color:var(--line2);color:var(--soft)}
.btn-ghost:hover{border-color:#3a4450;color:var(--text);background:var(--panel)}
.btn-danger{border-color:rgba(240,100,111,.4);color:var(--err)}
.btn-danger:hover{background:var(--err-s)}
.btn-danger.solid{background:var(--err);border-color:var(--err);color:#1a0507}
.btn-sm{height:32px;padding:0 12px;font-size:13px;border-radius:8px}
.btn-block{width:100%}
.input{width:100%;height:42px;padding:0 14px;border-radius:10px;border:1px solid var(--line2);background:var(--bg2);color:var(--text);
  font:15px var(--sans);outline:none;transition:border-color .15s,box-shadow .15s}
.input:focus{border-color:var(--acc);box-shadow:0 0 0 3px var(--acc-s)}
.input.mono{font-family:var(--mono);letter-spacing:.04em}
.pill{display:inline-flex;align-items:center;gap:8px;height:28px;padding:0 11px;border-radius:99px;border:1px solid var(--line2);
  font:500 12px var(--mono);color:var(--muted);background:var(--panel);white-space:nowrap}
.dot{width:7px;height:7px;border-radius:50%;background:var(--dim);flex:none}
.dot.on{background:var(--acc);box-shadow:0 0 0 3px var(--acc-s)}
.dot.warn{background:var(--warn)}
.dot.off{background:var(--err)}
.tag{display:inline-flex;align-items:center;gap:5px;height:22px;padding:0 8px;border-radius:6px;font:500 11.5px var(--mono);
  border:1px solid var(--line2);color:var(--muted);background:var(--bg2);white-space:nowrap}
.tag.acc{color:var(--acc);border-color:rgba(37,211,102,.3);background:var(--acc-s)}
.tag.warn{color:var(--warn);border-color:rgba(242,181,74,.3);background:var(--warn-s)}
.tag.err{color:var(--err);border-color:rgba(240,100,111,.3);background:var(--err-s)}
.tag.info{color:var(--info);border-color:rgba(108,178,245,.3);background:var(--info-s)}
.eyebrow{display:inline-flex;align-items:center;gap:8px;font:500 12px var(--mono);color:var(--acc);letter-spacing:.06em;text-transform:uppercase}
.term{border:1px solid var(--line);border-radius:12px;background:#07090b;overflow:hidden;font:13px/1.65 var(--mono)}
.term-bar{display:flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-bottom:1px solid var(--line);background:var(--bg2)}
.term-bar i{width:9px;height:9px;border-radius:50%;background:#262d35}
.term-bar span{margin-left:8px;color:var(--dim);font-size:11.5px}
.term-body{padding:12px 14px;display:flex;flex-direction:column;gap:4px}
.ln{display:flex;gap:12px}
.ln .who{flex:none;width:28px;color:var(--dim)}
.ln .who.me{color:var(--info)}
.ln .who.bot{color:var(--acc)}
.ln .txt{color:var(--soft);word-break:break-word}
.ln.note{color:var(--dim);font-style:italic}
.spinner{width:28px;height:28px;border:3px solid var(--line2);border-top-color:var(--acc);border-radius:50%;animation:spin .8s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.top{position:sticky;top:0;z-index:50;background:rgba(10,12,15,.82);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border-bottom:1px solid var(--line)}
.top .wrap{display:flex;align-items:center;gap:20px;height:62px}
.brand{display:flex;align-items:center;gap:10px;font-weight:700;letter-spacing:-.01em}
.brand img{width:30px;height:30px;border-radius:8px;object-fit:cover;border:1px solid var(--line2)}
.brand small{font:500 11px var(--mono);color:var(--dim);font-weight:400}
.nav{display:flex;gap:2px}
.nav a{padding:6px 11px;border-radius:8px;color:var(--muted);font-size:14px;transition:color .15s,background .15s}
.nav a:hover,.nav a.on{color:var(--text);background:var(--panel)}
.top .right{margin-left:auto;display:flex;align-items:center;gap:10px}
.foot{border-top:1px solid var(--line);padding:28px 0;color:var(--dim);font-size:13px}
.foot .wrap{display:flex;gap:16px;flex-wrap:wrap;align-items:center;justify-content:space-between}
.foot nav{display:flex;gap:16px}
.foot a:hover{color:var(--soft)}
@media(max-width:880px){.nav{display:none}.hide-sm{display:none!important}}
`;

function head(title, css) {
  return '<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/>' +
    '<meta name="viewport" content="width=device-width, initial-scale=1.0"/>' +
    '<meta name="robots" content="noindex"/><meta name="theme-color" content="#0a0c0f"/>' +
    '<link rel="icon" href="/logo"/>' +
    '<title>' + esc(title) + '</title><style>' + BASE_CSS + (css || '') + '</style></head>';
}

function topbar(active, right) {
  const name = esc(bot.name);
  const link = (href, label, key) => '<a href="' + href + '"' + (active === key ? ' class="on"' : '') + '>' + label + '</a>';
  const nav = active === 'commands'
    ? link('/', 'Accueil', 'home') + link('/commandes', 'Commandes', 'commands') + link('/user', 'Connexion', 'user')
    : link('#presentation', 'Présentation') + link('#fonctionnement', 'Fonctionnement') +
      link('#commandes', 'Commandes') + link('#limites', 'Limites');
  return '<header class="top"><div class="wrap">' +
    '<a class="brand" href="/"><img src="/logo" alt=""/><span>' + name + ' <small>v' + esc(bot.version) + '</small></span></a>' +
    '<nav class="nav">' + nav + '</nav>' +
    '<div class="right">' + (right || '') + '</div></div></header>';
}

function footer() {
  return '<footer class="foot"><div class="wrap">' +
    '<span>' + esc(bot.name) + ' v' + esc(bot.version) + ' · fait par Prad Sonkeng</span>' +
    '<nav><a href="/">Accueil</a><a href="/commandes">Commandes</a><a href="/user">Connecter mon WhatsApp</a>' +
    '<a href="' + GITHUB_URL + '" target="_blank" rel="noopener">GitHub</a></nav>' +
    '</div></footer>';
}

// ════════════════════════════════════════════════════════════════════════════
// ACCUEIL + CONNEXION (/ et /user)
// ════════════════════════════════════════════════════════════════════════════

const HOME_CSS = String.raw`
.hero{position:relative;padding:72px 0 64px;overflow:hidden}
.hero:before{content:"";position:absolute;inset:0;pointer-events:none;opacity:.55;
  background-image:linear-gradient(var(--line) 1px,transparent 1px),linear-gradient(90deg,var(--line) 1px,transparent 1px);background-size:44px 44px;
  -webkit-mask-image:radial-gradient(ellipse 70% 65% at 25% 15%,#000 25%,transparent 75%);mask-image:radial-gradient(ellipse 70% 65% at 25% 15%,#000 25%,transparent 75%)}
.hero:after{content:"";position:absolute;width:520px;height:520px;right:-120px;top:-160px;border-radius:50%;
  background:radial-gradient(circle,rgba(37,211,102,.13),transparent 65%);pointer-events:none}
.hero .wrap{position:relative;z-index:1;display:grid;grid-template-columns:1.1fr .9fr;gap:56px;align-items:start}
.hero h1{font-size:clamp(34px,4.8vw,52px);line-height:1.06;letter-spacing:-.03em;font-weight:760;margin:16px 0 18px}
.hero h1 em{font-style:normal;color:var(--acc)}
.lead{font-size:17px;color:var(--soft);max-width:540px}
.lead b{color:var(--text);font-weight:600}
.cta{display:flex;gap:10px;flex-wrap:wrap;margin-top:28px}
.meta-line{margin-top:30px;display:flex;gap:22px;flex-wrap:wrap;font:13px var(--mono);color:var(--dim)}
.meta-line b{color:var(--soft);font-weight:500}
.ccard{position:relative;background:linear-gradient(180deg,var(--panel),var(--bg2));border:1px solid var(--line);border-radius:18px;padding:22px;
  box-shadow:0 40px 90px -40px rgba(0,0,0,.8)}
.ccard-h{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:18px;padding-bottom:14px;border-bottom:1px solid var(--line);font:500 12px var(--mono);color:var(--dim)}
.box{display:none;flex-direction:column;gap:14px}
.box.center{align-items:center;text-align:center}
.box h3{font-size:18px;letter-spacing:-.01em}
.qr-wrap{align-self:center;padding:10px;background:#fff;border-radius:14px;line-height:0}
#qr-img{width:220px;height:220px}
.steps{list-style:none;counter-reset:s;display:flex;flex-direction:column;gap:8px;font-size:14px;color:var(--muted)}
.steps li{counter-increment:s;display:flex;gap:10px;align-items:flex-start}
.steps li:before{content:counter(s);flex:none;width:20px;height:20px;margin-top:1px;border-radius:6px;background:var(--panel2);border:1px solid var(--line2);
  font:600 11px/18px var(--mono);text-align:center;color:var(--acc)}
.steps b{color:var(--text);font-weight:600}
.seg{display:grid;grid-template-columns:1fr 1fr;padding:3px;background:var(--bg2);border:1px solid var(--line);border-radius:10px}
.seg button{height:32px;border:0;border-radius:7px;background:none;color:var(--muted);font:600 13px var(--sans);cursor:pointer}
.seg button.on{background:var(--panel2);color:var(--text);box-shadow:inset 0 0 0 1px var(--line2)}
.code{font:700 26px var(--mono);letter-spacing:6px;text-align:center;color:var(--acc);padding:16px;border-radius:12px;border:1px dashed rgba(37,211,102,.45);background:var(--acc-s)}
.msg{font-size:14px;color:var(--soft);background:var(--bg2);border:1px solid var(--line);border-radius:10px;padding:12px 14px;text-align:left}
.err{font-size:13px;color:var(--err);min-height:18px}
.hint{font-size:12.5px;color:var(--dim)}
.linkbtn{background:none;border:0;color:var(--muted);font:13px var(--sans);cursor:pointer;text-decoration:underline;text-underline-offset:3px}
.linkbtn:hover{color:var(--text)}
.big-ic{width:56px;height:56px;border-radius:16px;display:grid;place-items:center;background:var(--acc-s);border:1px solid rgba(37,211,102,.35);color:var(--acc)}
.big-ic.off{background:var(--panel2);border-color:var(--line2);color:var(--muted)}
.row2{display:flex;gap:8px;width:100%}
.row2 .btn{flex:1}
section.sec{padding:88px 0;border-top:1px solid var(--line);scroll-margin-top:40px}
.sec-h{max-width:660px;margin-bottom:40px}
.sec-h h2{font-size:clamp(25px,3vw,33px);letter-spacing:-.025em;line-height:1.18;margin:12px 0 12px}
.sec-h p{color:var(--muted);font-size:16px}
.g4{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}
.g3{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}
.g2{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.feat{padding:22px;border:1px solid var(--line);border-radius:14px;background:var(--panel);transition:border-color .2s,transform .2s}
.feat:hover{border-color:var(--line2);transform:translateY(-2px)}
.feat .ic{width:38px;height:38px;border-radius:10px;display:grid;place-items:center;background:var(--acc-s);color:var(--acc);margin-bottom:16px}
.feat h3{font-size:16px;margin-bottom:6px;letter-spacing:-.01em}
.feat p{font-size:14px;color:var(--muted)}
.mode{padding:26px;border:1px solid var(--line);border-radius:14px;background:var(--panel)}
.mode .k{display:flex;align-items:center;gap:8px;font:500 12px var(--mono);color:var(--dim);margin-bottom:12px}
.mode h3{font-size:19px;letter-spacing:-.015em;margin-bottom:8px}
.mode p{color:var(--muted);font-size:14.5px}
.mode .note{margin-top:14px;display:flex;gap:10px;font-size:13.5px;color:var(--warn);background:var(--warn-s);border:1px solid rgba(242,181,74,.2);border-radius:10px;padding:10px 12px}
.mode .note svg{flex:none;margin-top:2px}
.pipe{margin-top:14px;display:grid;grid-template-columns:repeat(6,1fr);border:1px solid var(--line);border-radius:14px;overflow:hidden;background:var(--panel)}
.pipe div{padding:18px 16px;border-right:1px solid var(--line);position:relative}
.pipe div:last-child{border-right:0}
.pipe .n{font:600 12px var(--mono);color:var(--acc)}
.pipe b{display:block;font-size:14px;margin:6px 0 4px}
.pipe span{display:block;font-size:13px;color:var(--muted);line-height:1.5}
.small-print{margin-top:14px;font-size:13.5px;color:var(--dim)}
.cmdc{display:flex;flex-direction:column;gap:14px;padding:20px;border:1px solid var(--line);border-radius:14px;background:var(--panel);transition:border-color .2s}
.cmdc:hover{border-color:var(--line2)}
.cmdc-h{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.cmdc-h .nm{font:600 16px var(--mono);color:var(--text)}
.cmdc p{font-size:14px;color:var(--muted);flex:1}
.cmdc .more{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--acc)}
.cmdc .more:hover{gap:9px}
.all-cmds{margin-top:22px;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:20px 22px;border:1px dashed var(--line2);border-radius:14px}
.all-cmds p{color:var(--soft)}
.pc-col{border:1px solid var(--line);border-radius:14px;background:var(--panel);padding:26px}
.pc-col h3{display:flex;gap:10px;align-items:center;font-size:17px;margin-bottom:18px}
.pc-col ul{list-style:none;display:flex;flex-direction:column;gap:16px}
.pc-col li{display:flex;gap:12px;font-size:14.5px;color:var(--muted)}
.pc-col li svg{flex:none;margin-top:4px}
.pc-col li b{color:var(--text);font-weight:600}
.pc-col.good h3 svg{color:var(--acc)} .pc-col.good li svg{color:var(--acc)}
.pc-col.bad h3 svg{color:var(--warn)} .pc-col.bad li svg{color:var(--warn)}
@media(max-width:980px){.hero .wrap{grid-template-columns:1fr;gap:40px}.g4{grid-template-columns:1fr 1fr}.g3{grid-template-columns:1fr 1fr}
  .pipe{grid-template-columns:1fr 1fr}.pipe div{border-bottom:1px solid var(--line)}}
@media(max-width:640px){.g4,.g3,.g2{grid-template-columns:1fr}.hero{padding:44px 0}section.sec{padding:64px 0}.pipe{grid-template-columns:1fr}}
`;

const MAJOR = ['stick', 'extract', 'all', 'mute', 'dl', 'pp'];

function connectPage(mode) {
  const isUser = mode === 'user';
  const name = esc(bot.name);
  const p = esc(P);
  const cmds = commandList();
  const byName = Object.fromEntries(cmds.map(c => [c.name, c]));
  const rl = rateLimit || { max: 10, window: 60000 };
  const perMin = Math.round(rl.max * 60000 / (rl.window || 60000));

  const heroText = isUser
    ? '<span class="eyebrow">' + icon('phone', 14) + ' mode perso</span>' +
      '<h1>Branche ' + name + ' sur <em>ton</em> WhatsApp.</h1>' +
      '<p class="lead">Ton numéro devient le bot. Tu le relies comme WhatsApp Web, avec un QR ou un code, ' +
      'et les commandes marchent ensuite depuis tes propres discussions. Tes chats ne bougent pas.</p>'
    : '<span class="eyebrow">' + icon('terminal', 14) + ' bot WhatsApp · multi-sessions</span>' +
      '<h1>Gère tes groupes WhatsApp <em>sans y passer la journée.</em></h1>' +
      '<p class="lead">' + name + ' ajoute, retire et fait taire les membres, tague tout le monde, ' +
      'transforme tes photos en stickers et récupère les vues uniques. Tu peux passer par <b>son numéro</b>, ' +
      'ou le brancher sur <b>le tien</b>.</p>';

  const heroCta = isUser
    ? '<a class="btn btn-ghost" href="#fonctionnement">Comment ça marche</a>' +
      '<a class="btn btn-ghost" href="/commandes">' + icon('book', 16) + 'Toutes les commandes</a>'
    : '<a class="btn btn-primary" href="/user">' + icon('link', 16) + 'Connecter mon WhatsApp</a>' +
      '<a class="btn btn-ghost" href="/commandes">' + icon('book', 16) + 'Toutes les commandes</a>';

  const card = isUser ? userCard() : mainCard();

  const feats = [
    ['users', 'Gestion de groupe', 'Ajouter, retirer, nommer un admin, fermer le groupe ou faire taire celui qui spamme. Pour la plupart de ces actions, le bot doit être admin du groupe.'],
    ['image', 'Stickers', 'Une photo devient un sticker, une courte vidéo un sticker animé. Et dans l\'autre sens, un sticker redevient une image.'],
    ['eye', 'Vues uniques', 'Une photo envoyée en vue unique ? <code>' + p + 'extract</code> la renvoie en normal. Ou réagis avec ' + esc(VIEW_ONCE_EMOJI) + ' et tu la reçois en privé, sans rien laisser dans le chat.'],
    ['download', 'Téléchargements', 'Colle un lien YouTube, TikTok, Instagram ou Facebook : tu récupères la vidéo, ou juste l\'audio en MP3.'],
  ].map(([ic, t, d]) => '<div class="feat"><div class="ic">' + icon(ic, 19) + '</div><h3>' + t + '</h3><p>' + d + '</p></div>').join('');

  const pipe = [
    ['01', 'Message reçu', 'Le bot lit tout ce qui arrive sur le compte.'],
    ['02', 'Préfixe', 'Il ne réagit qu\'aux messages qui commencent par <code>' + p + '</code>.'],
    ['03', 'Anti-doublon', 'Un message déjà traité, ou vieux de plus de 5 min, est ignoré.'],
    ['04', 'Anti-flood', perMin + ' commandes par minute et par personne, pas plus.'],
    ['05', 'File d\'attente', 'Les commandes lourdes passent une par une pour ménager le serveur.'],
    ['06', 'Réponse', '60 s maximum par commande, 3 min pour les médias.'],
  ].map(([n, t, d]) => '<div><span class="n">' + n + '</span><b>' + t + '</b><span>' + d + '</span></div>').join('');

  const major = MAJOR.filter(n => byName[n]).map(n => {
    const c = byName[n];
    const tags = (c.where === 'groupe' ? '<span class="tag">groupe</span>' : '') +
      (c.who === 'admins' ? '<span class="tag warn">admins</span>' : '') +
      (c.heavy ? '<span class="tag info">lourde</span>' : '');
    return '<div class="cmdc"><div class="cmdc-h"><span class="nm">' + esc(P + c.name) + '</span>' + tags + '</div>' +
      '<p>' + esc(c.how || c.description) + '</p>' + chatHtml(c.chat) +
      '<a class="more" href="/commandes#cmd-' + esc(c.name) + '">Voir le détail ' + icon('arrow', 14) + '</a></div>';
  }).join('');

  const good = [
    ['Rien à installer.', 'Tout se passe dans WhatsApp, sur ton téléphone comme sur ton PC.'],
    ['Plusieurs comptes en même temps.', 'Chaque numéro relié a sa propre session, isolée des autres.'],
    ['Il se relance tout seul.', 'Les sessions sont sauvegardées : après un redémarrage du serveur, le bot se reconnecte sans rien te demander.'],
    ['Difficile à faire tomber.', 'Anti-flood, file d\'attente et délais maximum : un spammeur ne bloque pas tout le monde.'],
    ['Ta session est à toi.', 'Elle est protégée par un jeton gardé dans ton navigateur. Tu peux la couper quand tu veux.'],
  ];
  const bad = [
    ['Ce n\'est pas un outil officiel.', 'Le bot passe par une librairie non officielle (Baileys). WhatsApp peut restreindre un compte qui l\'utilise : n\'y branche pas un numéro dont tu ne peux pas te passer.'],
    ['Hébergement gratuit.', 'Peu de mémoire et un seul média traité à la fois. Aux heures chargées, une commande peut attendre son tour.'],
    ['Téléchargements limités.', '60 Mo maximum, et YouTube bloque parfois les serveurs.'],
    ['Anti-suppression limité.', '<code>' + p + 'reset</code> ne marche que sur le numéro du bot, et un redémarrage efface ce qu\'il avait gardé.'],
    ['« En attente de ce message ».', 'Sur ton propre numéro, les réponses du bot peuvent afficher ça quelques instants sur ton téléphone. Ton contact, lui, les reçoit normalement.'],
    ['Places limitées.', MAX_USER_SESSIONS + ' numéros perso au maximum en même temps.'],
  ];
  const li = (arr, ic) => arr.map(([b, t]) => '<li>' + icon(ic, 16) + '<span><b>' + b + '</b> ' + t + '</span></li>').join('');

  const cfg = { mode: isUser ? 'user' : 'main', prefix: P };

  return head(isUser ? bot.name + ' · Connecter mon WhatsApp' : bot.name, HOME_CSS) + '<body>' +
    topbar('home',
      '<span class="pill hide-sm" id="bot-pill"><span class="dot" id="bot-dot"></span><span id="bot-pill-t">…</span></span>' +
      (isUser ? '<a class="btn btn-ghost btn-sm" href="/">Accueil</a>' : '<a class="btn btn-primary btn-sm" href="/user">Me connecter</a>')) +

    '<section class="hero"><div class="wrap"><div>' + heroText + '<div class="cta">' + heroCta + '</div>' +
    '<div class="meta-line"><span>préfixe <b>' + p + '</b></span><span><b>' + cmds.length + '</b> commandes</span>' +
    '<span><b>' + MAX_USER_SESSIONS + '</b> sessions perso max</span></div></div>' +
    card + '</div></section>' +

    '<section class="sec" id="presentation"><div class="wrap"><div class="sec-h">' +
    '<span class="eyebrow">Présentation</span><h2>Ce qu\'il sait faire</h2>' +
    '<p>Pas de gadget : des commandes qu\'on utilise vraiment, dans les groupes et en privé.</p></div>' +
    '<div class="g4">' + feats + '</div></div></section>' +

    '<section class="sec" id="fonctionnement"><div class="wrap"><div class="sec-h">' +
    '<span class="eyebrow">Fonctionnement</span><h2>Deux façons de s\'en servir</h2>' +
    '<p>Dans les deux cas, tu tapes une commande dans une discussion WhatsApp, et le bot répond au même endroit.</p></div>' +
    '<div class="g2">' +
    '<div class="mode"><div class="k">' + icon('message', 14) + ' mode 1</div><h3>Le numéro du bot</h3>' +
    '<p>Tu écris au numéro du bot, ou tu l\'ajoutes dans un groupe. C\'est lui qui répond. Rien à relier, rien à installer. ' +
    'Pour gérer un groupe, nomme-le admin.</p></div>' +
    '<div class="mode"><div class="k">' + icon('phone', 14) + ' mode 2</div><h3>Ton propre numéro</h3>' +
    '<p>Tu relies ton WhatsApp depuis la page <a href="/user"><code>/user</code></a>, comme un appareil de plus. ' +
    'Le bot répond alors avec ton compte, dans tes discussions.</p>' +
    '<div class="note">' + icon('alert', 15) + '<span>N\'importe qui qui t\'écrit une commande (par exemple <code>' + p + 'help</code>) la déclenche aussi sur ton compte.</span></div></div>' +
    '</div>' +
    '<div class="pipe">' + pipe + '</div>' +
    '<p class="small-print">Ce qui se passe entre le moment où tu envoies une commande et la réponse du bot.</p>' +
    '</div></section>' +

    '<section class="sec" id="commandes"><div class="wrap"><div class="sec-h">' +
    '<span class="eyebrow">Commandes</span><h2>Celles que tu vas utiliser le plus</h2>' +
    '<p>Une commande, c\'est le préfixe <code>' + p + '</code> suivi du nom. Pour celles qui portent sur un média, réponds au message concerné.</p></div>' +
    '<div class="g3">' + major + '</div>' +
    '<div class="all-cmds"><p>Il y en a ' + cmds.length + ' en tout, avec leurs alias, des exemples et les pièges à éviter.</p>' +
    '<a class="btn btn-primary" href="/commandes">' + icon('book', 16) + 'Voir toutes les commandes</a></div>' +
    '</div></section>' +

    '<section class="sec" id="limites"><div class="wrap"><div class="sec-h">' +
    '<span class="eyebrow">Avantages et limites</span><h2>Ce qu\'il faut savoir avant de te lancer</h2>' +
    '<p>Mieux vaut le dire clairement : le bot rend service, mais il a ses limites.</p></div>' +
    '<div class="g2">' +
    '<div class="pc-col good"><h3>' + icon('check', 18) + 'Ce qui marche bien</h3><ul>' + li(good, 'check') + '</ul></div>' +
    '<div class="pc-col bad"><h3>' + icon('alert', 18) + 'Ses limites</h3><ul>' + li(bad, 'info') + '</ul></div>' +
    '</div></div></section>' +

    footer() + cfgScript(cfg) + '<script>' + CONNECT_JS + '</script></body></html>';
}

function mainCard() {
  return '<div class="ccard" id="card">' +
    '<div class="ccard-h"><span>numéro du bot</span><span id="card-state">…</span></div>' +

    '<div id="waiting" class="box center" style="display:flex"><div class="spinner"></div><p class="hint" id="wait-text">Chargement…</p></div>' +

    '<div id="connected-box" class="box center"><div class="big-ic">' + icon('check', 26) + '</div>' +
    '<h3>Le bot est en ligne</h3><p class="hint" id="phone-label"></p>' +
    '<a class="btn btn-primary btn-block" id="wa-link" href="#" target="_blank" rel="noopener">' + icon('message', 16) + 'Lui écrire sur WhatsApp</a>' +
    '<a class="btn btn-ghost btn-block" href="/user">Le brancher sur mon numéro</a></div>' +

    '<div id="offline-box" class="box center"><div class="big-ic off">' + icon('power', 24) + '</div>' +
    '<h3>Le bot est hors ligne</h3>' +
    '<p class="hint">Son numéro n\'est pas connecté à WhatsApp pour le moment. En attendant, tu peux le brancher sur ton propre numéro.</p>' +
    '<a class="btn btn-primary btn-block" href="/user">Connecter mon WhatsApp</a>' +
    '<button class="linkbtn" id="admin-open">Je suis l\'admin</button></div>' +

    '<div id="login-box" class="box">' +
    '<h3>Relier le numéro du bot</h3><p class="hint">Réservé à l\'admin. Entre le mot de passe pour afficher le QR.</p>' +
    '<input class="input" type="password" id="admin-input" placeholder="ADMIN_SECRET" autocomplete="current-password"/>' +
    '<button class="btn btn-primary btn-block" id="login-btn">Continuer</button>' +
    '<p class="err" id="login-err"></p><button class="linkbtn" id="admin-close">Retour</button></div>' +

    authBox(true) + msgBox(true) +
    '</div>';
}

function userCard() {
  return '<div class="ccard" id="card">' +
    '<div class="ccard-h"><span>ma session</span><span id="card-state">…</span></div>' +
    '<div id="waiting" class="box center" style="display:flex"><div class="spinner"></div><p class="hint" id="wait-text">Préparation…</p></div>' +
    '<div id="connected-box" class="box center"><div class="big-ic">' + icon('check', 26) + '</div>' +
    '<h3>Ton WhatsApp est connecté</h3><p class="hint" id="phone-label"></p>' +
    '<p class="msg">Essaie maintenant : envoie <code>' + esc(P) + 'menu</code> dans n\'importe quelle discussion.</p>' +
    '<div class="row2"><button class="btn btn-ghost" id="new-btn">Nouvelle connexion</button>' +
    '<button class="btn btn-danger" id="remove-btn">Déconnecter</button></div>' +
    '<p class="hint">Cette page garde un accès à ta session dans ce navigateur. Ne la partage pas.</p></div>' +
    authBox(false) + msgBox(false) +
    '</div>';
}

function authBox(isMain) {
  return '<div id="auth-box" class="box">' +
    '<div class="seg"><button class="on" id="tab-qr">QR code</button><button id="tab-pair">Code à 8 caractères</button></div>' +
    '<div id="panel-qr" style="display:flex;flex-direction:column;gap:14px">' +
    '<div class="qr-wrap"><img id="qr-img" src="" alt="QR code à scanner"/></div>' +
    '<ol class="steps"><li><span>Ouvre WhatsApp sur ton téléphone</span></li>' +
    '<li><span>Va dans <b>Appareils connectés</b>, puis <b>Connecter un appareil</b></span></li>' +
    '<li><span>Scanne ce QR. Il change tout seul toutes les 20 secondes environ.</span></li></ol></div>' +
    '<div id="panel-pair" style="display:none;flex-direction:column;gap:12px">' +
    '<div id="pair-form" style="display:flex;flex-direction:column;gap:10px">' +
    '<p class="hint">Ton numéro avec l\'indicatif du pays, sans + ni espaces.</p>' +
    '<input class="input mono" type="text" id="phone-input" inputmode="numeric" placeholder="237612345678" autocomplete="tel"/>' +
    '<button class="btn btn-primary btn-block" id="pair-btn">Recevoir le code</button></div>' +
    '<div id="pair-result" style="display:none;flex-direction:column;gap:12px">' +
    '<div class="code" id="pair-code">----</div>' +
    '<ol class="steps"><li><span>WhatsApp, <b>Appareils connectés</b>, <b>Connecter un appareil</b></span></li>' +
    '<li><span>Touche <b>Connecter avec le numéro de téléphone</b></span></li><li><span>Tape le code ci-dessus</span></li></ol></div></div>' +
    '<p class="err" id="auth-err"></p>' +
    (isMain ? '<button class="linkbtn" id="reset-btn">Repartir d\'une session vierge</button>' : '') +
    '</div>';
}

function msgBox(isMain) {
  return '<div id="msg-box" class="box"><p class="msg" id="msg-text"></p>' +
    '<button class="btn btn-primary btn-block" id="msg-btn">Afficher un QR</button>' +
    '<p class="hint" id="msg-extra"></p>' +
    (isMain ? '<button class="linkbtn" id="reset-btn2">Repartir d\'une session vierge</button>' : '') +
    '</div>';
}

const CONNECT_JS = String.raw`
(function(){
var C=window.__CFG, MODE=C.mode;
var LS_ID='prad_user_session', LS_TOK='prad_user_token', SS_ADMIN='prad_admin_secret';
var sessionId=null, token=null, autoCreate=true, busy=false, paused=false, lastQr='', wantLogin=false;
var adminKey=sessionStorage.getItem(SS_ADMIN)||'';
var msgAction=null;
var BOXES=['waiting','login-box','offline-box','auth-box','msg-box','connected-box'];

function $(id){return document.getElementById(id);}
function show(id){BOXES.forEach(function(x){var el=$(x);if(el)el.style.display=(x===id)?'flex':'none';});}
function on(id,fn){var el=$(id);if(el)el.addEventListener('click',fn);}
function waitText(t){show('waiting');$('wait-text').textContent=t;}
function fmtCode(c){return String(c).match(/.{1,4}/g).join('-');}
function state(t){$('card-state').textContent=t;}

function pill(connected,label){
  var d=$('bot-dot'),t=$('bot-pill-t');if(!d)return;
  d.className='dot '+(connected?'on':'off');t.textContent=label;
}

async function api(method,url,body){
  var h={'Content-Type':'application/json'};
  if(MODE==='main'&&adminKey)h['x-admin-secret']=adminKey;
  if(MODE==='user'&&token)h['x-session-token']=token;
  var r=await fetch(url,{method:method,headers:h,body:body?JSON.stringify(body):undefined,cache:'no-store'});
  var d={};try{d=await r.json();}catch(e){}
  d._status=r.status;return d;
}

function showMsg(text,btnLabel,action,extra){
  $('msg-text').textContent=text;
  var b=$('msg-btn');b.textContent=btnLabel||'Réessayer';b.style.display=action?'flex':'none';
  msgAction=action||null;$('msg-extra').textContent=extra||'';
  show('msg-box');
}

var ERRS={
  idle:'La session s\'est mise en veille : personne n\'a scanné le QR à temps.',
  logged_out:'La session a été déconnectée depuis le téléphone.',
  conflict:'Une autre connexion utilise déjà cette session.',
  error:'La connexion a échoué.',
  stopped:'La session est arrêtée.'
};

function render(s){
  if(!s)return;
  if(s.connected){
    show('connected-box');state('connecté');
    $('phone-label').textContent=s.phone?('+'+s.phone):'';
    var wa=$('wa-link');
    if(wa){if(s.phone){wa.href='https://wa.me/'+s.phone+'?text='+encodeURIComponent(C.prefix+'menu');wa.style.display='flex';}else wa.style.display='none';}
    return;
  }
  if(s.status==='qr'||s.status==='pairing'){
    show('auth-box');state('en attente de liaison');
    if(s.qr&&s.qr!==lastQr){$('qr-img').src=s.qr;lastQr=s.qr;}
    if(s.pairingCode){
      $('pair-code').textContent=fmtCode(s.pairingCode);
      $('pair-form').style.display='none';$('pair-result').style.display='flex';switchTab('pair');
    }else{
      $('pair-form').style.display='flex';$('pair-result').style.display='none';
    }
    return;
  }
  if(ERRS[s.status]){
    state(s.status==='idle'?'en veille':'hors ligne');
    var extra='';
    if(s.nextRetryAt)extra='Le bot réessaiera tout seul à '+new Date(s.nextRetryAt).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})+'.';
    showMsg(s.lastError||ERRS[s.status],'Afficher un QR',wake,extra);
    return;
  }
  state('connexion…');
  waitText(s.status==='reconnecting'?'Reconnexion en cours…':'Connexion à WhatsApp…');
}

function clearUser(){sessionId=null;token=null;localStorage.removeItem(LS_ID);localStorage.removeItem(LS_TOK);}

async function ensureUser(){
  if(sessionId)return true;
  var id=localStorage.getItem(LS_ID);
  if(id){
    token=localStorage.getItem(LS_TOK);
    var r=await api('POST','/user/resume',{sessionId:id});
    if(r._status===200){
      sessionId=id;
      if(r.token){token=r.token;localStorage.setItem(LS_TOK,token);}
      return true;
    }
    if(r._status===429||r._status>=500){paused=true;showMsg(r.error||'Le serveur ne répond pas.','Réessayer',function(){paused=false;waitText('Connexion…');});return false;}
    clearUser();
  }
  if(!autoCreate)return false;
  autoCreate=false;
  var c=await api('POST','/user/create');
  if(c._status!==200||!c.sessionId){
    paused=true;
    showMsg(c.error||'Impossible de créer la session.','Réessayer',newConnection);
    return false;
  }
  sessionId=c.sessionId;token=c.token;
  localStorage.setItem(LS_ID,sessionId);localStorage.setItem(LS_TOK,token);
  return true;
}

async function tickUser(){
  if(!(await ensureUser()))return;
  var s=await api('GET','/user/status/'+encodeURIComponent(sessionId));
  if(s._status===404||s._status===403){
    clearUser();paused=true;
    showMsg('Cette session n\'existe plus : elle a expiré ou a été supprimée.','Nouvelle connexion',newConnection);
    return;
  }
  if(s._status!==200){waitText('Le serveur ne répond pas…');return;}
  render(s);
}

async function tickMain(){
  var pub=await api('GET','/status');
  pill(!!pub.connected,pub.connected?'bot en ligne':'bot hors ligne');
  if(pub.connected){render({connected:true,phone:pub.phone});return;}
  if(!adminKey){state('hors ligne');show(wantLogin?'login-box':'offline-box');return;}
  var s=await api('GET','/admin/api/main/status');
  if(s._status===401||s._status===429||s._status===503){
    adminKey='';sessionStorage.removeItem(SS_ADMIN);
    $('login-err').textContent=s.error||'Accès refusé';wantLogin=true;show('login-box');return;
  }
  if(s._status!==200){waitText('Le serveur ne répond pas…');return;}
  render(s);
}

async function pollPill(){
  try{var pub=await api('GET','/status');pill(!!pub.connected,pub.connected?'bot en ligne':'bot hors ligne');}catch(e){}
  setTimeout(pollPill,30000);
}

async function wake(){
  waitText('Génération du QR…');
  var r=MODE==='main'?await api('POST','/admin/api/main/wake'):await api('POST','/user/wake',{sessionId:sessionId});
  if(r._status!==200)showMsg(r.error||'Ça n\'a pas marché.','Réessayer',wake);
}

async function requestPairing(){
  var phone=$('phone-input').value.replace(/\D/g,'');
  $('auth-err').textContent='';
  if(phone.length<8||phone.length>15){$('auth-err').textContent='Ce numéro ne semble pas valide.';return;}
  var btn=$('pair-btn');btn.disabled=true;btn.textContent='Un instant…';
  try{
    var r=MODE==='main'?await api('POST','/admin/api/main/pairing',{phone:phone}):await api('POST','/user/pairing',{sessionId:sessionId,phone:phone});
    if(r.code){$('pair-code').textContent=fmtCode(r.code);$('pair-form').style.display='none';$('pair-result').style.display='flex';}
    else $('auth-err').textContent=r.error||'Ça n\'a pas marché.';
  }finally{btn.disabled=false;btn.textContent='Recevoir le code';}
}

async function forceReset(){
  if(!confirm('Effacer la session du bot et repartir de zéro ? Il faudra le relier de nouveau.'))return;
  waitText('Réinitialisation…');
  var r=await api('POST','/admin/api/main/reset');
  if(r._status!==200)showMsg(r.error||'Ça n\'a pas marché.','Réessayer',forceReset);
}

function newConnection(){clearUser();autoCreate=true;paused=false;lastQr='';waitText('Création de la session…');}

async function removeSession(){
  if(!sessionId)return;
  if(!confirm('Déconnecter ton WhatsApp du bot et supprimer la session ?'))return;
  try{await api('POST','/user/remove',{sessionId:sessionId});}catch(e){}
  clearUser();paused=true;
  showMsg('C\'est fait, ta session est supprimée. Le bot n\'a plus accès à ton compte.','Nouvelle connexion',newConnection);
}

function switchTab(tab){
  $('tab-qr').classList.toggle('on',tab==='qr');$('tab-pair').classList.toggle('on',tab==='pair');
  $('panel-qr').style.display=tab==='qr'?'flex':'none';$('panel-pair').style.display=tab==='pair'?'flex':'none';
}

function login(){
  var k=$('admin-input').value.trim();if(!k)return;
  adminKey=k;sessionStorage.setItem(SS_ADMIN,k);$('login-err').textContent='';waitText('Vérification…');
}

on('tab-qr',function(){switchTab('qr');});
on('tab-pair',function(){switchTab('pair');});
on('pair-btn',requestPairing);
on('reset-btn',forceReset);on('reset-btn2',forceReset);
on('new-btn',function(){if(confirm('Relier un autre numéro ? La session actuelle reste active tant que tu ne la supprimes pas.'))newConnection();});
on('remove-btn',removeSession);
on('login-btn',login);
on('admin-open',function(){wantLogin=true;$('login-err').textContent='';show('login-box');setTimeout(function(){$('admin-input').focus();},50);});
on('admin-close',function(){wantLogin=false;show('offline-box');});
on('msg-btn',function(){if(msgAction)msgAction();});
var ai=$('admin-input');if(ai)ai.addEventListener('keydown',function(e){if(e.key==='Enter')login();});
var pi=$('phone-input');if(pi)pi.addEventListener('keydown',function(e){if(e.key==='Enter')requestPairing();});

async function loop(){
  if(!busy&&!paused&&!document.hidden){
    busy=true;
    try{await (MODE==='main'?tickMain():tickUser());}
    catch(e){waitText('Problème de réseau, nouvel essai…');}
    busy=false;
  }
  setTimeout(loop,2500);
}
if(MODE==='user')pollPill();
loop();
})();
`;

// ════════════════════════════════════════════════════════════════════════════
// PAGE DES COMMANDES (/commandes)
// ════════════════════════════════════════════════════════════════════════════

const CMDS_CSS = String.raw`
.ch{padding:56px 0 30px;border-bottom:1px solid var(--line)}
.ch h1{font-size:clamp(30px,4vw,42px);letter-spacing:-.03em;line-height:1.1;margin:14px 0 12px}
.ch p{color:var(--soft);max-width:680px;font-size:16px}
.ch .tools{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:26px}
.search{position:relative;flex:1;min-width:240px;max-width:420px}
.search svg{position:absolute;left:13px;top:12px;color:var(--dim)}
.search .input{padding-left:40px}
.search kbd{position:absolute;right:10px;top:10px;font-size:11px;color:var(--dim);border:1px solid var(--line2);border-radius:5px;padding:1px 6px}
.chip{height:36px;padding:0 13px;border-radius:9px;border:1px solid var(--line2);background:none;color:var(--muted);font:500 13.5px var(--sans);cursor:pointer;display:inline-flex;align-items:center;gap:8px}
.chip .c{font:600 11px var(--mono);color:var(--dim)}
.chip:hover{color:var(--text)}
.chip.on{border-color:rgba(37,211,102,.45);color:var(--text);background:var(--acc-s)}
.chip.on .c{color:var(--acc)}
.layout{display:grid;grid-template-columns:210px 1fr;gap:40px;padding:36px 0 80px}
.idx{position:sticky;top:86px;align-self:start;max-height:calc(100vh - 110px);overflow:auto;font-size:13.5px}
.idx h4{font:500 11px var(--mono);color:var(--dim);text-transform:uppercase;letter-spacing:.07em;margin:18px 0 6px}
.idx h4:first-child{margin-top:0}
.idx a{display:block;padding:4px 10px;border-left:1px solid var(--line);color:var(--muted);font-family:var(--mono)}
.idx a:hover{color:var(--text);border-color:var(--acc)}
.cat-h{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;margin:8px 0 14px}
.cat-h h2{font-size:21px;letter-spacing:-.02em}
.cat-h p{color:var(--dim);font-size:14px}
.cat{margin-bottom:44px}
.list{display:flex;flex-direction:column;gap:12px}
.cmd{border:1px solid var(--line);border-radius:14px;background:var(--panel);padding:22px;scroll-margin-top:84px;transition:border-color .2s}
.cmd:target{border-color:rgba(37,211,102,.5);box-shadow:0 0 0 3px var(--acc-s)}
.cmd-h{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.cmd-h h3{font:600 18px var(--mono);margin-right:4px}
.cmd-h h3 a:hover{color:var(--acc)}
.cmd .desc{color:var(--soft);margin:10px 0 18px;font-size:15px}
.cmd-g{display:grid;grid-template-columns:1fr 1fr;gap:18px}
.lbl{font:500 11px var(--mono);color:var(--dim);text-transform:uppercase;letter-spacing:.07em;margin-bottom:8px}
.usage{display:flex;flex-direction:column;gap:6px}
.u{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 8px 8px 12px;border:1px solid var(--line);border-radius:8px;background:var(--bg2);font:13.5px var(--mono);color:var(--text)}
.u span{word-break:break-word}
.copy{flex:none;display:grid;place-items:center;width:28px;height:28px;border:0;border-radius:6px;background:none;color:var(--dim);cursor:pointer}
.copy:hover{color:var(--acc);background:var(--panel2)}
.copy.ok{color:var(--acc)}
.aliases{margin-top:14px;display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.notes{list-style:none;margin-top:16px;display:flex;flex-direction:column;gap:8px}
.notes li{display:flex;gap:10px;font-size:14px;color:var(--muted)}
.notes li svg{flex:none;margin-top:3px;color:var(--warn)}
.none{display:none;padding:60px 0;text-align:center;color:var(--dim)}
.rules{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-top:26px}
.rule{display:flex;gap:12px;padding:14px 16px;border:1px solid var(--line);border-radius:12px;background:var(--panel);font-size:14px;color:var(--muted)}
.rule svg{flex:none;margin-top:3px;color:var(--acc)}
.rule b{color:var(--text);font-weight:600}
@media(max-width:900px){.layout{grid-template-columns:1fr}.idx{display:none}.cmd-g,.rules{grid-template-columns:1fr}}
`;

function commandsPage() {
  const cmds = commandList();
  const p = esc(P);
  const counts = {};
  cmds.forEach(c => { counts[c.category] = (counts[c.category] || 0) + 1; });
  const cats = CAT_ORDER.filter(k => counts[k]);

  const chips = '<button class="chip on" data-cat="all">Toutes <span class="c">' + cmds.length + '</span></button>' +
    cats.map(k => '<button class="chip" data-cat="' + k + '">' + CATS[k].label + ' <span class="c">' + counts[k] + '</span></button>').join('');

  const idx = cats.map(k => '<h4>' + CATS[k].label + '</h4>' +
    cmds.filter(c => c.category === k).map(c => '<a href="#cmd-' + esc(c.name) + '">' + esc(P + c.name) + '</a>').join('')).join('');

  const card = (c) => {
    const tags = [];
    tags.push(c.where === 'groupe' ? '<span class="tag">groupe seulement</span>' : '<span class="tag">groupe et privé</span>');
    if (c.who === 'admins') tags.push('<span class="tag warn">admins du groupe</span>');
    if (c.botAdmin) tags.push('<span class="tag warn">bot admin requis</span>');
    if (c.heavy) tags.push('<span class="tag info">lourde</span>');
    const usage = c.usage.map(u => {
      const raw = u.replace(/\s*\(.*\)\s*$/, '');
      return '<div class="u"><span>' + esc(u) + '</span><button class="copy" title="Copier" data-copy="' + esc(raw) + '">' + icon('copy', 15) + '</button></div>';
    }).join('');
    const aliases = c.aliases.length
      ? '<div class="aliases"><span class="lbl" style="margin:0 4px 0 0">alias</span>' + c.aliases.map(a => '<span class="tag">' + esc(P + a) + '</span>').join('') + '</div>'
      : '';
    const notes = c.notes.length ? '<ul class="notes">' + c.notes.map(n => '<li>' + icon('info', 15) + '<span>' + esc(n) + '</span></li>').join('') + '</ul>' : '';
    const hay = [c.name].concat(c.aliases, [c.description, c.how]).join(' ').toLowerCase();
    return '<article class="cmd" id="cmd-' + esc(c.name) + '" data-cat="' + c.category + '" data-hay="' + esc(hay) + '">' +
      '<div class="cmd-h"><h3><a href="#cmd-' + esc(c.name) + '">' + esc(P + c.name) + '</a></h3>' + tags.join('') + '</div>' +
      '<p class="desc">' + esc(c.how || c.description) + '</p>' +
      '<div class="cmd-g"><div><div class="lbl">utilisation</div><div class="usage">' + usage + '</div>' + aliases + '</div>' +
      '<div><div class="lbl">exemple</div>' + (chatHtml(c.chat) || '<p class="hint">' + esc(c.description) + '</p>') + '</div></div>' +
      notes + '</article>';
  };

  const sections = cats.map(k => '<div class="cat" data-catblock="' + k + '"><div class="cat-h"><h2>' + CATS[k].label + '</h2><p>' + esc(CATS[k].blurb) + '</p></div>' +
    '<div class="list">' + cmds.filter(c => c.category === k).map(card).join('') + '</div></div>').join('');

  return head(bot.name + ' · Commandes', CMDS_CSS) + '<body>' +
    topbar('commands', '<a class="btn btn-primary btn-sm" href="/user">Me connecter</a>') +
    '<div class="ch"><div class="wrap">' +
    '<span class="eyebrow">' + icon('book', 14) + ' mode d\'emploi</span>' +
    '<h1>Toutes les commandes</h1>' +
    '<p>Chaque commande commence par <code>' + p + '</code>. Les alias marchent exactement pareil : <code>' + p + 's</code> fait la même chose que <code>' + p + 'stick</code>. ' +
    'Majuscules ou minuscules, peu importe.</p>' +
    '<div class="rules">' +
    '<div class="rule">' + icon('message', 16) + '<span><b>Pour un média,</b> réponds au message (photo, vidéo, sticker) avec la commande.</span></div>' +
    '<div class="rule">' + icon('users', 16) + '<span><b>Pour viser quelqu\'un,</b> mentionne-le avec @ ou réponds à un de ses messages.</span></div>' +
    '<div class="rule">' + icon('shield', 16) + '<span><b>Dans un groupe,</b> les commandes de gestion demandent d\'être admin, et souvent que le bot le soit aussi.</span></div>' +
    '</div>' +
    '<div class="tools"><div class="search">' + icon('search', 17) + '<input class="input" id="q" type="search" placeholder="Chercher une commande ou un alias" autocomplete="off"/><kbd>/</kbd></div>' +
    chips + '</div></div></div>' +
    '<div class="wrap"><div class="layout"><aside class="idx">' + idx + '</aside><main>' + sections +
    '<p class="none" id="none">Aucune commande ne correspond. Essaie un autre mot.</p></main></div></div>' +
    footer() + '<script>' + CMDS_JS + '</script></body></html>';
}

const CMDS_JS = String.raw`
(function(){
var q=document.getElementById('q'),cat='all';
var cards=[].slice.call(document.querySelectorAll('.cmd'));
var blocks=[].slice.call(document.querySelectorAll('[data-catblock]'));
var chips=[].slice.call(document.querySelectorAll('.chip'));
function apply(){
  var t=(q.value||'').toLowerCase().trim().replace(/^\|+/,'');
  var shown=0;
  cards.forEach(function(c){
    var ok=(cat==='all'||c.getAttribute('data-cat')===cat)&&(!t||c.getAttribute('data-hay').indexOf(t)!==-1);
    c.style.display=ok?'':'none';if(ok)shown++;
  });
  blocks.forEach(function(b){b.style.display=b.querySelector('.cmd:not([style*="none"])')?'':'none';});
  document.getElementById('none').style.display=shown?'none':'block';
}
q.addEventListener('input',apply);
chips.forEach(function(ch){ch.addEventListener('click',function(){
  cat=ch.getAttribute('data-cat');chips.forEach(function(x){x.classList.toggle('on',x===ch);});apply();
});});
document.addEventListener('keydown',function(e){
  if(e.key==='/'&&document.activeElement!==q){e.preventDefault();q.focus();}
  if(e.key==='Escape'&&document.activeElement===q){q.value='';apply();q.blur();}
});
document.addEventListener('click',function(e){
  var b=e.target.closest&&e.target.closest('.copy');if(!b)return;
  var txt=b.getAttribute('data-copy');
  var done=function(){b.classList.add('ok');setTimeout(function(){b.classList.remove('ok');},1200);};
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(txt).then(done,function(){});
  else{var ta=document.createElement('textarea');ta.value=txt;document.body.appendChild(ta);ta.select();try{document.execCommand('copy');done();}catch(_){}ta.remove();}
});
})();
`;

// ════════════════════════════════════════════════════════════════════════════
// PANNEAU D'ADMINISTRATION (/admin)
// ════════════════════════════════════════════════════════════════════════════

const ADMIN_CSS = String.raw`
.login-screen{min-height:100vh;display:grid;place-items:center;padding:24px;position:relative;overflow:hidden}
.login-screen:before{content:"";position:absolute;inset:0;opacity:.5;pointer-events:none;
  background-image:linear-gradient(var(--line) 1px,transparent 1px),linear-gradient(90deg,var(--line) 1px,transparent 1px);background-size:44px 44px;
  -webkit-mask-image:radial-gradient(circle at 50% 40%,#000 10%,transparent 60%);mask-image:radial-gradient(circle at 50% 40%,#000 10%,transparent 60%)}
.login-card{position:relative;width:100%;max-width:380px;background:var(--panel);border:1px solid var(--line);border-radius:18px;padding:30px 26px;
  display:flex;flex-direction:column;gap:14px;box-shadow:0 40px 90px -40px rgba(0,0,0,.8)}
.login-card img{width:52px;height:52px;border-radius:14px;object-fit:cover;border:1px solid var(--line2)}
.login-card h1{font-size:20px;letter-spacing:-.02em}
.login-card p{color:var(--muted);font-size:14px}
.err{font-size:13px;color:var(--err);min-height:18px}
.app{display:grid;grid-template-columns:236px 1fr;min-height:100vh}
.side{position:sticky;top:0;height:100vh;border-right:1px solid var(--line);background:var(--bg2);display:flex;flex-direction:column;padding:16px 12px;z-index:70}
.side .brand{padding:4px 8px 20px}
.side nav{display:flex;flex-direction:column;gap:2px}
.side nav button{display:flex;align-items:center;gap:11px;height:38px;padding:0 10px;border-radius:8px;border:0;background:none;color:var(--muted);
  font:500 14px var(--sans);cursor:pointer;text-align:left;transition:background .15s,color .15s}
.side nav button:hover{background:var(--panel);color:var(--text)}
.side nav button.on{background:var(--panel2);color:var(--text);box-shadow:inset 2px 0 0 var(--acc)}
.side nav .cnt{margin-left:auto;font:600 11px var(--mono);padding:1px 7px;border-radius:99px;background:var(--err-s);color:var(--err)}
.side nav .cnt.w{background:var(--warn-s);color:var(--warn)}
.side .sfoot{margin-top:auto;padding:12px 8px 4px;border-top:1px solid var(--line);font:12px/1.7 var(--mono);color:var(--dim)}
.side .sfoot a:hover{color:var(--soft)}
.main{min-width:0}
.bar{position:sticky;top:0;z-index:20;height:62px;display:flex;align-items:center;gap:12px;padding:0 28px;border-bottom:1px solid var(--line);
  background:rgba(10,12,15,.85);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}
.bar h1{font-size:17px;font-weight:650;letter-spacing:-.01em}
.bar .right{margin-left:auto;display:flex;gap:8px;align-items:center}
.icon-btn{display:inline-grid;place-items:center;width:34px;height:34px;border-radius:8px;border:1px solid var(--line2);background:none;color:var(--muted);cursor:pointer}
.icon-btn:hover{color:var(--text);background:var(--panel)}
.icon-btn.spin svg{animation:spin .8s linear infinite}
.menu-btn{display:none}
.content{padding:28px;max-width:1320px}
.view{display:none}
.view.on{display:block;animation:fade .2s ease}
@keyframes fade{from{opacity:0;transform:translateY(4px)}}
.sub-h{color:var(--muted);font-size:14px;margin:-6px 0 20px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;margin-bottom:16px}
.kpi{border:1px solid var(--line);border-radius:12px;background:var(--panel);padding:16px 18px;min-width:0}
.kpi .l{display:flex;align-items:center;justify-content:space-between;gap:8px;font:500 12px var(--mono);color:var(--dim)}
.kpi .v{font:650 26px/1.2 var(--sans);letter-spacing:-.02em;margin-top:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kpi .v small{font-size:14px;color:var(--dim);font-weight:500}
.kpi .s{font-size:12.5px;color:var(--muted);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.meter{height:6px;border-radius:99px;background:var(--panel2);overflow:hidden;margin-top:12px}
.meter i{display:block;height:100%;width:0;background:var(--acc);border-radius:inherit;transition:width .5s ease}
.meter i.warn{background:var(--warn)}
.meter i.err{background:var(--err)}
.panel{border:1px solid var(--line);border-radius:12px;background:var(--panel);min-width:0}
.panel-h{display:flex;align-items:center;gap:10px;padding:14px 18px;border-bottom:1px solid var(--line)}
.panel-h h2{font-size:14px;font-weight:600}
.panel-h .r{margin-left:auto;display:flex;gap:8px;align-items:center}
.panel-b{padding:16px 18px}
.cols{display:grid;grid-template-columns:1.25fr 1fr;gap:16px}
.cols + .cols{margin-top:16px}
.alerts{display:flex;flex-direction:column;gap:8px;margin-bottom:16px}
.alert{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:10px;border:1px solid var(--line);font-size:14px}
.alert .aic{flex:none;display:grid}
.alert.crit{border-color:rgba(240,100,111,.35);background:var(--err-s)}
.alert.crit .aic{color:var(--err)}
.alert.warn{border-color:rgba(242,181,74,.3);background:var(--warn-s)}
.alert.warn .aic{color:var(--warn)}
.alert.info{border-color:rgba(108,178,245,.25);background:var(--info-s)}
.alert.info .aic{color:var(--info)}
.alert.ok{border-color:rgba(37,211,102,.25);background:var(--acc-s)}
.alert.ok .aic{color:var(--acc)}
.alert .t{min-width:0}
.alert .t b{font-weight:600}
.alert .t span{color:var(--muted)}
.alert .btn{margin-left:auto;flex:none}
.bars{display:flex;flex-direction:column;gap:11px}
.barrow{display:grid;grid-template-columns:96px 1fr 44px;align-items:center;gap:12px;font-size:13px}
.barrow .n{font-family:var(--mono);color:var(--soft);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.track{height:8px;border-radius:99px;background:var(--panel2);overflow:hidden}
.track i{display:block;height:100%;background:linear-gradient(90deg,var(--acc-d),var(--acc));border-radius:inherit;transition:width .5s ease}
.barrow .c{text-align:right;font-family:var(--mono);color:var(--muted)}
.feed-row{display:flex;align-items:center;gap:12px;padding:11px 0;border-bottom:1px solid var(--line);font-size:13.5px;cursor:pointer}
.feed-row:last-child{border:0}
.feed-row:hover .who{color:var(--acc)}
.feed-row .who{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.feed-row .when{color:var(--dim);font:12px var(--mono);white-space:nowrap}
.avatar{flex:none;width:30px;height:30px;border-radius:8px;display:grid;place-items:center;background:var(--panel2);border:1px solid var(--line2);font:600 12px var(--mono);color:var(--soft)}
.avatar.main{color:var(--acc);border-color:rgba(37,211,102,.35);background:var(--acc-s)}
.toolbar{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:14px}
.chips{display:flex;gap:6px;flex-wrap:wrap}
.chip{height:34px;padding:0 12px;border-radius:8px;border:1px solid var(--line2);background:none;color:var(--muted);font:500 13px var(--sans);cursor:pointer;display:inline-flex;align-items:center;gap:8px}
.chip .c{font:600 11px var(--mono);color:var(--dim)}
.chip:hover{color:var(--text)}
.chip.on{border-color:rgba(37,211,102,.45);color:var(--text);background:var(--acc-s)}
.chip.on .c{color:var(--acc)}
.search{position:relative;flex:1;min-width:220px}
.search svg{position:absolute;left:12px;top:11px;color:var(--dim)}
.search .input{padding-left:38px;height:38px}
select.input{width:auto;height:38px;padding:0 12px;font-size:14px;cursor:pointer}
.tbl-wrap{overflow-x:auto}
.tbl{width:100%;border-collapse:collapse;font-size:13.5px}
.tbl th{text-align:left;font:500 11.5px var(--mono);color:var(--dim);text-transform:uppercase;letter-spacing:.05em;padding:11px 14px;border-bottom:1px solid var(--line);white-space:nowrap}
.tbl td{padding:12px 14px;border-bottom:1px solid var(--line);vertical-align:middle}
.tbl tbody tr{cursor:pointer;transition:background .12s}
.tbl tbody tr:hover{background:var(--panel2)}
.tbl tbody tr:last-child td{border-bottom:0}
.acct{display:flex;align-items:center;gap:10px;min-width:0}
.acct .nm{font-weight:600;white-space:nowrap}
.acct .ph{font:12.5px var(--mono);color:var(--muted)}
.sid{font:12px var(--mono);color:var(--dim)}
.num{font-family:var(--mono);color:var(--soft)}
.muted{color:var(--dim)}
.errline{display:block;font-size:12px;color:var(--err);margin-top:3px;max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.empty{padding:40px 20px;text-align:center;color:var(--dim);font-size:14px}
.kv{display:grid;grid-template-columns:150px 1fr;gap:10px 14px;font-size:14px}
.kv dt{color:var(--dim);font:500 12.5px/1.75 var(--mono)}
.kv dd{color:var(--soft);min-width:0;word-break:break-word}
.kv dd.m{font-family:var(--mono);font-size:13px}
.mainc{display:grid;grid-template-columns:1fr 360px;gap:16px;align-items:start}
.qrbox{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;min-height:300px;padding:20px;border:1px dashed var(--line2);border-radius:12px;background:var(--bg2);text-align:center}
.qrbox img{width:240px;height:240px;padding:10px;background:#fff;border-radius:12px}
.seg{display:grid;grid-template-columns:1fr 1fr;padding:3px;background:var(--bg2);border:1px solid var(--line);border-radius:10px;margin-bottom:14px}
.seg button{height:32px;border:0;border-radius:7px;background:none;color:var(--muted);font:600 13px var(--sans);cursor:pointer}
.seg button.on{background:var(--panel2);color:var(--text);box-shadow:inset 0 0 0 1px var(--line2)}
.code{font:700 26px var(--mono);letter-spacing:6px;text-align:center;color:var(--acc);padding:16px;border-radius:12px;border:1px dashed rgba(37,211,102,.45);background:var(--acc-s)}
.actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:18px}
.hint{font-size:13px;color:var(--dim)}
.big{display:flex;align-items:center;gap:14px;margin-bottom:18px}
.big .ic{width:48px;height:48px;border-radius:14px;display:grid;place-items:center;flex:none}
.big .ic.on{background:var(--acc-s);color:var(--acc);border:1px solid rgba(37,211,102,.35)}
.big .ic.off{background:var(--err-s);color:var(--err);border:1px solid rgba(240,100,111,.3)}
.big .ic.wait{background:var(--warn-s);color:var(--warn);border:1px solid rgba(242,181,74,.3)}
.big h3{font-size:18px;letter-spacing:-.01em}
.big p{color:var(--muted);font-size:14px}
.sys{display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:16px}
.drawer-bg{position:fixed;inset:0;background:rgba(0,0,0,.55);opacity:0;pointer-events:none;transition:opacity .2s;z-index:60}
.drawer-bg.on{opacity:1;pointer-events:auto}
.drawer{position:fixed;top:0;right:0;bottom:0;width:min(460px,100%);background:var(--bg2);border-left:1px solid var(--line);transform:translateX(100%);
  transition:transform .25s ease;z-index:61;display:flex;flex-direction:column}
.drawer.on{transform:none}
.drawer-h{display:flex;align-items:center;gap:12px;padding:16px 20px;border-bottom:1px solid var(--line)}
.drawer-h .t{min-width:0;flex:1}
.drawer-h .t b{display:block;font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.drawer-b{padding:20px;overflow:auto;flex:1;display:flex;flex-direction:column;gap:22px}
.drawer-f{padding:14px 20px;border-top:1px solid var(--line);display:flex;gap:8px;flex-wrap:wrap}
.lbl{font:500 11px var(--mono);color:var(--dim);text-transform:uppercase;letter-spacing:.07em;margin-bottom:10px}
.copy-in{display:inline-flex;align-items:center;gap:6px;cursor:pointer}
.copy-in:hover{color:var(--acc)}
.modal-bg{position:fixed;inset:0;background:rgba(0,0,0,.6);display:none;place-items:center;z-index:80;padding:20px}
.modal-bg.on{display:grid}
.modal{width:100%;max-width:430px;background:var(--panel);border:1px solid var(--line2);border-radius:16px;padding:24px;animation:fade .15s ease}
.modal h3{font-size:17px;margin-bottom:8px;letter-spacing:-.01em}
.modal p{color:var(--muted);font-size:14px}
.modal .act{display:flex;justify-content:flex-end;gap:8px;margin-top:22px}
.toasts{position:fixed;bottom:20px;right:20px;display:flex;flex-direction:column;gap:8px;z-index:90;max-width:min(380px,calc(100% - 40px))}
.toast{display:flex;gap:10px;align-items:flex-start;padding:12px 14px;border-radius:10px;background:var(--panel2);border:1px solid var(--line2);font-size:13.5px;
  box-shadow:0 12px 32px rgba(0,0,0,.45);animation:fade .2s ease}
.toast svg{flex:none;margin-top:1px}
.toast.ok svg{color:var(--acc)}
.toast.err{border-color:rgba(240,100,111,.4)}
.toast.err svg{color:var(--err)}
@media(max-width:1000px){.cols,.mainc{grid-template-columns:1fr}}
@media(max-width:860px){
  .app{grid-template-columns:1fr}
  .side{position:fixed;left:0;top:0;width:250px;transform:translateX(-100%);transition:transform .2s ease;box-shadow:20px 0 60px rgba(0,0,0,.5)}
  .side.on{transform:none}
  .menu-btn{display:inline-grid}
  .content{padding:18px}
  .bar{padding:0 14px}
  .kv{grid-template-columns:120px 1fr}
}
`;

function adminPage() {
  const name = esc(bot.name);
  const navItem = (view, ic, label, cnt) => '<button data-view="' + view + '">' + icon(ic, 17) + '<span>' + label + '</span>' +
    (cnt ? '<span class="cnt" id="' + cnt + '" hidden></span>' : '') + '</button>';
  const cfg = {
    prefix: P,
    commands: commandList().map(c => ({ name: c.name, aliases: c.aliases, category: c.category })),
    cats: Object.fromEntries(Object.entries(CATS).map(([k, v]) => [k, v.label])),
    icons: {
      check: ICONS.check, alert: ICONS.alert, info: ICONS.info, x: ICONS.x, power: ICONS.power, qr: ICONS.qr, users: ICONS.users,
      copy: ICONS.copy, trash: ICONS.trash, phone: ICONS.phone, activity: ICONS.activity, arrow: ICONS.arrow,
    },
  };

  return head(bot.name + ' · Admin', ADMIN_CSS) + '<body>' +

    '<div id="login-screen" class="login-screen"><div class="login-card">' +
    '<img src="/logo" alt=""/><div><h1>' + name + ' · admin</h1><p>Accès réservé. Le mot de passe est la variable <code>ADMIN_SECRET</code> du serveur.</p></div>' +
    '<input class="input" type="password" id="secret" placeholder="ADMIN_SECRET" autocomplete="current-password"/>' +
    '<button class="btn btn-primary btn-block" id="login-btn">Entrer</button>' +
    '<p class="err" id="login-err"></p></div></div>' +

    '<div id="app" class="app" hidden>' +
    '<aside class="side" id="side"><a class="brand" href="/admin"><img src="/logo" alt=""/><span>' + name + ' <small>admin</small></span></a>' +
    '<nav id="nav">' +
    navItem('overview', 'grid', 'Vue d\'ensemble', 'n-alerts') +
    navItem('main', 'phone', 'Numéro du bot', 'n-main') +
    navItem('sessions', 'users', 'Sessions', 'n-sessions') +
    navItem('commands', 'terminal', 'Commandes') +
    navItem('system', 'server', 'Système') +
    '</nav><div class="sfoot"><div>v' + esc(bot.version) + ' · préfixe ' + esc(P) + '</div>' +
    '<div><a href="/" target="_blank" rel="noopener">site public</a> · <a href="/commandes" target="_blank" rel="noopener">commandes</a></div></div></aside>' +

    '<div class="main"><header class="bar">' +
    '<button class="icon-btn menu-btn" id="menu-btn" title="Menu">' + icon('menu', 17) + '</button>' +
    '<h1 id="view-title">Vue d\'ensemble</h1>' +
    '<div class="right"><span class="pill hide-sm" id="sync"><span class="dot" id="sync-dot"></span><span id="sync-t">…</span></span>' +
    '<button class="btn btn-ghost btn-sm hide-sm" id="auto-btn" title="Actualisation automatique toutes les 15 s">Auto : oui</button>' +
    '<button class="icon-btn" id="refresh-btn" title="Actualiser (R)">' + icon('refresh', 16) + '</button>' +
    '<button class="icon-btn" id="logout-btn" title="Se déconnecter">' + icon('logout', 16) + '</button></div></header>' +

    '<div class="content">' +

    // Vue d'ensemble
    '<section class="view" id="v-overview"><div class="alerts" id="alerts"></div><div class="kpis" id="kpis"></div>' +
    '<div class="cols"><div class="panel"><div class="panel-h"><h2>Commandes les plus utilisées</h2><div class="r"><button class="btn btn-ghost btn-sm" data-go="commands">Tout voir</button></div></div>' +
    '<div class="panel-b"><div class="bars" id="top-cmds"></div></div></div>' +
    '<div class="panel"><div class="panel-h"><h2>Activité récente</h2><div class="r"><button class="btn btn-ghost btn-sm" data-go="sessions">Sessions</button></div></div>' +
    '<div class="panel-b" id="feed"></div></div></div></section>' +

    // Numéro du bot
    '<section class="view" id="v-main"><p class="sub-h">Le compte WhatsApp qui sert de bot. S\'il tombe, plus personne ne peut lui écrire.</p>' +
    '<div class="mainc"><div class="panel"><div class="panel-b"><div class="big" id="main-big"></div><dl class="kv" id="main-kv"></dl>' +
    '<div class="actions" id="main-actions"></div></div></div>' +
    '<div class="panel"><div class="panel-h"><h2>Relier le numéro</h2></div><div class="panel-b" id="main-link"></div></div></div></section>' +

    // Sessions
    '<section class="view" id="v-sessions"><div class="toolbar"><div class="chips" id="chips"></div></div>' +
    '<div class="toolbar"><div class="search">' + icon('search', 16) + '<input class="input" id="q" type="search" placeholder="Nom, numéro ou identifiant  ( / )" autocomplete="off"/></div>' +
    '<select class="input" id="sort"><option value="activity">Activité récente</option><option value="commands">Plus de commandes</option>' +
    '<option value="created">Plus récentes</option><option value="status">Statut</option></select></div>' +
    '<div class="panel"><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Compte</th><th>Statut</th><th class="hide-sm">Session</th>' +
    '<th>Commandes</th><th class="hide-sm">Dernière activité</th></tr></thead><tbody id="tbody"></tbody></table></div></div></section>' +

    // Commandes
    '<section class="view" id="v-commands"><div class="kpis" id="load-kpis"></div>' +
    '<div class="panel"><div class="panel-h"><h2>Utilisation par commande</h2><div class="r"><span class="hint">toutes sessions confondues</span></div></div>' +
    '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Commande</th><th>Catégorie</th><th class="hide-sm">Alias</th><th style="width:40%">Utilisations</th></tr></thead>' +
    '<tbody id="cmd-tbody"></tbody></table></div></div></section>' +

    // Système
    '<section class="view" id="v-system"><div class="sys" id="sys"></div></section>' +

    '</div></div></div>' +

    // Tiroir de détail, modale, toasts
    '<div class="drawer-bg" id="drawer-bg"></div><aside class="drawer" id="drawer" aria-hidden="true"></aside>' +
    '<div class="modal-bg" id="modal-bg"><div class="modal" role="dialog" aria-modal="true"><h3 id="m-title"></h3><p id="m-text"></p>' +
    '<div class="act"><button class="btn btn-ghost" id="m-cancel">Annuler</button><button class="btn btn-primary" id="m-ok">OK</button></div></div></div>' +
    '<div class="toasts" id="toasts"></div>' +

    cfgScript(cfg) + '<script>' + ADMIN_JS + '</script></body></html>';
}

const ADMIN_JS = String.raw`
(function(){
var C=window.__CFG, KEY='prad_admin_secret', REFRESH_MS=15000;
var S={secret:sessionStorage.getItem(KEY)||'',sessions:[],sys:null,main:null,view:'overview',filter:'all',q:'',sort:'activity',
  auto:true,last:0,loading:false,drawer:null,linkTab:'qr',pairCode:null,ticker:null,mainPoll:0,failed:false};
var TITLES={overview:'Vue d\'ensemble',main:'Numéro du bot',sessions:'Sessions',commands:'Commandes',system:'Système'};
var SL={connected:['en ligne','acc'],qr:['attend un scan','warn'],pairing:['attend le code','warn'],connecting:['connexion…','info'],
  reconnecting:['reconnexion…','info'],init:['démarrage','info'],idle:['en veille',''],stopped:['arrêtée',''],disabled:['désactivée',''],
  offline:['hors ligne',''],logged_out:['déconnectée','err'],error:['erreur','err'],conflict:['conflit 440','err']};
var ERR={error:1,conflict:1,logged_out:1};
var DAY=864e5;

function $(id){return document.getElementById(id);}
function esc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');}
function ic(n,s){s=s||16;return '<svg viewBox="0 0 24 24" width="'+s+'" height="'+s+'" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(C.icons[n]||'')+'</svg>';}
function tag(st){var x=SL[st]||[st||'?',''];return '<span class="tag '+x[1]+'">'+esc(x[0])+'</span>';}
function ts(d){if(!d)return 0;var t=typeof d==='number'?d:Date.parse(d);return isNaN(t)?0:t;}
function ago(d){
  var t=ts(d);if(!t)return '—';
  var s=Math.max(0,Math.round((Date.now()-t)/1000));
  if(s<45)return 'à l\'instant';
  if(s<3600)return 'il y a '+Math.round(s/60)+' min';
  if(s<86400)return 'il y a '+Math.round(s/3600)+' h';
  if(s<30*86400)return 'il y a '+Math.round(s/86400)+' j';
  return new Date(t).toLocaleDateString('fr-FR');
}
function full(d){var t=ts(d);return t?new Date(t).toLocaleString('fr-FR'):'—';}
function dur(sec){
  sec=Math.max(0,Math.round(sec||0));
  var d=Math.floor(sec/86400),h=Math.floor(sec%86400/3600),m=Math.floor(sec%3600/60);
  if(d)return d+' j '+h+' h';if(h)return h+' h '+m+' min';return m+' min';
}
function n(x){return (x||0).toLocaleString('fr-FR');}
function pct(a,b){return b>0?Math.min(100,Math.round(a*100/b)):0;}
function lvl(p,w,e){return p>=e?'err':p>=w?'warn':'';}
function meter(p,cls){return '<div class="meter"><i class="'+(cls||'')+'" style="width:'+p+'%"></i></div>';}
function initials(s){
  var t=(s.pushName||'').trim();
  if(t)return esc(t.split(/\s+/).slice(0,2).map(function(w){return w.charAt(0);}).join('').toUpperCase());
  return s.type==='main'?'BOT':(s.phone?esc(String(s.phone).slice(-2)):'?');
}
function label(s){return s.pushName||(s.phone?'+'+s.phone:(s.type==='main'?'Numéro du bot':'Session sans numéro'));}

// ── Toasts & modale ─────────────────────────────────────────────────────────
function toast(msg,kind){
  var el=document.createElement('div');el.className='toast '+(kind||'');
  el.innerHTML=ic(kind==='err'?'alert':'check',16)+'<span>'+esc(msg)+'</span>';
  $('toasts').appendChild(el);setTimeout(function(){el.remove();},4200);
}
function ask(title,text,okLabel,danger){
  return new Promise(function(res){
    $('m-title').textContent=title;$('m-text').textContent=text;
    var ok=$('m-ok');ok.textContent=okLabel||'Confirmer';ok.className='btn '+(danger?'btn-danger solid':'btn-primary');
    $('modal-bg').classList.add('on');ok.focus();
    function close(v){$('modal-bg').classList.remove('on');ok.onclick=null;$('m-cancel').onclick=null;document.removeEventListener('keydown',kd);res(v);}
    function kd(e){if(e.key==='Escape')close(false);}
    ok.onclick=function(){close(true);};$('m-cancel').onclick=function(){close(false);};
    document.addEventListener('keydown',kd);
  });
}

// ── API ─────────────────────────────────────────────────────────────────────
async function api(method,url,body){
  var r;
  try{r=await fetch(url,{method:method,headers:{'Content-Type':'application/json','x-admin-secret':S.secret},body:body?JSON.stringify(body):undefined,cache:'no-store'});}
  catch(e){return {ok:false,status:0,data:{error:'Le serveur ne répond pas.'}};}
  var d={};try{d=await r.json();}catch(e){}
  return {ok:r.ok,status:r.status,data:d};
}
function authFail(r){
  if(r.status===401){logout('Mot de passe refusé. Reconnecte-toi.');return true;}
  if(r.status===429||r.status===503){logout(r.data.error||'Accès bloqué.');return true;}
  return false;
}

// ── Connexion ───────────────────────────────────────────────────────────────
async function login(){
  var k=$('secret').value.trim();if(!k)return;
  var b=$('login-btn');b.disabled=true;$('login-err').textContent='';
  S.secret=k;
  var r=await api('GET','/admin/api/system');
  b.disabled=false;
  if(!r.ok){S.secret='';$('login-err').textContent=r.data.error||(r.status?'Accès refusé':'Le serveur ne répond pas.');return;}
  sessionStorage.setItem(KEY,k);S.sys=r.data;enter();
}
function enter(){
  $('login-screen').hidden=true;$('app').hidden=false;
  go((location.hash||'').slice(1)||'overview');
  refresh();
  if(S.ticker)clearInterval(S.ticker);
  S.ticker=setInterval(tick,1000);
}
function logout(msg){
  sessionStorage.removeItem(KEY);S.secret='';
  if(S.ticker){clearInterval(S.ticker);S.ticker=null;}
  closeDrawer();
  $('app').hidden=true;$('login-screen').hidden=false;
  $('login-err').textContent=msg||'';$('secret').value='';$('secret').focus();
}

// ── Données ─────────────────────────────────────────────────────────────────
async function refresh(){
  if(S.loading||!S.secret)return;
  S.loading=true;$('refresh-btn').classList.add('spin');
  var res=await Promise.all([api('GET','/admin/api/sessions'),api('GET','/admin/api/system'),api('GET','/admin/api/main/status')]);
  S.loading=false;$('refresh-btn').classList.remove('spin');
  for(var i=0;i<res.length;i++)if(authFail(res[i]))return;
  S.failed=!res.every(function(r){return r.ok;});
  if(res[0].ok)S.sessions=res[0].data.sessions||[];
  if(res[1].ok)S.sys=res[1].data;
  if(res[2].ok)S.main=res[2].data;
  S.last=Date.now();
  render();
}
async function refreshMain(){
  var r=await api('GET','/admin/api/main/status');
  if(authFail(r))return;
  if(r.ok){
    var was=S.main&&S.main.connected;S.main=r.data;
    if(!was&&r.data.connected){toast('Le numéro du bot est connecté.','ok');S.pairCode=null;refresh();return;}
    renderMain();renderNav();
  }
}
function tick(){
  var age=S.last?Math.round((Date.now()-S.last)/1000):null;
  $('sync-dot').className='dot '+(S.failed?'off':(age!==null&&age<40?'on':'warn'));
  $('sync-t').textContent=age===null?'…':(S.failed?'erreur de synchro':(age<5?'à jour':'il y a '+age+' s'));
  if(document.hidden)return;
  if(S.auto&&Date.now()-S.last>=REFRESH_MS)refresh();
  else if(S.view==='main'&&S.main&&!S.main.connected&&Date.now()-S.mainPoll>=3000){S.mainPoll=Date.now();refreshMain();}
}

// ── Dérivés ─────────────────────────────────────────────────────────────────
function users(){return S.sessions.filter(function(s){return s.type==='user';});}
function isErr(s){return !!ERR[s.status];}
function isStale(s){
  if(s.type!=='user'||s.connected)return false;
  var t=ts(s.lastSeen)||ts(s.createdAt);
  return !!t&&Date.now()-t>30*DAY;
}
function aliasMap(){var m={};C.commands.forEach(function(c){m[c.name]=c.name;c.aliases.forEach(function(a){m[a]=c.name;});});return m;}
function usage(){
  var am=aliasMap(),u={},total=0;
  S.sessions.forEach(function(s){
    var by=(s.stats&&s.stats.commandsByName)||{};
    Object.keys(by).forEach(function(k){var name=am[k]||k;u[name]=(u[name]||0)+(by[k]||0);total+=by[k]||0;});
  });
  return {by:u,total:total};
}
function alerts(){
  var a=[],sys=S.sys||{},m=S.main,us=users();
  if(m&&!m.connected){
    var why=m.status==='qr'||m.status==='pairing'?'Il attend d\'être relié.':(m.lastError||(SL[m.status]?'Statut : '+SL[m.status][0]+'.':''));
    a.push(['crit','power','Le numéro du bot est déconnecté.',why,'Le relier','main']);
  }
  if(sys.db===false)a.push(['crit','alert','MongoDB ne répond pas.','Les sessions et les stats ne sont plus sauvegardées.',null,null]);
  if(sys.memory){
    var p=pct(sys.memory.rssMb,sys.memory.limitMb);
    if(p>=80)a.push([p>=90?'crit':'warn','activity','Mémoire à '+p+' %.',sys.memory.rssMb+' Mo sur '+sys.memory.limitMb+'. Au-delà, l\'hébergeur redémarre le bot.','Détails','system']);
  }
  if(sys.adminSecret&&sys.adminSecret!=='ok')a.push(['warn','alert','ADMIN_SECRET trop faible.','Mets au moins 16 caractères dans les variables d\'environnement.','Détails','system']);
  if(sys.runner&&sys.runner.limits&&sys.runner.queued>=Math.max(1,Math.round(sys.runner.limits.maxQueue/2)))
    a.push(['warn','activity',sys.runner.queued+' commandes en attente.','La file se remplit : les utilisateurs attendent leurs réponses.','Voir','commands']);
  var errs=us.filter(isErr);
  if(errs.length)a.push(['warn','alert',errs.length+' session'+(errs.length>1?'s':'')+' en erreur.','Déconnectées depuis le téléphone ou en conflit.','Voir','sessions:error']);
  if(sys.maxUserSessions&&us.length>=Math.ceil(sys.maxUserSessions*.8))
    a.push(['warn','users','Bientôt plus de place : '+us.length+' / '+sys.maxUserSessions+' sessions.','Les nouvelles connexions seront refusées une fois la limite atteinte.','Faire le ménage','sessions:stale']);
  var stale=us.filter(isStale);
  if(stale.length)a.push(['info','info',stale.length+' session'+(stale.length>1?'s':'')+' sans activité depuis 30 jours.','Tu peux les supprimer pour libérer de la place.','Voir','sessions:stale']);
  return a;
}

// ── Rendu ───────────────────────────────────────────────────────────────────
function render(){renderNav();renderOverview();renderMain();renderSessions();renderCommands();renderSystem();if(S.drawer)renderDrawer();}

function badge(id,count,warn){var el=$(id);if(!el)return;el.hidden=!count;el.textContent=count;el.className='cnt'+(warn?' w':'');}
function renderNav(){
  var al=alerts(),crit=al.filter(function(x){return x[0]==='crit';}).length;
  badge('n-alerts',al.filter(function(x){return x[0]!=='info';}).length,!crit);
  badge('n-main',S.main&&!S.main.connected?'!':0,false);
  badge('n-sessions',users().filter(isErr).length,true);
}

function renderOverview(){
  var al=alerts(),sys=S.sys||{},m=S.main||{},us=users();
  $('alerts').innerHTML=(al.length?al:[['ok','check','Tout va bien.','Rien à signaler pour le moment.',null,null]]).map(function(x){
    return '<div class="alert '+x[0]+'"><span class="aic">'+ic(x[1],18)+'</span><div class="t"><b>'+esc(x[2])+'</b> <span>'+esc(x[3]||'')+'</span></div>'+
      (x[4]?'<button class="btn btn-ghost btn-sm" data-go="'+x[5]+'">'+esc(x[4])+'</button>':'')+'</div>';
  }).join('');

  var conn=us.filter(function(s){return s.connected;}).length,max=sys.maxUserSessions||0;
  var u=usage(),mem=sys.memory||{},mp=pct(mem.rssMb,mem.limitMb),rn=sys.runner||{},lim=rn.limits||{};
  var k=[];
  k.push('<div class="kpi"><div class="l">numéro du bot <span class="dot '+(m.connected?'on':'off')+'"></span></div>'+
    '<div class="v">'+(m.connected?'En ligne':esc((SL[m.status]||[m.status||'—'])[0]))+'</div><div class="s">'+(m.phone?'+'+esc(m.phone):'aucun numéro relié')+'</div></div>');
  k.push('<div class="kpi"><div class="l">sessions perso</div><div class="v">'+conn+' <small>/ '+us.length+' connectées</small></div>'+
    '<div class="s">'+us.length+' sur '+(max||'?')+' places</div>'+meter(pct(us.length,max),lvl(pct(us.length,max),80,100))+'</div>');
  k.push('<div class="kpi"><div class="l">commandes traitées</div><div class="v">'+n(u.total)+'</div><div class="s">toutes sessions, depuis leur création</div></div>');
  k.push('<div class="kpi"><div class="l">mémoire</div><div class="v">'+(mem.rssMb||0)+' <small>Mo</small></div>'+
    '<div class="s">'+mp+' % de '+(mem.limitMb||'?')+' Mo</div>'+meter(mp,lvl(mp,70,85))+'</div>');
  k.push('<div class="kpi"><div class="l">charge</div><div class="v">'+(rn.running||0)+' <small>/ '+(lim.global||'?')+' en cours</small></div>'+
    '<div class="s">'+(rn.queued||0)+' en file d\'attente</div>'+meter(pct(rn.running,lim.global),lvl(pct(rn.running,lim.global),75,100))+'</div>');
  k.push('<div class="kpi"><div class="l">en ligne depuis</div><div class="v">'+dur(sys.uptime)+'</div><div class="s">dernier redémarrage du serveur</div></div>');
  $('kpis').innerHTML=k.join('');

  var top=Object.keys(u.by).map(function(x){return [x,u.by[x]];}).sort(function(a,b){return b[1]-a[1];}).slice(0,8);
  var mx=top.length?top[0][1]:1;
  $('top-cmds').innerHTML=top.length?top.map(function(t){
    return '<div class="barrow"><span class="n">'+esc(C.prefix+t[0])+'</span><div class="track"><i style="width:'+pct(t[1],mx)+'%"></i></div><span class="c">'+n(t[1])+'</span></div>';
  }).join(''):'<div class="empty">Aucune commande enregistrée pour l\'instant.</div>';

  var recent=S.sessions.filter(function(s){return ts(s.lastSeen);}).sort(function(a,b){return ts(b.lastSeen)-ts(a.lastSeen);}).slice(0,7);
  $('feed').innerHTML=recent.length?recent.map(function(s){
    var last=s.stats&&s.stats.lastCommand?' · '+esc(C.prefix+s.stats.lastCommand):'';
    return '<div class="feed-row" data-open="'+esc(s.sessionId)+'"><span class="avatar'+(s.type==='main'?' main':'')+'">'+initials(s)+'</span>'+
      '<span class="who">'+esc(label(s))+'<span class="muted">'+last+'</span></span>'+tag(s.status)+'<span class="when">'+ago(s.lastSeen)+'</span></div>';
  }).join(''):'<div class="empty">Pas encore d\'activité.</div>';
}

function renderMain(){
  var m=S.main;
  if(!m){$('main-big').innerHTML='<div class="hint">Chargement…</div>';return;}
  var waiting=m.status==='qr'||m.status==='pairing';
  var cls=m.connected?'on':(waiting?'wait':'off');
  var title=m.connected?'Le bot est en ligne':(waiting?'En attente de liaison':'Le bot est déconnecté');
  var sub=m.connected?'Tout fonctionne. Les messages envoyés à son numéro reçoivent une réponse.':
    (waiting?'Scanne le QR ou entre le code depuis le téléphone du bot.':'Personne ne peut lui écrire tant qu\'il n\'est pas relié.');
  $('main-big').innerHTML='<div class="ic '+cls+'">'+ic(m.connected?'check':(waiting?'qr':'power'),22)+'</div><div><h3>'+title+'</h3><p>'+sub+'</p></div>';
  var kv='<dt>statut</dt><dd>'+tag(m.status)+'</dd>'+
    '<dt>numéro</dt><dd class="m">'+(m.phone?'+'+esc(m.phone):'—')+'</dd>'+
    '<dt>session</dt><dd class="m">'+esc(m.sessionId||'—')+'</dd>';
  if(m.lastError)kv+='<dt>dernière erreur</dt><dd style="color:var(--err)">'+esc(m.lastError)+'</dd>';
  if(m.nextRetryAt)kv+='<dt>prochain essai</dt><dd>'+new Date(m.nextRetryAt).toLocaleTimeString('fr-FR')+'</dd>';
  $('main-kv').innerHTML=kv;
  var act='';
  if(!m.connected&&!waiting)act+='<button class="btn btn-primary btn-sm" id="main-wake">'+ic('qr',15)+'Afficher un QR</button>';
  act+='<button class="btn btn-danger btn-sm" id="main-reset">'+ic('trash',15)+'Réinitialiser la session</button>';
  $('main-actions').innerHTML=act;
  bind('main-wake',mainWake);bind('main-reset',mainReset);

  var link;
  if(m.connected){
    link='<div class="qrbox"><div class="big" style="margin:0;flex-direction:column"><div class="ic on">'+ic('check',22)+'</div>'+
      '<div><h3>Déjà relié</h3><p>Pour changer de numéro, réinitialise la session, puis scanne avec le nouveau téléphone.</p></div></div></div>';
  }else{
    var qr=S.linkTab==='qr';
    link='<div class="seg"><button class="'+(qr?'on':'')+'" data-tab="qr">QR code</button><button class="'+(qr?'':'on')+'" data-tab="pair">Code</button></div>';
    if(qr){
      link+=m.qr?'<div class="qrbox"><img src="'+esc(m.qr)+'" alt="QR"/><p class="hint">WhatsApp du bot, Appareils connectés, Connecter un appareil.</p></div>':
        '<div class="qrbox"><p class="hint">'+(waiting?'QR en préparation…':'Pas de QR pour l\'instant.')+'</p>'+
        (waiting?'':'<button class="btn btn-primary btn-sm" id="main-wake2">Afficher un QR</button>')+'</div>';
    }else{
      var code=m.pairingCode||S.pairCode;
      link+=code?'<div class="code">'+esc(String(code).match(/.{1,4}/g).join('-'))+'</div><p class="hint" style="margin-top:12px">Appareils connectés, Connecter avec le numéro de téléphone, puis tape ce code.</p>':
        '<p class="hint" style="margin-bottom:10px">Numéro du bot avec l\'indicatif, sans + ni espaces.</p>'+
        '<input class="input mono" id="main-phone" inputmode="numeric" placeholder="237612345678"/>'+
        '<button class="btn btn-primary btn-block" id="main-pair" style="margin-top:10px">Recevoir le code</button>';
    }
  }
  var keep=$('main-phone')?$('main-phone').value:'';
  $('main-link').innerHTML=link;
  if($('main-phone'))$('main-phone').value=keep;
  bind('main-wake2',mainWake);bind('main-pair',mainPair);
}

function counts(){
  var us=S.sessions;
  return {all:us.length,connected:us.filter(function(s){return s.connected;}).length,
    active:us.filter(function(s){return s.active&&s.type==='user';}).length,disabled:us.filter(function(s){return !s.active;}).length,
    error:us.filter(isErr).length,stale:us.filter(isStale).length};
}
var FILTERS=[['all','Toutes'],['connected','Connectées'],['active','Actives'],['disabled','Désactivées'],['error','En erreur'],['stale','Inactives 30 j']];
function pass(s){
  switch(S.filter){
    case 'connected':return s.connected;
    case 'active':return s.active&&s.type==='user';
    case 'disabled':return !s.active;
    case 'error':return isErr(s);
    case 'stale':return isStale(s);
  }
  return true;
}
function renderSessions(){
  var c=counts();
  $('chips').innerHTML=FILTERS.map(function(f){
    return '<button class="chip'+(S.filter===f[0]?' on':'')+'" data-filter="'+f[0]+'">'+f[1]+' <span class="c">'+c[f[0]]+'</span></button>';
  }).join('');
  var q=S.q.toLowerCase().trim();
  var list=S.sessions.filter(pass).filter(function(s){
    return !q||[s.sessionId,s.phone,s.pushName,s.type,s.status].join(' ').toLowerCase().indexOf(q)!==-1;
  });
  var rank={connected:0,qr:1,pairing:1,connecting:2,reconnecting:2,init:2,error:3,conflict:3,logged_out:3};
  list.sort(function(a,b){
    if(a.type!==b.type)return a.type==='main'?-1:1;
    if(S.sort==='commands')return (b.stats.commandCount||0)-(a.stats.commandCount||0);
    if(S.sort==='created')return ts(b.createdAt)-ts(a.createdAt);
    if(S.sort==='status')return (rank[a.status]==null?9:rank[a.status])-(rank[b.status]==null?9:rank[b.status]);
    return ts(b.lastSeen)-ts(a.lastSeen);
  });
  $('tbody').innerHTML=list.length?list.map(function(s){
    var cmd=(s.stats&&s.stats.commandCount)||0;
    return '<tr data-open="'+esc(s.sessionId)+'"><td><div class="acct"><span class="avatar'+(s.type==='main'?' main':'')+'">'+initials(s)+'</span>'+
      '<div style="min-width:0"><div class="nm">'+esc(label(s))+(s.type==='main'?' <span class="tag acc">bot</span>':'')+'</div>'+
      '<div class="ph">'+(s.phone&&s.pushName?'+'+esc(s.phone):(s.registered?'':'jamais relié'))+'</div></div></div></td>'+
      '<td>'+tag(s.status)+(s.active?'':' <span class="tag">off</span>')+(s.lastError&&!s.connected?'<span class="errline" title="'+esc(s.lastError)+'">'+esc(s.lastError)+'</span>':'')+'</td>'+
      '<td class="hide-sm"><span class="sid">'+esc(s.sessionId)+'</span></td>'+
      '<td><span class="num">'+n(cmd)+'</span>'+(s.stats&&s.stats.lastCommand?' <span class="muted">· '+esc(C.prefix+s.stats.lastCommand)+'</span>':'')+'</td>'+
      '<td class="hide-sm" title="'+esc(full(s.lastSeen))+'">'+ago(s.lastSeen)+'</td></tr>';
  }).join(''):'<tr><td colspan="5"><div class="empty">Aucune session ne correspond.</div></td></tr>';
}

function renderCommands(){
  var sys=S.sys||{},rn=sys.runner||{},lim=rn.limits||{};
  var gp=pct(rn.running,lim.global),hp=pct(rn.heavyRunning,lim.heavy),qp=pct(rn.queued,lim.maxQueue);
  $('load-kpis').innerHTML=
    '<div class="kpi"><div class="l">en cours</div><div class="v">'+(rn.running||0)+' <small>/ '+(lim.global||'?')+'</small></div><div class="s">commandes exécutées en parallèle</div>'+meter(gp,lvl(gp,75,100))+'</div>'+
    '<div class="kpi"><div class="l">médias en cours</div><div class="v">'+(rn.heavyRunning||0)+' <small>/ '+(lim.heavy||'?')+'</small></div><div class="s">commandes lourdes (stickers, téléchargements)</div>'+meter(hp,lvl(hp,100,101))+'</div>'+
    '<div class="kpi"><div class="l">file d\'attente</div><div class="v">'+(rn.queued||0)+' <small>/ '+(lim.maxQueue||'?')+'</small></div><div class="s">au-delà, les commandes sont refusées</div>'+meter(qp,lvl(qp,50,80))+'</div>'+
    '<div class="kpi"><div class="l">délais max</div><div class="v">'+Math.round((lim.timeoutMs||0)/1000)+' <small>s</small></div><div class="s">'+Math.round((lim.heavyTimeout||0)/1000)+' s pour les médias, '+(lim.perSession||'?')+' à la fois par session</div></div>';
  var u=usage(),mx=1;
  Object.keys(u.by).forEach(function(k){if(u.by[k]>mx)mx=u.by[k];});
  var rows=C.commands.slice().sort(function(a,b){return (u.by[b.name]||0)-(u.by[a.name]||0)||a.name.localeCompare(b.name);});
  $('cmd-tbody').innerHTML=rows.map(function(c){
    var v=u.by[c.name]||0;
    return '<tr style="cursor:default"><td><span class="num" style="color:var(--text)">'+esc(C.prefix+c.name)+'</span></td>'+
      '<td><span class="tag">'+esc(C.cats[c.category]||c.category)+'</span></td>'+
      '<td class="hide-sm"><span class="muted" style="font-family:var(--mono);font-size:12.5px">'+esc(c.aliases.join(', ')||'—')+'</span></td>'+
      '<td><div class="barrow" style="grid-template-columns:1fr 56px"><div class="track"><i style="width:'+(v?Math.max(2,pct(v,mx)):0)+'%"></i></div><span class="c">'+n(v)+'</span></div></td></tr>';
  }).join('');
}

function renderSystem(){
  var s=S.sys;if(!s){$('sys').innerHTML='<div class="empty">Chargement…</div>';return;}
  var mem=s.memory||{},mp=pct(mem.rssMb,mem.limitMb),hp=pct(mem.heapUsedMb,mem.heapTotalMb),lim=(s.runner||{}).limits||{},rl=s.rateLimit||{};
  var sec={ok:['solide','acc'],faible:['trop faible','warn'],absent:['absent','err']}[s.adminSecret]||[s.adminSecret,''];
  $('sys').innerHTML=
    '<div class="panel"><div class="panel-h"><h2>Serveur</h2></div><div class="panel-b"><dl class="kv">'+
      '<dt>version</dt><dd class="m">'+esc(s.bot.name)+' v'+esc(s.bot.version)+'</dd>'+
      '<dt>node</dt><dd class="m">'+esc(s.node)+'</dd>'+
      '<dt>plateforme</dt><dd class="m">'+esc(s.platform)+'</dd>'+
      '<dt>en ligne depuis</dt><dd>'+dur(s.uptime)+' <span class="muted">('+full(Date.now()-s.uptime*1000)+')</span></dd>'+
      '<dt>base de données</dt><dd>'+(s.db?'<span class="tag acc">connectée</span>':'<span class="tag err">injoignable</span>')+'</dd>'+
    '</dl></div></div>'+
    '<div class="panel"><div class="panel-h"><h2>Mémoire</h2><div class="r"><span class="hint">limite '+mem.limitMb+' Mo</span></div></div><div class="panel-b">'+
      '<dl class="kv"><dt>totale (rss)</dt><dd>'+mem.rssMb+' Mo · '+mp+' %</dd></dl>'+meter(mp,lvl(mp,70,85))+
      '<dl class="kv" style="margin-top:16px"><dt>tas JS</dt><dd>'+mem.heapUsedMb+' / '+mem.heapTotalMb+' Mo</dd></dl>'+meter(hp)+
      '<p class="hint" style="margin-top:14px">Si la mémoire totale dépasse la limite, l\'hébergeur redémarre le bot. Chaque session reliée en consomme un peu.</p>'+
    '</div></div>'+
    '<div class="panel"><div class="panel-h"><h2>Sécurité</h2></div><div class="panel-b"><dl class="kv">'+
      '<dt>ADMIN_SECRET</dt><dd><span class="tag '+sec[1]+'">'+esc(sec[0])+'</span></dd>'+
      '<dt>anti brute-force</dt><dd>10 essais ratés par IP, puis 15 min de blocage</dd>'+
      '<dt>sessions perso</dt><dd>jeton propre à chaque session, seul son hash est stocké</dd>'+
    '</dl>'+(s.adminSecret!=='ok'?'<p class="hint" style="margin-top:14px;color:var(--warn)">Ce mot de passe protège aussi la liaison du numéro du bot. Mets-en un d\'au moins 16 caractères.</p>':'')+
    '</div></div>'+
    '<div class="panel"><div class="panel-h"><h2>Réglages</h2><div class="r"><span class="hint">lus au démarrage (.env)</span></div></div><div class="panel-b"><dl class="kv">'+
      '<dt>préfixe</dt><dd class="m">'+esc(s.bot.prefix)+'</dd>'+
      '<dt>sessions perso</dt><dd>'+s.maxUserSessions+' maximum</dd>'+
      '<dt>anti-flood</dt><dd>'+(rl.max||'?')+' commandes par '+Math.round((rl.windowMs||60000)/1000)+' s et par personne</dd>'+
      '<dt>parallélisme</dt><dd>'+(lim.global||'?')+' en tout, '+(lim.perSession||'?')+' par session, '+(lim.heavy||'?')+' média à la fois</dd>'+
      '<dt>file d\'attente</dt><dd>'+(lim.maxQueue||'?')+' commandes</dd>'+
      '<dt>commandes</dt><dd>'+((s.commands||[]).length)+' chargées</dd>'+
    '</dl></div></div>';
}

// ── Tiroir de détail ────────────────────────────────────────────────────────
function find(id){for(var i=0;i<S.sessions.length;i++)if(S.sessions[i].sessionId===id)return S.sessions[i];return null;}
function openDrawer(id){S.drawer=id;renderDrawer();$('drawer').classList.add('on');$('drawer-bg').classList.add('on');$('drawer').setAttribute('aria-hidden','false');}
function closeDrawer(){S.drawer=null;$('drawer').classList.remove('on');$('drawer-bg').classList.remove('on');$('drawer').setAttribute('aria-hidden','true');}
function renderDrawer(){
  var s=find(S.drawer);
  if(!s){closeDrawer();return;}
  var st=s.stats||{},by=st.commandsByName||{};
  var top=Object.keys(by).map(function(k){return [k,by[k]];}).sort(function(a,b){return b[1]-a[1];}).slice(0,8),mx=top.length?top[0][1]:1;
  var h='<div class="drawer-h"><span class="avatar'+(s.type==='main'?' main':'')+'">'+initials(s)+'</span><div class="t"><b>'+esc(label(s))+'</b>'+tag(s.status)+
    (s.active?'':' <span class="tag">désactivée</span>')+'</div><button class="icon-btn" id="d-close" title="Fermer (Échap)">'+ic('x',16)+'</button></div>';
  var b='<div class="drawer-b">';
  if(s.lastError&&!s.connected)b+='<div class="alert crit"><span class="aic">'+ic('alert',17)+'</span><div class="t"><span style="color:var(--soft)">'+esc(s.lastError)+'</span></div></div>';
  b+='<div><div class="lbl">identité</div><dl class="kv">'+
    '<dt>type</dt><dd>'+(s.type==='main'?'numéro du bot':'session perso')+'</dd>'+
    '<dt>numéro</dt><dd class="m">'+(s.phone?'+'+esc(s.phone):'—')+'</dd>'+
    '<dt>nom WhatsApp</dt><dd>'+esc(s.pushName||'—')+'</dd>'+
    '<dt>session</dt><dd class="m"><span class="copy-in" data-copy="'+esc(s.sessionId)+'" title="Copier">'+esc(s.sessionId)+' '+ic('copy',13)+'</span></dd>'+
    '<dt>relié</dt><dd>'+(s.registered?'oui':'non, jamais scanné')+'</dd></dl></div>';
  b+='<div><div class="lbl">activité</div><dl class="kv">'+
    '<dt>créée</dt><dd>'+full(s.createdAt)+'</dd>'+
    '<dt>dernière activité</dt><dd>'+full(s.lastSeen)+' <span class="muted">'+(s.lastSeen?'('+ago(s.lastSeen)+')':'')+'</span></dd>'+
    '<dt>commandes</dt><dd>'+n(st.commandCount)+'</dd>'+
    '<dt>dernière</dt><dd>'+(st.lastCommand?'<span class="num">'+esc(C.prefix+st.lastCommand)+'</span> <span class="muted">'+ago(st.lastCommandAt)+'</span>':'—')+'</dd></dl></div>';
  b+='<div><div class="lbl">commandes utilisées</div>'+(top.length?'<div class="bars">'+top.map(function(t){
    return '<div class="barrow"><span class="n">'+esc(C.prefix+t[0])+'</span><div class="track"><i style="width:'+pct(t[1],mx)+'%"></i></div><span class="c">'+n(t[1])+'</span></div>';
  }).join('')+'</div>':'<p class="hint">Aucune pour l\'instant.</p>')+'</div></div>';
  var f='<div class="drawer-f">';
  if(s.type==='main')f+='<button class="btn btn-primary btn-sm" data-go="main">'+ic('phone',15)+'Gérer le numéro du bot</button>';
  else{
    f+=s.active?'<button class="btn btn-ghost btn-sm" id="d-toggle">'+ic('power',15)+'Désactiver</button>':
      '<button class="btn btn-primary btn-sm" id="d-toggle">'+ic('power',15)+'Réactiver</button>';
    f+='<button class="btn btn-danger btn-sm" id="d-remove">'+ic('trash',15)+'Supprimer</button>';
  }
  f+='</div>';
  $('drawer').innerHTML=h+b+f;
  bind('d-close',closeDrawer);
  bind('d-toggle',function(){toggleActive(s);});
  bind('d-remove',function(){removeSession(s);});
}

// ── Actions ─────────────────────────────────────────────────────────────────
function bind(id,fn){var el=$(id);if(el)el.onclick=fn;}

async function toggleActive(s){
  var on=!s.active;
  if(!on&&!(await ask('Désactiver cette session ?','Le bot se déconnecte de ce compte, mais garde ses identifiants. Tu pourras la réactiver sans rescanner.','Désactiver')))return;
  var r=await api('POST','/admin/api/session/active',{sessionId:s.sessionId,active:on});
  if(authFail(r))return;
  if(!r.ok)return toast(r.data.error||'Ça n\'a pas marché.','err');
  toast(on?'Session réactivée.':'Session désactivée.','ok');refresh();
}
async function removeSession(s){
  if(!(await ask('Supprimer cette session ?','Le compte '+label(s)+' est déconnecté et ses identifiants sont effacés. Pour revenir, il faudra le relier de nouveau.','Supprimer',true)))return;
  var r=await api('POST','/admin/api/session/remove',{sessionId:s.sessionId});
  if(authFail(r))return;
  if(!r.ok)return toast(r.data.error||'Ça n\'a pas marché.','err');
  toast('Session supprimée.','ok');closeDrawer();refresh();
}
async function mainWake(){
  var r=await api('POST','/admin/api/main/wake');
  if(authFail(r))return;
  if(!r.ok)return toast(r.data.error||'Ça n\'a pas marché.','err');
  S.linkTab='qr';S.main=r.data;renderMain();toast('QR demandé, il arrive dans quelques secondes.','ok');
}
async function mainReset(){
  if(!(await ask('Réinitialiser la session du bot ?','Les identifiants sont effacés et le bot se déconnecte de WhatsApp. Il faudra scanner un nouveau QR avec le téléphone du bot.','Réinitialiser',true)))return;
  var r=await api('POST','/admin/api/main/reset');
  if(authFail(r))return;
  if(!r.ok)return toast(r.data.error||'Ça n\'a pas marché.','err');
  S.pairCode=null;toast('Session réinitialisée. Tu peux relier le numéro.','ok');refresh();
}
async function mainPair(){
  var el=$('main-phone'),phone=(el.value||'').replace(/\D/g,'');
  if(phone.length<8||phone.length>15)return toast('Ce numéro ne semble pas valide.','err');
  var b=$('main-pair');b.disabled=true;b.textContent='Un instant…';
  var r=await api('POST','/admin/api/main/pairing',{phone:phone});
  if(authFail(r))return;
  b.disabled=false;b.textContent='Recevoir le code';
  if(!r.ok||!r.data.code)return toast(r.data.error||'Ça n\'a pas marché.','err');
  S.pairCode=r.data.code;renderMain();
}

// ── Navigation ──────────────────────────────────────────────────────────────
function go(target){
  var p=String(target||'overview').split(':'),v=p[0];
  if(!TITLES[v])v='overview';
  if(p[1]){S.filter=p[1];}
  S.view=v;
  [].forEach.call(document.querySelectorAll('.view'),function(el){el.classList.toggle('on',el.id==='v-'+v);});
  [].forEach.call(document.querySelectorAll('#nav button'),function(el){el.classList.toggle('on',el.getAttribute('data-view')===v);});
  $('view-title').textContent=TITLES[v];
  if(history.replaceState)history.replaceState(null,'','#'+v);
  $('side').classList.remove('on');
  if(v!=='sessions'||p[1])closeDrawer();
  if(p[1])renderSessions();
  if(v==='main'){S.mainPoll=0;}
  window.scrollTo(0,0);
}

document.addEventListener('click',function(e){
  var t=e.target;if(!t.closest)return;
  var nav=t.closest('#nav button');if(nav)return go(nav.getAttribute('data-view'));
  var g=t.closest('[data-go]');if(g)return go(g.getAttribute('data-go'));
  var f=t.closest('[data-filter]');if(f){S.filter=f.getAttribute('data-filter');return renderSessions();}
  var tb=t.closest('[data-tab]');if(tb){S.linkTab=tb.getAttribute('data-tab');return renderMain();}
  var cp=t.closest('[data-copy]');if(cp){
    var txt=cp.getAttribute('data-copy');
    if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(txt).then(function(){toast('Copié.','ok');},function(){});
    return;
  }
  var o=t.closest('[data-open]');if(o)return openDrawer(o.getAttribute('data-open'));
});
$('drawer-bg').onclick=closeDrawer;
$('menu-btn').onclick=function(){$('side').classList.toggle('on');};
$('refresh-btn').onclick=function(){refresh();};
$('logout-btn').onclick=function(){logout('');};
$('auto-btn').onclick=function(){S.auto=!S.auto;this.textContent='Auto : '+(S.auto?'oui':'non');toast(S.auto?'Actualisation automatique activée.':'Actualisation automatique coupée.','ok');};
$('login-btn').onclick=login;
$('secret').addEventListener('keydown',function(e){if(e.key==='Enter')login();});
$('q').addEventListener('input',function(){S.q=this.value;renderSessions();});
$('sort').addEventListener('change',function(){S.sort=this.value;renderSessions();});
document.addEventListener('keydown',function(e){
  if($('app').hidden||$('modal-bg').classList.contains('on'))return;
  var typing=/INPUT|SELECT|TEXTAREA/.test((document.activeElement||{}).tagName||'');
  if(e.key==='Escape'){if(S.drawer)closeDrawer();else if(typing)document.activeElement.blur();return;}
  if(typing||e.ctrlKey||e.metaKey||e.altKey)return;
  if(e.key==='/'){e.preventDefault();go('sessions');$('q').focus();}
  else if(e.key==='r'||e.key==='R'){refresh();}
  else if(e.key>='1'&&e.key<='5'){go(['overview','main','sessions','commands','system'][+e.key-1]);}
});
document.addEventListener('visibilitychange',function(){if(!document.hidden&&S.secret&&Date.now()-S.last>5000)refresh();});

if(S.secret)enter();else $('secret').focus();
})();
`;

module.exports = { connectPage, adminPage, commandsPage };
