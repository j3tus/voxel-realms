// Voxel Realms launcher (desktop + Android shell). It is the front door: pick or add a server, play offline, sign in to a hosted account, read what's new,
// and keep the app updated. Joining navigates the whole window to the chosen server's own web client, so the game is always the server's current version.
'use strict';
const APP_PROTOCOL = 2; // wire protocol this app's game client speaks (see shared/version.js)
const $ = id => document.getElementById(id), LS = {
  get: (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage blocked */ } },
};
const h = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) { if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v); } for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c)); return e; };
const toast = (msg, ms = 2600) => { const t = h('div', { class: 'toast' }, msg); $('toasts').append(t); setTimeout(() => t.remove(), ms); };
const semver = v => { const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([\w.]+))?/.exec(String(v || '')); return m ? { n: [+m[1], +m[2], +m[3]], pre: m[4] || '' } : null; };
const isBeta = v => !!semver(v)?.pre;

let cfg = { defaultServers: [], repo: 'j3tus/voxel-realms', hosted: null }, servers = LS.get('vr_servers2', null), set = { auto: LS.get('vr_auto', '0') === '1' || LS.get('vr_auto', false) === true, autoupd: LS.get('vr_autoupd', true) }, filter = 'all', query = '';
const info = new Map(); // url -> { state: 'wait'|'on'|'off', ms, i }
let appVersion = '', tauri = window.__TAURI__ && window.__TAURI__.core ? window.__TAURI__.core.invoke : null, newer = null;

/* ---------------- servers ---------------- */
const norm = v => { v = String(v || '').trim().replace(/\/+$/, ''); if (!v) return ''; if (!/^https?:\/\//i.test(v)) v = (/^(localhost|127\.|10\.|192\.168\.|\d+\.\d+\.\d+\.\d+)/.test(v) ? 'http://' : 'https://') + v; try { return new URL(v).origin; } catch { return ''; } };
const save = () => LS.set('vr_servers2', servers);
async function probe(url) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 4500), t0 = performance.now();
  try { const r = await fetch(url + '/api/info', { signal: c.signal, cache: 'no-store' }); const i = await r.json(); return { state: 'on', ms: Math.round(performance.now() - t0), i }; } catch { return { state: 'off' }; } finally { clearTimeout(t); }
}
/** can this app join that server? { ok, tag, text } */
function compat(i) {
  if (!i) return { ok: false, tag: 'bad', text: 'Offline' };
  if (!i.protocol) return { ok: false, tag: 'bad', text: 'Old server (v' + (i.version || '?') + ') needs updating' };
  if (i.protocol > APP_PROTOCOL) return { ok: false, tag: 'bad', text: 'Update the app to join' };
  if (i.protocol < APP_PROTOCOL) return { ok: false, tag: 'warn', text: 'Server is older than this app' };
  if (i.maintenance) return { ok: false, tag: 'warn', text: 'Maintenance' };
  return { ok: true, tag: 'ok', text: 'Compatible' };
}
async function refreshOne(s) { info.set(s.url, { ...(info.get(s.url) || {}), state: 'wait' }); render(); info.set(s.url, await probe(s.url)); render(); }
const refreshAll = () => Promise.all(servers.map(refreshOne));

