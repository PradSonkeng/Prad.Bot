'use strict';

/**
 * Pages HTML (générées côté serveur, sans dépendance).
 *  - connectPage('main') : statut public ; relier le bot exige ADMIN_SECRET
 *  - connectPage('user') : connexion d'un WhatsApp perso (jeton privé en localStorage)
 *  - adminPage()         : panneau d'administration
 */

const { bot } = require('../config/config');

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

const STYLE = `
*{margin:0;padding:0;box-sizing:border-box}
body{min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0a0a0a;font-family:system-ui,sans-serif;color:#fff}
.card{background:#111;border:1px solid #222;border-radius:24px;padding:36px 28px;text-align:center;max-width:440px;width:92%}
.logo{width:90px;height:90px;border-radius:50%;object-fit:cover;margin-bottom:16px;border:3px solid #25d366;box-shadow:0 0 20px rgba(37,211,102,.25)}
h1{font-size:20px;font-weight:700;color:#25d366;margin-bottom:4px}
.sub{font-size:13px;color:#888;margin-bottom:20px;line-height:1.5}
.box{display:none;flex-direction:column;align-items:center;gap:14px;width:100%}
.spinner{width:44px;height:44px;border:4px solid #222;border-top-color:#25d366;border-radius:50%;animation:spin .8s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
#qr-img{width:230px;height:230px;border-radius:14px;border:4px solid #25d366;padding:6px;background:#fff}
.instructions{background:#1a1a1a;border-radius:12px;padding:14px;text-align:left;font-size:13px;color:#aaa;line-height:1.7;width:100%}
.instructions span{color:#25d366;font-weight:600}
.btn{margin-top:8px;padding:11px 18px;border-radius:10px;border:none;font-size:13px;font-weight:600;cursor:pointer;width:100%}
.btn:disabled{opacity:.5;cursor:default}
.btn-danger{background:#dc2626;color:#fff}
.btn-primary{background:#25d366;color:#000}
.btn-outline{background:transparent;border:1px solid #333;color:#aaa}
.code-display{font-size:28px;font-weight:800;letter-spacing:5px;color:#25d366;background:#0d1f0d;padding:16px;border-radius:14px;border:2px dashed #25d366;font-family:monospace}
input{width:100%;padding:12px;border-radius:10px;border:1px solid #333;background:#1a1a1a;color:#fff;font-size:15px;text-align:center}
.tabs{display:flex;gap:8px;width:100%;margin-bottom:8px}
.tab{flex:1;padding:10px;border-radius:10px;border:1px solid #333;background:#1a1a1a;color:#888;cursor:pointer;font-size:13px;font-weight:600}
.tab.active{background:#25d366;color:#000;border-color:#25d366}
.badge{background:#1a2e1a;border:1px solid #25d366;border-radius:20px;padding:5px 14px;font-size:12px;color:#25d366}
.check{width:72px;height:72px;background:#25d366;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:28px;font-weight:700;color:#000}
a.link{color:#25d366;font-size:13px}
.msg{color:#ddd;font-size:13px;background:#1a1a1a;padding:12px;border-radius:10px;width:100%;line-height:1.5;word-break:break-word}
.err{color:#f87171;font-size:12px;min-height:14px}
.muted{color:#555;font-size:11px}
`;

