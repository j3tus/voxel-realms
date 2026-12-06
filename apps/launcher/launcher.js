// Server picker shown first in the desktop (Tauri) and mobile (Capacitor) apps. It stores a list of servers, shows which are online, and then
// navigates the whole window to the chosen server, so the game itself is always the server's own, current web client.
const KEY = 'vr_servers', LAST = 'vr_last', AUTO = 'vr_auto', $ = id => document.getElementById(id);
let servers = []; try { servers = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch {}
const norm = v => { v = v.trim().replace(/\/+$/, ''); if (!v) return ''; if (!/^https?:\/\//i.test(v)) v = (/^(localhost|127\.|10\.|192\.168\.|\d+\.\d+\.\d+\.\d+)/.test(v) ? 'http://' : 'https://') + v; try { return new URL(v).origin; } catch { return ''; } };
const save = () => localStorage.setItem(KEY, JSON.stringify(servers));
const go = s => { localStorage.setItem(LAST, s.url); location.href = s.url + '/?app=1'; };
async function probe(s) { const c = new AbortController(), t = setTimeout(() => c.abort(), 4500); try { const r = await fetch(s.url + '/api/info', { signal: c.signal }); const j = await r.json(); return { ok: true, j }; } catch { return { ok: false }; } finally { clearTimeout(t); } }
function render() {
  const box = $('list'); box.textContent = '';
  if (!servers.length) { const p = document.createElement('p'); p.className = 'sub'; p.style.textAlign = 'center'; p.textContent = 'No servers yet — add one below.'; box.append(p); }
  servers.forEach((s, i) => {
    const row = document.createElement('div'); row.className = 'srv'; row.tabIndex = 0;
    row.innerHTML = '<span class="dot"></span><span class="t"><b></b><small>checking…</small></span><button class="play" type="button">Play</button><button class="rm" type="button" title="Remove" aria-label="Remove">✕</button>';
    row.querySelector('b').textContent = s.name || new URL(s.url).host; const small = row.querySelector('small'), dot = row.querySelector('.dot');
    row.addEventListener('click', e => { if (!e.target.closest('.rm')) go(s); }); row.addEventListener('keydown', e => { if (e.key === 'Enter') go(s); });
    row.querySelector('.rm').addEventListener('click', () => { servers.splice(i, 1); save(); render(); });
    box.append(row);
    probe(s).then(r => { if (!r.ok) { dot.className = 'dot off'; small.textContent = 'offline or unreachable'; return; } dot.className = 'dot on'; const n = (r.j.worlds || []).reduce((a, w) => a + (w.players || 0), 0); small.textContent = `${r.j.name || ''} · v${r.j.version || '?'} · ${n} playing${r.j.maintenance ? ' · maintenance' : ''}`; });
  });
}
$('add').addEventListener('submit', e => { e.preventDefault(); const url = norm($('u').value); if (!url) { $('hint').textContent = 'That does not look like a server address.'; return; } $('hint').textContent = '';
  if (!servers.some(s => s.url === url)) servers.push({ name: $('n').value.trim(), url }); save(); $('n').value = ''; $('u').value = ''; render(); });
$('auto').checked = localStorage.getItem(AUTO) === '1'; $('auto').addEventListener('change', () => localStorage.setItem(AUTO, $('auto').checked ? '1' : '0'));
fetch('config.json').then(r => r.ok ? r.json() : null).catch(() => null).then(cfg => {
  if (cfg && Array.isArray(cfg.defaultServers) && !localStorage.getItem(KEY) && !servers.length) { servers = cfg.defaultServers.map(s => ({ name: s.name || '', url: norm(s.url) })).filter(s => s.url); save(); }
  render();
  const last = localStorage.getItem(LAST); if (localStorage.getItem(AUTO) === '1' && last && !location.hash.includes('pick')) { const s = servers.find(x => x.url === last); if (s) go(s); }
});

// ---- desktop app only: version, auto-update and version history (window.__TAURI__ exists only inside the Tauri shell) ----
const inv = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
if (inv) {
  const msg = t => { $('upd').hidden = false; $('updmsg').textContent = t; };
  let repo = 'j3tus/voxel-realms';
  fetch('config.json').then(r => r.json()).then(c => { if (c.repo) repo = c.repo; }).catch(() => {});
  inv('app_version').then(v => { $('ver').hidden = false; $('vtxt').textContent = 'App v' + v; });
  async function check(manual) {
    if (manual) msg('Checking for updates…');
    try {
      const u = await inv('check_update');
      if (u) { msg(`Version ${u.version} is available.`); $('updbtn').hidden = false; $('updbtn').onclick = async () => { $('updbtn').hidden = true; msg('Downloading and installing… the app will restart.'); try { await inv('install_update'); } catch (e) { msg('Update failed: ' + e); } }; }
      else if (manual) msg("You're up to date.");
    } catch (e) { if (manual) msg('Could not check for updates: ' + e); }
  }
  $('chk').addEventListener('click', e => { e.preventDefault(); check(true); });
  check(false);
  $('hist').addEventListener('click', async e => {
    e.preventDefault(); const box = $('histbox'); box.hidden = !box.hidden; if (box.hidden) return;
    const list = $('histlist'); list.textContent = 'Loading…';
    try {
      const rels = await (await fetch(`https://api.github.com/repos/${repo}/releases?per_page=20`)).json(); list.textContent = '';
      if (!Array.isArray(rels) || !rels.length) { list.textContent = 'No published releases yet.'; return; }
      for (const r of rels) { const d = document.createElement('div'); d.className = 'rel'; const b = document.createElement('b'); b.textContent = r.name || r.tag_name; const s = document.createElement('small'); s.textContent = (r.published_at || '').slice(0, 10); const p = document.createElement('pre'); p.textContent = (r.body || '').trim() || 'No notes.'; d.append(b, s, p); list.append(d); }
    } catch { list.textContent = 'Could not load version history (offline?).'; }
  });
}