function render() {
  const grid = $('grid'); grid.textContent = ''; const q = query.toLowerCase();
  const rows = servers.filter(s => { const d = info.get(s.url) || {}; const nm = (s.name || new URL(s.url).host + ' ' + (d.i?.name || '')).toLowerCase();
    return (!q || nm.includes(q) || s.url.includes(q)) && (filter === 'all' || (filter === 'fav' && s.fav) || (filter === 'online' && d.state === 'on') || (filter === 'ok' && d.state === 'on' && compat(d.i).ok)); })
    .sort((a, b) => (b.fav | 0) - (a.fav | 0) || ((info.get(b.url)?.state === 'on') | 0) - ((info.get(a.url)?.state === 'on') | 0) || (b.last || 0) - (a.last || 0));
  $('empty').hidden = servers.length > 0; for (const s of rows) grid.append(card(s));
  if (servers.length && !rows.length) grid.append(h('p', { class: 'sub' }, 'No servers match this filter.'));
}
function card(s) {
  const d = info.get(s.url) || { state: 'wait' }, i = d.i, c = compat(i), host = new URL(s.url).host, on = d.state === 'on';
  const players = i ? (i.worlds || []).reduce((a, w) => a + (w.players || 0), 0) : 0, cap = i ? (i.worlds || []).reduce((a, w) => a + (w.max || 0), 0) : 0;
  const el = h('article', { class: 'card' + (on ? '' : d.state === 'wait' ? '' : ' off') + (on && !c.ok ? ' bad' : '') });
  const pop = () => { const old = el.querySelector('.pop'); if (old) { old.remove(); return; } document.querySelectorAll('.pop').forEach(p => p.remove());
    el.append(h('div', { class: 'pop' }, h('button', { onclick: () => rename(s) }, 'Rename'), h('button', { onclick: () => { navigator.clipboard?.writeText(s.url); toast('Address copied'); } }, 'Copy address'), h('button', { class: 'bad', onclick: () => { servers = servers.filter(x => x !== s); save(); render(); toast('Server removed'); } }, 'Remove'))); };
  el.append(
    h('div', { class: 'top' }, h('span', { class: 'dot ' + (d.state === 'wait' ? 'wait' : on ? 'on' : 'off'), title: on ? d.ms + ' ms' : d.state === 'wait' ? 'Checking' : 'Offline' }),
      h('div', { class: 't' }, h('h3', {}, s.name || i?.name || host), h('div', { class: 'addr' }, host)),
      h('button', { class: 'star' + (s.fav ? ' on' : ''), title: s.fav ? 'Remove from favourites' : 'Favourite', 'aria-label': 'Favourite', onclick: () => { s.fav = !s.fav; save(); render(); } }, s.fav ? '★' : '☆'),
      h('button', { class: 'menu', 'aria-label': 'More', onclick: pop }, '⋯')),
    h('div', { class: 'motd' }, on ? (i.motd || '') : d.state === 'wait' ? 'Checking...' : 'This server did not answer. It may be offline, or the address is wrong.'),
    h('div', { class: 'meta' }, on && h('span', { class: 'tag ' + c.tag }, c.text), on && i.version && h('span', { class: 'tag' + (isBeta(i.version) ? ' beta' : '') }, 'v' + i.version + (isBeta(i.version) ? ' beta' : '')), on && i.locked && h('span', { class: 'tag' }, 'Password'), on && i.auth?.hosted && h('span', { class: 'tag' }, 'Hosted accounts'), on && i.wt && h('span', { class: 'tag' }, 'WebTransport')),
    h('div', { class: 'foot' }, h('div', { class: 'stat' }, on ? [h('b', {}, players), cap ? ' / ' + cap + ' playing' : ' playing', ' · ', d.ms + ' ms'] : ''),
      h('button', { class: 'primary', disabled: !(on && c.ok), title: on && !c.ok ? c.text : '', onclick: () => play(s) }, 'Play')));
  return el;
}
function rename(s) { const n = prompt('Server name', s.name || ''); if (n !== null) { s.name = n.trim().slice(0, 40); save(); render(); } }

/* ---------------- play ---------------- */
async function play(s) {
  s.last = Date.now(); save(); set.last = s.url; LS.set('vr_last', s.url); let frag = '';
  const hs = await session(); if (hs && info.get(s.url)?.i?.auth?.hosted?.url === cfg.hosted?.url) frag = '#vr=' + btoa(JSON.stringify({ u: cfg.hosted.url, a: hs.access, r: hs.refresh, e: hs.exp })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); // handed over in the fragment: never sent to any server
  location.href = s.url + '/?app=1' + frag;
}

/* ---------------- add server ---------------- */
let previewT = 0;
function openAdd() { $('addform').reset(); $('preview').textContent = 'Type an address and we will check it.'; $('addok').disabled = true; $('dlg').showModal(); $('u').focus(); }
$('u').addEventListener('input', () => { clearTimeout(previewT); const u = norm($('u').value); $('addok').disabled = true; if (!u) { $('preview').textContent = 'Type an address and we will check it.'; return; } $('preview').textContent = 'Checking ' + u + '...';
  previewT = setTimeout(async () => { const r = await probe(u); if (norm($('u').value) !== u) return; const p = $('preview'); p.textContent = '';
    if (r.state !== 'on') { p.append('Could not reach ', h('b', {}, u), '. You can still add it if you are sure about the address.'); $('addok').disabled = false; return; }
    const c = compat(r.i); p.append(h('b', {}, r.i.name || u), ' · v' + (r.i.version || '?') + ' · ' + r.ms + ' ms', h('br'), h('span', { class: c.ok ? 'ok' : 'err' }, c.text)); $('addok').disabled = false; }, 450); });
$('addform').addEventListener('submit', e => { if (e.submitter?.value !== 'add') return; const url = norm($('u').value); if (!url) { e.preventDefault(); return; }
  if (!servers.some(s => s.url === url)) { const s = { name: $('n').value.trim(), url, added: Date.now() }; servers.push(s); save(); refreshOne(s); toast('Server added'); } else toast('You already have that server'); });