function connectPage(mode) {
  const isUser = mode === 'user';
  const name = esc(bot.name);
  const sub = isUser
    ? 'Connecte <b>ton</b> WhatsApp. Tes chats restent normaux.'
    : 'Session principale du bot<br/><a class="link" href="/user">Connecter mon WhatsApp</a>';
  const okMsg = isUser ? 'WhatsApp connecté !' : 'Bot connecté !';

  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0"/>
<meta name="robots" content="noindex"/>
<title>${name}</title><style>${STYLE}</style></head><body><div class="card">
<img class="logo" src="/logo" alt="Logo"/>
<h1>${name}</h1>
<p class="sub">${sub}</p>

<div id="waiting" class="box" style="display:flex"><div class="spinner"></div>
<p style="color:#777;font-size:14px" id="wait-text">Préparation...</p></div>

<div id="login-box" class="box">
<p class="msg">Le bot n'est pas connecté à WhatsApp.<br/>Entrez le mot de passe administrateur pour le relier.</p>
<input type="password" id="admin-input" placeholder="ADMIN_SECRET" autocomplete="current-password"/>
<button class="btn btn-primary" id="login-btn">Continuer</button>
<p class="err" id="login-err"></p></div>

<div id="auth-box" class="box">
<div class="tabs"><button class="tab active" id="tab-qr">QR Code</button><button class="tab" id="tab-pair">Code Pairing</button></div>
<div id="panel-qr"><img id="qr-img" src="" alt="QR"/>
<div class="instructions" style="margin-top:12px"><span>1.</span> WhatsApp → Appareils liés<br/><span>2.</span> Lier un appareil<br/><span>3.</span> Scannez ce QR</div></div>
<div id="panel-pair" style="display:none;width:100%">
<div id="pair-form"><p style="color:#aaa;font-size:13px;margin-bottom:10px">Numéro avec indicatif, sans + (ex : 237612345678)</p>
<input type="text" id="phone-input" inputmode="numeric" placeholder="237612345678"/>
<button class="btn btn-primary" id="pair-btn">Générer le code</button></div>
<div id="pair-result" style="display:none"><p style="color:#aaa;font-size:13px;margin-bottom:8px">WhatsApp → Appareils liés → Lier avec le numéro, puis saisissez :</p>
<div class="code-display" id="pair-code">----</div></div></div>
<p class="err" id="auth-err"></p>
${isUser ? '' : '<button class="btn btn-outline" id="reset-btn">Forcer une nouvelle session</button>'}
</div>

<div id="msg-box" class="box"><p class="msg" id="msg-text"></p>
<button class="btn btn-primary" id="msg-btn">Générer un QR</button>
${isUser ? '' : '<button class="btn btn-outline" id="reset-btn2">Forcer une nouvelle session</button>'}
<p class="muted" id="msg-extra"></p></div>

<div id="connected-box" class="box"><div class="check">OK</div>
<p style="font-size:18px;font-weight:700;color:#25d366">${okMsg}</p>
<p style="font-size:13px;color:#888" id="phone-label"></p>
<span class="badge">En ligne</span>
${isUser ? '<div style="width:100%;margin-top:8px"><button class="btn btn-primary" id="new-btn">Nouvelle connexion</button><button class="btn btn-danger" id="remove-btn">Déconnecter cette session</button></div>' : ''}
</div>
</div>
<script>
(function(){
var MODE=${JSON.stringify(isUser ? 'user' : 'main')};
var LS_ID='prad_user_session', LS_TOK='prad_user_token', SS_ADMIN='prad_admin_secret';
var sessionId=null, token=null, autoCreate=true, busy=false, paused=false, lastQr='';
var adminKey=sessionStorage.getItem(SS_ADMIN)||'';
var msgAction=null;

function $(id){return document.getElementById(id);}
function show(id){['waiting','login-box','auth-box','msg-box','connected-box'].forEach(function(x){$(x).style.display=(x===id)?'flex':'none';});}
function on(id,fn){var el=$(id);if(el)el.addEventListener('click',fn);}
function waitText(t){show('waiting');$('wait-text').textContent=t;}
function fmtCode(c){return String(c).match(/.{1,4}/g).join('-');}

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
  var b=$('msg-btn');b.textContent=btnLabel||'Réessayer';b.style.display=action?'block':'none';
  msgAction=action||null;$('msg-extra').textContent=extra||'';
  show('msg-box');
}

function render(s){
  if(!s)return;
  if(s.connected){
    show('connected-box');
    $('phone-label').textContent=s.phone?('+'+s.phone):'';
    return;
  }
  if(s.status==='qr'||s.status==='pairing'){
    show('auth-box');
    if(s.qr&&s.qr!==lastQr){$('qr-img').src=s.qr;lastQr=s.qr;}
    if(s.pairingCode){
      $('pair-code').textContent=fmtCode(s.pairingCode);
      $('pair-form').style.display='none';$('pair-result').style.display='block';
    }else{
      $('pair-form').style.display='block';$('pair-result').style.display='none';
    }
    return;
  }
  if(s.status==='idle'||s.status==='logged_out'||s.status==='error'||s.status==='conflict'||s.status==='stopped'){
    var extra='';
    if(s.nextRetryAt)extra='Nouvelle tentative automatique à '+new Date(s.nextRetryAt).toLocaleTimeString('fr-FR');
    showMsg(s.lastError||'Session en veille.','Générer un QR',wake,extra);
    return;
  }
  waitText(s.status==='reconnecting'?'Reconnexion...':'Connexion à WhatsApp...');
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
    if(r._status===429||r._status>=500){paused=true;showMsg(r.error||'Serveur indisponible.','Réessayer',function(){paused=false;waitText('Connexion...');});return false;}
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
    showMsg('Cette session a expiré ou a été supprimée.','Nouvelle connexion',newConnection);
    return;
  }
  if(s._status!==200){waitText('Serveur indisponible...');return;}
  render(s);
}

async function tickMain(){
  var pub=await api('GET','/status');
  if(pub.connected){render({connected:true,phone:pub.phone});return;}
  if(!adminKey){show('login-box');return;}
  var s=await api('GET','/admin/api/main/status');
  if(s._status===401||s._status===429||s._status===503){
    adminKey='';sessionStorage.removeItem(SS_ADMIN);
    $('login-err').textContent=s.error||'Accès refusé';show('login-box');return;
  }
  if(s._status!==200){waitText('Serveur indisponible...');return;}
  render(s);
}

async function wake(){
  waitText('Génération du QR...');
  var r=MODE==='main'?await api('POST','/admin/api/main/wake'):await api('POST','/user/wake',{sessionId:sessionId});
  if(r._status!==200)showMsg(r.error||'Erreur','Réessayer',wake);
}

async function requestPairing(){
  var phone=$('phone-input').value.replace(/\\D/g,'');
  $('auth-err').textContent='';
  if(phone.length<8||phone.length>15){$('auth-err').textContent='Numéro invalide';return;}
  var btn=$('pair-btn');btn.disabled=true;btn.textContent='Patientez...';
  try{
    var r=MODE==='main'?await api('POST','/admin/api/main/pairing',{phone:phone}):await api('POST','/user/pairing',{sessionId:sessionId,phone:phone});
    if(r.code){$('pair-code').textContent=fmtCode(r.code);$('pair-form').style.display='none';$('pair-result').style.display='block';}
    else $('auth-err').textContent=r.error||'Erreur';
  }finally{btn.disabled=false;btn.textContent='Générer le code';}
}

async function forceReset(){
  if(!confirm('Effacer la session du bot et en créer une nouvelle ? Il faudra rescanner.'))return;
  waitText('Réinitialisation...');
  var r=await api('POST','/admin/api/main/reset');
  if(r._status!==200)showMsg(r.error||'Erreur','Réessayer',forceReset);
}

function newConnection(){clearUser();autoCreate=true;paused=false;lastQr='';waitText('Création de la session...');}

async function removeSession(){
  if(!sessionId)return;
  if(!confirm('Déconnecter et supprimer cette session ?'))return;
  try{await api('POST','/user/remove',{sessionId:sessionId});}catch(e){}
  clearUser();paused=true;
  showMsg('Session supprimée.','Nouvelle connexion',newConnection);
}

function switchTab(tab){
  $('tab-qr').classList.toggle('active',tab==='qr');$('tab-pair').classList.toggle('active',tab==='pair');
  $('panel-qr').style.display=tab==='qr'?'block':'none';$('panel-pair').style.display=tab==='pair'?'block':'none';
}

function login(){
  var k=$('admin-input').value.trim();if(!k)return;
  adminKey=k;sessionStorage.setItem(SS_ADMIN,k);$('login-err').textContent='';waitText('Vérification...');
}

on('tab-qr',function(){switchTab('qr');});
on('tab-pair',function(){switchTab('pair');});
on('pair-btn',requestPairing);
on('reset-btn',forceReset);on('reset-btn2',forceReset);
on('new-btn',function(){if(confirm('Créer une NOUVELLE connexion ? La session actuelle reste active tant qu\\'elle n\\'est pas supprimée.'))newConnection();});
on('remove-btn',removeSession);
on('login-btn',login);
on('msg-btn',function(){if(msgAction)msgAction();});
var ai=$('admin-input');if(ai)ai.addEventListener('keydown',function(e){if(e.key==='Enter')login();});

async function loop(){
  if(!busy&&!paused&&!document.hidden){
    busy=true;
    try{await (MODE==='main'?tickMain():tickUser());}
    catch(e){waitText('Erreur réseau, nouvelle tentative...');}
    busy=false;
  }
  setTimeout(loop,2500);
}
loop();
})();
</script></body></html>`;
}

// ════════════════════════════════════════════════════════════════════════════
// PAGE ADMIN
// ════════════════════════════════════════════════════════════════════════════

function adminPage() {
  const name = esc(bot.name);
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0"/>
<title>${name} — Admin</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{min-height:100vh;background:#0a0a0a;font-family:system-ui,-apple-system,sans-serif;color:#e5e5e5}
.logo{width:80px;height:80px;border-radius:50%;object-fit:cover;margin-bottom:14px;border:3px solid #25d366;box-shadow:0 0 18px rgba(37,211,102,.3)}
.header-logo{width:36px;height:36px;border-radius:50%;object-fit:cover;border:2px solid #25d366;vertical-align:middle;margin-right:10px}
.login-wrap{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px}
.login-card{background:#111;border:1px solid #222;border-radius:20px;padding:36px 28px;max-width:380px;width:100%;text-align:center}
.login-card h1{color:#25d366;font-size:22px;margin-bottom:6px}
.login-card p{color:#666;font-size:13px;margin-bottom:20px}
.login-card input{width:100%;padding:12px 14px;border-radius:10px;border:1px solid #333;background:#1a1a1a;color:#fff;font-size:15px;margin-bottom:12px}
.login-card button{width:100%;padding:12px;border:none;border-radius:10px;background:#25d366;color:#000;font-weight:700;font-size:14px;cursor:pointer}
.err{color:#f87171;font-size:12px;margin-top:10px}
.header{display:flex;align-items:center;justify-content:space-between;padding:16px 24px;border-bottom:1px solid #1a1a1a;background:#0d0d0d;position:sticky;top:0;z-index:10}
.header h1{font-size:18px;color:#25d366}
.header .meta{font-size:12px;color:#666}
.btn{padding:8px 14px;border-radius:8px;border:none;font-size:12px;font-weight:600;cursor:pointer}
.btn-sm{padding:6px 10px;font-size:11px}
.btn-green{background:#25d366;color:#000}
.btn-red{background:#dc2626;color:#fff}
.btn-yellow{background:#ca8a04;color:#000}
.btn-gray{background:#333;color:#ccc}
.btn-outline{background:transparent;border:1px solid #333;color:#aaa}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;padding:20px 24px}
.stat{background:#111;border:1px solid #1f1f1f;border-radius:14px;padding:16px}
.stat .label{font-size:11px;color:#666;text-transform:uppercase;letter-spacing:.5px}
.stat .value{font-size:24px;font-weight:700;color:#25d366;margin-top:4px}
.toolbar{padding:0 24px 12px;display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.toolbar input{flex:1;min-width:180px;padding:10px 12px;border-radius:10px;border:1px solid #333;background:#1a1a1a;color:#fff;font-size:13px}
.table-wrap{padding:0 24px 40px;overflow-x:auto}
table{width:100%;border-collapse:collapse;font-size:13px}
th{text-align:left;padding:10px 12px;color:#666;font-weight:600;border-bottom:1px solid #1a1a1a;white-space:nowrap}
td{padding:12px;border-bottom:1px solid #141414;vertical-align:middle}
tr:hover td{background:#0f0f0f}
.badge{display:inline-block;padding:3px 8px;border-radius:20px;font-size:11px;font-weight:600}
.badge-on{background:#0d2818;color:#25d366;border:1px solid #1a3d28}
.badge-off{background:#1f1212;color:#f87171;border:1px solid #3d1a1a}
.badge-warn{background:#2a2108;color:#fbbf24;border:1px solid #3d320a}
.badge-gray{background:#1a1a1a;color:#888;border:1px solid #333}
.phone{font-family:ui-monospace,monospace;color:#a3e635}
.sid{font-family:ui-monospace,monospace;font-size:11px;color:#666;max-width:140px;overflow:hidden;text-overflow:ellipsis}
.actions{display:flex;gap:6px;flex-wrap:wrap}
.cmds{font-size:12px;color:#aaa}
.hidden{display:none!important}
.detail{font-size:11px;color:#555;margin-top:2px}
@media(max-width:700px){
  .stats{grid-template-columns:1fr 1fr}
  th:nth-child(3),td:nth-child(3){display:none}
}
</style>
</head>
<body>

<div id="login" class="login-wrap">
  <div class="login-card">
    <img class="logo" src="/logo" alt="Logo"/>
    <h1>${name}</h1>
    <p>Panneau d'administration — accès restreint</p>
    <input type="password" id="secret-input" placeholder="ADMIN_SECRET" autocomplete="off"/>
    <button onclick="doLogin()">Entrer</button>
    <p class="err" id="login-err"></p>
  </div>
</div>

<div id="dashboard" class="hidden">
  <div class="header">
    <div>
      <h1><img class="header-logo" src="/logo" alt=""/>${name} Admin</h1>
      <div class="meta" id="last-refresh">—</div>
    </div>
    <div style="display:flex;gap:8px">
      <a class="btn btn-outline btn-sm" href="/" target="_blank" rel="noopener" style="text-decoration:none">Session principale</a>
      <button class="btn btn-outline btn-sm" onclick="loadAll()">Rafraîchir</button>
      <button class="btn btn-gray btn-sm" onclick="doLogout()">Déconnexion</button>
    </div>
  </div>

  <div class="stats" id="stats-bar">
    <div class="stat"><div class="label">Sessions user</div><div class="value" id="s-users">—</div></div>
    <div class="stat"><div class="label">Connectées</div><div class="value" id="s-connected">—</div></div>
    <div class="stat"><div class="label">Actives</div><div class="value" id="s-active">—</div></div>
    <div class="stat"><div class="label">Commandes</div><div class="value" id="s-cmds">—</div></div>
    <div class="stat"><div class="label">RAM (Mo)</div><div class="value" id="s-mem">—</div></div>
    <div class="stat"><div class="label">Cmd en cours / file</div><div class="value" id="s-run">—</div></div>
  </div>

  <div class="toolbar">
    <input type="text" id="search" placeholder="Filtrer par téléphone, sessionId, nom..." oninput="renderTable()"/>
    <button class="btn btn-outline btn-sm" onclick="filterMode='all';renderTable()">Tous</button>
    <button class="btn btn-outline btn-sm" onclick="filterMode='connected';renderTable()">Connectés</button>
    <button class="btn btn-outline btn-sm" onclick="filterMode='active';renderTable()">Actifs</button>
    <button class="btn btn-outline btn-sm" onclick="filterMode='inactive';renderTable()">Inactifs</button>
  </div>

  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th>Type</th>
          <th>Téléphone / Nom</th>
          <th>Session</th>
          <th>Statut</th>
          <th>Actif</th>
          <th>Stats</th>
          <th>Dernière activité</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody id="tbody"></tbody>
    </table>
  </div>
</div>

<script>
var SECRET = sessionStorage.getItem('prad_admin_secret') || '';
var sessions = [];
var filterMode = 'all';

function headers() {
  return { 'Content-Type': 'application/json', 'x-admin-secret': SECRET };
}

async function doLogin() {
  var key = document.getElementById('secret-input').value.trim();
  if (!key) return;
  SECRET = key;
  try {
    var res = await fetch('/admin/api/stats', { headers: headers() });
    if (!res.ok) {
      var d = await res.json().catch(function(){return {};});
      document.getElementById('login-err').textContent = d.error || 'Accès refusé';
      SECRET = '';
      return;
    }
    sessionStorage.setItem('prad_admin_secret', SECRET);
    document.getElementById('login').classList.add('hidden');
    document.getElementById('dashboard').classList.remove('hidden');
    loadAll();
    setInterval(loadAll, 15000);
  } catch (e) {
    document.getElementById('login-err').textContent = 'Erreur réseau';
  }
}

function doLogout() {
  sessionStorage.removeItem('prad_admin_secret');
  SECRET = '';
  location.reload();
}

async function loadAll() {
  try {
    var [r1, r2] = await Promise.all([
      fetch('/admin/api/sessions', { headers: headers() }),
      fetch('/admin/api/stats', { headers: headers() })
    ]);
    if (!r1.ok || !r2.ok) {
      if (r1.status === 401 || r2.status === 401 || r1.status === 429) { doLogout(); return; }
      return;
    }
    var data = await r1.json();
    var stats = await r2.json();
    sessions = data.sessions || [];
    document.getElementById('s-users').textContent = stats.userSessions;
    document.getElementById('s-connected').textContent = stats.usersConnected;
    document.getElementById('s-active').textContent = stats.usersActive;
    document.getElementById('s-cmds').textContent = stats.totalCommands;
    document.getElementById('s-mem').textContent = stats.memoryMb;
    document.getElementById('s-run').textContent = (stats.commands ? stats.commands.running + ' / ' + stats.commands.queued : '—');
    document.getElementById('last-refresh').textContent = 'MAJ ' + new Date().toLocaleTimeString('fr-FR');
    renderTable();
  } catch (e) {}
}

function fmtDate(d) {
  if (!d) return '—';
  try { return new Date(d).toLocaleString('fr-FR'); } catch(e) { return '—'; }
}

function topCmds(byName) {
  if (!byName || typeof byName !== 'object') return '';
  var entries = Object.entries(byName).sort(function(a,b){ return b[1]-a[1]; }).slice(0,3);
  if (!entries.length) return '';
  return entries.map(function(e){ return e[0]+'×'+e[1]; }).join(', ');
}

function renderTable() {
  var q = (document.getElementById('search').value || '').toLowerCase().trim();
  var list = sessions.filter(function(s) {
    if (filterMode === 'connected' && !s.connected) return false;
    if (filterMode === 'active' && !s.active) return false;
    if (filterMode === 'inactive' && s.active) return false;
    if (!q) return true;
    var hay = [s.sessionId, s.phone, s.pushName, s.type, s.status].join(' ').toLowerCase();
    return hay.indexOf(q) !== -1;
  });

  var tbody = document.getElementById('tbody');
  if (!list.length) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:#555;padding:30px">Aucune session</td></tr>';
    return;
  }

  tbody.innerHTML = list.map(function(s) {
    var statusBadge = s.connected
      ? '<span class="badge badge-on">connecté</span>'
      : (s.status === 'qr' || s.status === 'pairing' || s.status === 'init'
          ? '<span class="badge badge-warn">'+esc(s.status||'?')+'</span>'
          : '<span class="badge badge-gray">'+esc(s.status||'offline')+'</span>');
    var activeBadge = s.active
      ? '<span class="badge badge-on">oui</span>'
      : '<span class="badge badge-off">non</span>';
    var phone = s.phone ? '<span class="phone">+'+esc(s.phone)+'</span>' : '<span style="color:#555">—</span>';
    var name = s.pushName ? '<div class="detail">'+esc(s.pushName)+'</div>' : '';
    var cmds = (s.stats && s.stats.commandCount) || 0;
    var lastCmd = (s.stats && s.stats.lastCommand) ? s.stats.lastCommand : '—';
    var top = topCmds(s.stats && s.stats.commandsByName);
    var isMain = s.type === 'main';
    var actions = '';
    if (!isMain) {
      if (s.active) {
        actions += '<button class="btn btn-yellow btn-sm" onclick="toggleActive(\\''+jsId(s.sessionId)+'\\',false)">Désactiver</button>';
      } else {
        actions += '<button class="btn btn-green btn-sm" onclick="toggleActive(\\''+jsId(s.sessionId)+'\\',true)">Activer</button>';
      }
      actions += '<button class="btn btn-red btn-sm" onclick="removeSession(\\''+jsId(s.sessionId)+'\\')">Supprimer</button>';
    } else {
      actions = '<span style="color:#555;font-size:11px">protégée</span>';
    }
    return '<tr>' +
      '<td><span class="badge '+(isMain?'badge-on':'badge-gray')+'">'+esc(s.type)+'</span>'+(s.lastError?'<div class="detail" title="'+esc(s.lastError)+'">⚠ '+esc(String(s.lastError).slice(0,40))+'</div>':'')+'</td>' +
      '<td>'+phone+name+'</td>' +
      '<td><div class="sid" title="'+esc(s.sessionId)+'">'+esc(s.sessionId)+'</div></td>' +
      '<td>'+statusBadge+'</td>' +
      '<td>'+activeBadge+'</td>' +
      '<td class="cmds"><b>'+cmds+'</b> cmd'+(cmds>1?'s':'')+'<div class="detail">dernier: '+esc(lastCmd)+'</div>'+(top?'<div class="detail">'+esc(top)+'</div>':'')+'</td>' +
      '<td style="font-size:12px;color:#888">'+fmtDate(s.lastSeen)+'</td>' +
      '<td><div class="actions">'+actions+'</div></td>' +
      '</tr>';
  }).join('');
}

function jsId(s) {
  return String(s).replace(/[^A-Za-z0-9_-]/g, '');
}

function esc(s) {
  if (s == null) return '';
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

async function toggleActive(sessionId, active) {
  var msg = active ? 'Réactiver cette session ?' : 'Désactiver cette session ? (le socket sera fermé, les creds restent)';
  if (!confirm(msg)) return;
  try {
    var res = await fetch('/admin/api/session/active', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ sessionId: sessionId, active: active })
    });
    var data = await res.json();
    if (!res.ok) alert(data.error || 'Erreur');
    else loadAll();
  } catch (e) { alert('Erreur réseau'); }
}

async function removeSession(sessionId) {
  if (!confirm('SUPPRIMER définitivement cette session (creds inclus) ?')) return;
  try {
    var res = await fetch('/admin/api/session/remove', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ sessionId: sessionId })
    });
    var data = await res.json();
    if (!res.ok) alert(data.error || 'Erreur');
    else loadAll();
  } catch (e) { alert('Erreur réseau'); }
}

// Auto-login si secret déjà en session
if (SECRET) {
  document.getElementById('login').classList.add('hidden');
  document.getElementById('dashboard').classList.remove('hidden');
  loadAll();
  setInterval(loadAll, 15000);
}

document.getElementById('secret-input').addEventListener('keydown', function(e) {
  if (e.key === 'Enter') doLogin();
});
</script>
</body>
</html>`;
}

module.exports = { connectPage, adminPage };