/* ---------------- views ---------------- */
function show(v) { document.querySelectorAll('.view').forEach(x => x.classList.toggle('on', x.id === 'v-' + v)); document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); if (location.hash.slice(1) !== v) history.replaceState(null, '', '#' + v); if (v === 'news') loadNews(); if (v === 'account') renderAccount(); if (v === 'servers') refreshAll(); }
$('nav').addEventListener('click', e => { const b = e.target.closest('button'); if (b) show(b.dataset.v); });
$('chips').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; filter = b.dataset.f; [...$('chips').children].forEach(x => x.classList.toggle('on', x === b)); render(); });
$('q').addEventListener('input', e => { query = e.target.value; render(); });
$('addbtn').onclick = $('addbtn2').onclick = openAdd; $('refresh').onclick = () => { refreshAll(); toast('Refreshing'); };
document.addEventListener('keydown', e => { if (e.key === 'F5') { e.preventDefault(); refreshAll(); } if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); show('servers'); $('q').focus(); } });
document.addEventListener('click', e => { if (!e.target.closest('.pop,.menu')) document.querySelectorAll('.pop').forEach(p => p.remove()); });

/* ---------------- singleplayer (bundled game client) ---------------- */
let hasGame = false;
fetch('game/index.html', { method: 'HEAD' }).then(r => { hasGame = r.ok; }).catch(() => {}).finally(() => { $('playsingle').disabled = !hasGame; $('singlenote').textContent = hasGame ? '' : 'The offline game is bundled with the installed app (not available in this preview).'; });
$('playsingle').onclick = () => { location.href = 'game/index.html?app=1'; };

/* ---------------- hosted account (Supabase) ---------------- */
async function sb(path, body) { const r = await fetch(cfg.hosted.url.replace(/\/+$/, '') + path, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.hosted.anonKey }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.msg || j.error_description || j.message || j.error || 'Request failed (' + r.status + ')'); return j; }
const store = j => { const s = { access: j.access_token, refresh: j.refresh_token, exp: Date.now() + (j.expires_in || 3600) * 1000, email: j.user?.email, name: j.user?.user_metadata?.username || (j.user?.email || '').split('@')[0] }; LS.set('vr_hosted', s); return s; };
async function session() { const s = LS.get('vr_hosted', null); if (!s || !cfg.hosted) return null; if (s.exp - Date.now() > 90000) return s; try { return store(await sb('/auth/v1/token?grant_type=refresh_token', { refresh_token: s.refresh })); } catch { LS.set('vr_hosted', null); return null; } }
async function renderAccount() {
  const box = $('acct'); box.textContent = '';
  if (!cfg.hosted?.url || !cfg.hosted?.anonKey) { box.append(h('p', {}, 'Hosted Voxel Realms accounts are not set up in this build.'), h('p', { class: 'sub' }, 'You still sign in on each server: join one and the game asks you to create or use an account there. Server owners can also connect their own identity provider.')); return; }
  const s = await session(); if (s) { box.append(h('dl', { class: 'kv' }, h('dt', {}, 'Signed in as'), h('dd', {}, s.name || s.email), h('dt', {}, 'Email'), h('dd', {}, s.email || '')), h('p', { class: 'sub' }, 'Servers that accept Voxel Realms accounts sign you in automatically when you press Play.'), h('button', { class: 'ghost', onclick: () => { LS.set('vr_hosted', null); renderAccount(); toast('Signed out'); } }, 'Sign out')); return; }
  let mode = 'in'; const err = h('p', { class: 'err', role: 'alert' }), email = h('input', { type: 'email', autocomplete: 'email', required: true }), pw = h('input', { type: 'password', autocomplete: 'current-password', required: true, minlength: 8 }), nm = h('input', { type: 'text', maxlength: 16, autocomplete: 'username' });
  const nmRow = h('label', { hidden: true }, 'Player name', nm), go = h('button', { class: 'primary', type: 'submit' }, 'Sign in');
  const tab = (m, t) => h('button', { type: 'button', class: m === mode ? 'on' : '', onclick: e => { mode = m; [...e.target.parentNode.children].forEach(x => x.classList.toggle('on', x === e.target)); nmRow.hidden = m === 'in'; go.textContent = m === 'in' ? 'Sign in' : 'Create account'; pw.autocomplete = m === 'in' ? 'current-password' : 'new-password'; err.textContent = ''; } }, t);
  const form = h('form', { onsubmit: async e => { e.preventDefault(); err.textContent = ''; go.disabled = true; try { const j = mode === 'in' ? await sb('/auth/v1/token?grant_type=password', { email: email.value, password: pw.value }) : await sb('/auth/v1/signup', { email: email.value, password: pw.value, data: { username: nm.value.trim() || undefined } }); if (!j.access_token) { err.textContent = ''; box.append(h('p', { class: 'ok' }, 'Check your email to confirm the account, then sign in.')); } else { store(j); renderAccount(); toast('Signed in'); } } catch (x) { err.textContent = x.message; } finally { go.disabled = false; } } },
    h('div', { class: 'tabs' }, tab('in', 'Sign in'), tab('up', 'Create account')), h('label', {}, 'Email', email), h('label', {}, 'Password', pw), nmRow, err, go);
  box.append(form);
}

/* ---------------- news ---------------- */
async function loadNews() {
  const list = $('newslist'); if (list.dataset.done) return; list.textContent = 'Loading...';
  try { const r = await (await fetch(`https://api.github.com/repos/${cfg.repo}/releases?per_page=20`)).json(); list.textContent = ''; if (!Array.isArray(r) || !r.length) { list.textContent = 'No releases yet.'; return; }
    for (const x of r) { const cur = appVersion && x.tag_name.replace(/^v/, '') === appVersion; list.append(h('article', { class: 'rel' + (cur ? ' cur' : '') }, h('header', {}, h('b', {}, x.name || x.tag_name), x.prerelease && h('span', { class: 'tag beta' }, 'beta'), cur && h('span', { class: 'tag ok' }, 'installed'), h('small', {}, (x.published_at || '').slice(0, 10))), h('pre', { class: 'body' }, (x.body || '').trim() || 'No notes.'))); } list.dataset.done = '1';
  } catch { list.textContent = 'Could not load release notes (offline?).'; }
}
$('refnews').onclick = () => { $('newslist').dataset.done = ''; loadNews(); };

/* ---------------- app updates + settings ---------------- */
async function checkUpdate(manual) {
  if (!tauri) { if (manual) toast('Updates are handled by the installed desktop app'); return; }
  try { const u = await tauri('check_update'); newer = u;
    if (u) { $('upd').hidden = false; $('updmsg').textContent = `Version ${u.version} is available.`; $('updbtn').hidden = false; $('upbtn').hidden = false; $('upbtn').onclick = $('updbtn').onclick = async () => { $('updbtn').hidden = $('upbtn').hidden = true; $('updmsg').textContent = 'Downloading and installing... the app will restart.'; try { await tauri('install_update'); } catch (e) { $('updmsg').textContent = 'Update failed: ' + e; } }; }
    else if (manual) toast("You're up to date"); } catch (e) { if (manual) toast('Could not check for updates'); }
}
$('chk').onclick = () => checkUpdate(true);
$('auto').onchange = () => { set.auto = $('auto').checked; LS.set('vr_auto', set.auto ? '1' : '0'); };
$('autoupd').onchange = () => { set.autoupd = $('autoupd').checked; LS.set('vr_autoupd', set.autoupd); };
$('reset').onclick = () => { if (confirm('Remove all saved servers and favourites?')) { servers = []; save(); render(); toast('Server list cleared'); } };

/* ---------------- boot ---------------- */
(async function boot() {
  try { const r = await fetch('config.json', { cache: 'no-store' }); if (r.ok) cfg = { ...cfg, ...await r.json() }; } catch { /* defaults */ }
  if (servers === null) { const old = LS.get('vr_servers', []); servers = [...old, ...(cfg.defaultServers || [])].map(s => ({ name: s.name || '', url: norm(s.url) })).filter((s, i, a) => s.url && a.findIndex(x => x.url === s.url) === i); save(); }
  $('auto').checked = set.auto; $('autoupd').checked = set.autoupd !== false;
  if (tauri) { try { appVersion = await tauri('app_version'); } catch { /* not in the app */ } }
  $('verchip').textContent = appVersion ? 'v' + appVersion : 'preview'; $('chan').textContent = isBeta(appVersion) ? 'Beta' : 'Stable'; $('about').textContent = appVersion ? `Voxel Realms ${appVersion} (${isBeta(appVersion) ? 'pre-release' : 'stable'} channel)` : 'Running in a browser preview';
  const start = location.hash.slice(1), picking = /pick/.test(start); // read before show() rewrites the address
  show(['servers', 'single', 'account', 'news', 'settings'].includes(start) ? start : 'servers'); render(); refreshAll();
  setInterval(() => { if (!document.hidden && $('v-servers').classList.contains('on')) refreshAll(); }, 30000);
  const last = LS.get('vr_last', ''); if (set.auto && last && !picking && servers.some(s => s.url === last)) { const s = servers.find(x => x.url === last); const d = await probe(s.url); if (d.state === 'on' && compat(d.i).ok) return play(s); }
  if (tauri && set.autoupd !== false) checkUpdate(false);
})();
