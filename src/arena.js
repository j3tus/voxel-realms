// Client side of the multiplayer minigames: Gun Arena (pvp) and Spleef. The server is authoritative - this only sends intent
// (shoot / reload), predicts nothing about damage, and renders the HUD, tracers and kill feed it is told about.
import { WEAPONS, MAX_HP, ZONES } from '../shared/weapons.js';

export const ARENA_MODES = ['pvp', 'tdm', 'gungame', 'zombies', 'royale', 'ctf', 'hide', 'snd', 'bedwars', 'raid', 'td', 'parkour', 'spleef'];
const FPS = ['pvp', 'tdm', 'gungame', 'zombies', 'royale', 'ctf', 'hide', 'snd', 'bedwars', 'raid', 'td'];
const TEAMY = ['tdm', 'ctf', 'snd', 'bedwars'];
const TEAM_COL = ['#ff6b6b', '#5aa9ff'], TEAM_NAME = ['RED', 'BLUE'];

export function createArena(ctx) {
  const { THREE, scene, camera, canvas } = ctx;
  const st = { ads: false, zk: 1, rec: 0, gw: -1, team: 0, mg: null, hp: MAX_HP, ammo: WEAPONS.map(w => w.mag), w: 0, died: null, deadAt: 0, corpses: [], dmgNums: [], indic: [], reloadUntil: 0, lastShot: 0, down: false, alive: true, tracers: [], feed: [] };
  const el = (tag, css, parent = document.body) => { const e = document.createElement(tag); e.style.cssText = css; parent.append(e); return e; };
  const base = 'position:fixed;z-index:6;pointer-events:none;font:600 14px system-ui,sans-serif;color:#fff;text-shadow:0 1px 3px #000a;';
  const root = el('div', 'display:none');
  const banner = el('div', base + 'top:14px;left:50%;transform:translateX(-50%);text-align:center;font-size:18px;background:#0008;padding:6px 16px;border-radius:10px;backdrop-filter:blur(4px)', root);
  const board = el('div', base + 'top:14px;right:14px;min-width:150px;background:#0007;padding:8px 10px;border-radius:10px;font-size:13px', root);
  const feed = el('div', base + 'top:150px;right:14px;text-align:right;font-size:13px', root);
  const ammo = el('div', base + 'bottom:22px;right:22px;text-align:right;font-size:26px;background:#0007;padding:8px 14px;border-radius:12px', root);
  const TOUCH = document.body.classList.contains('touch') || matchMedia('(pointer:coarse)').matches;
  if (TOUCH) { ammo.style.cssText += 'bottom:auto;top:56px;right:auto;left:50%;transform:translateX(-50%);font-size:20px;padding:6px 12px;pointer-events:auto;'; feed.style.top = '112px'; board.style.cssText += 'top:112px;min-width:120px;font-size:11px;padding:5px 8px;'; ammo.addEventListener('pointerdown', e => { e.preventDefault(); nextWeapon(); }); }
  const bossBar = el('div', base + 'top:62px;left:50%;transform:translateX(-50%);width:min(60vw,420px);height:16px;background:#000a;border:2px solid #fff6;border-radius:9px;overflow:hidden;display:none', root);
  const bossFill = el('div', 'height:100%;width:100%;background:#c04bff;transition:width .2s', bossBar);
  const cross = el('div', base + 'top:50%;left:50%;width:22px;height:22px;transform:translate(-50%,-50%);', root);
  cross.innerHTML = '<i style="position:absolute;left:10px;top:0;width:2px;height:7px;background:#fff;box-shadow:0 0 2px #000"></i><i style="position:absolute;left:10px;bottom:0;width:2px;height:7px;background:#fff;box-shadow:0 0 2px #000"></i><i style="position:absolute;top:10px;left:0;height:2px;width:7px;background:#fff;box-shadow:0 0 2px #000"></i><i style="position:absolute;top:10px;right:0;height:2px;width:7px;background:#fff;box-shadow:0 0 2px #000"></i>';
  const mark = el('div', base + 'top:50%;left:50%;transform:translate(-50%,-50%) rotate(45deg);width:26px;height:26px;border:2px solid #fff;opacity:0;transition:opacity .15s', root);
  const dead = el('div', base + 'inset:0;display:none;place-items:center;font-size:34px;background:#4008', root);
  dead.style.cssText += 'background:radial-gradient(ellipse at 50% 50%,rgba(60,0,0,.35),rgba(20,0,0,.82));backdrop-filter:grayscale(.85);';
  const card = el('div', 'text-align:center;font-family:inherit;text-shadow:0 2px 10px #000', dead);
  const hit = (css, parent = root) => el('div', base + css, parent);
  const dmgNum = hit('top:46%;left:50%;transform:translate(-50%,-50%);font-size:22px;font-weight:800;opacity:0;transition:transform .7s ease-out,opacity .7s ease-out;');
  const vign = hit('inset:0;background:radial-gradient(ellipse at center,transparent 45%,rgba(190,0,0,.85));opacity:0;transition:opacity .5s;');
  const indicPool = Array.from({ length: 5 }, () => { const d = hit('left:50%;top:50%;width:300px;height:300px;margin:-150px 0 0 -150px;border-radius:50%;opacity:0;background:conic-gradient(from -18deg,rgba(255,40,40,.9) 0 36deg,transparent 36deg);-webkit-mask:radial-gradient(circle,transparent 58%,#000 60%);mask:radial-gradient(circle,transparent 58%,#000 60%);'); return d; });
  let indicI = 0, dnSum = 0, dnT = 0;
  function showDamageNumber(n, zone, kill) {
    const now = performance.now(); dnSum = now - dnT < 280 ? dnSum + n : n; dnT = now; const head = zone === 'head';
    dmgNum.style.transition = 'none'; dmgNum.style.transform = 'translate(-50%,-50%)'; dmgNum.style.opacity = 1; dmgNum.style.color = kill ? '#ff4d4d' : head ? '#ffd75e' : '#fff'; dmgNum.style.fontSize = (head ? 30 : 22) + 'px'; dmgNum.textContent = (kill ? 'KILL ' : head ? 'HEADSHOT ' : '') + Math.round(dnSum);
    void dmgNum.offsetWidth; dmgNum.style.transition = 'transform .8s ease-out,opacity .8s ease-in'; dmgNum.style.transform = 'translate(-50%,-' + (120 + (Math.random() * 30 | 0)) + '%)'; dmgNum.style.opacity = 0;
  }
  function damageIndicator(from, amt) {
    vign.style.transition = 'none'; vign.style.opacity = Math.min(1, .35 + amt / 60); void vign.offsetWidth; vign.style.transition = 'opacity .9s ease-out'; vign.style.opacity = st.hp < 30 ? .5 : 0;
    if (!from) return; const P = ctx.P, dx = from[0] - P.x, dz = from[1] - P.z, fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
    const rot = Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz) * 180 / Math.PI, d = indicPool[indicI++ % indicPool.length];
    d.style.transition = 'none'; d.style.transform = 'rotate(' + rot.toFixed(0) + 'deg)'; d.style.opacity = 1; void d.offsetWidth; d.style.transition = 'opacity 1.4s ease-out'; d.style.opacity = 0;
  }
  const esc = s => String(s).replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));
  function renderDeathCard() {
    const d = st.died, m = st.mg; if (!d) { card.innerHTML = '<div style="font-size:34px">' + (m && m.kind === 'zombies' ? 'Down - revived next wave' : m && m.kind === 'hide' ? 'Found!' : 'Eliminated') + '</div>'; return; }
    const left = Math.max(0, d.ms - (performance.now() - st.deadAt)) / 1000, pct = Math.max(0, Math.min(100, d.khp / MAX_HP * 100));
    card.innerHTML = '<div style="font-size:15px;letter-spacing:.3em;opacity:.75">ELIMINATED BY</div><div style="font-size:40px;font-weight:800;margin:4px 0">' + esc(d.by || 'the void') + '</div>'
      + (d.by ? '<div style="font-size:16px;opacity:.9">' + esc(d.weapon) + (d.hs ? ' &middot; <b style="color:#ffd75e">HEADSHOT</b>' : '') + ' &middot; ' + d.dist + ' m</div><div style="margin:10px auto 0;width:200px;height:8px;background:#0008;border-radius:5px;overflow:hidden"><i style="display:block;height:100%;width:' + pct + '%;background:#6ee7a8"></i></div><div style="font-size:12px;opacity:.7;margin-top:3px">' + esc(d.by) + ' has ' + d.khp + ' HP left</div>' : '')
      + '<div style="margin-top:18px;font-size:18px">Respawning in <b>' + left.toFixed(1) + '</b></div>';
  }
  // bullet holes: a pooled InstancedMesh of small oriented quads that stay for ~30 s and then shrink away
  const HOLES = 220, holeTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, 'rgba(0,0,0,.95)'); gr.addColorStop(.35, 'rgba(10,8,6,.85)'); gr.addColorStop(.62, 'rgba(30,24,18,.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 2; for (let i = 0; i < 6; i++) { const a = i * 1.05 + Math.random() * .4; g.beginPath(); g.moveTo(32, 32); g.lineTo(32 + Math.cos(a) * (18 + Math.random() * 12), 32 + Math.sin(a) * (18 + Math.random() * 12)); g.stroke(); }
    const t = new THREE.CanvasTexture(c); return t; })();
  const holes = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: holeTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), HOLES);
  holes.frustumCulled = false; holes.count = 0; scene.add(holes); const holeAge = new Float32Array(HOLES), holeM = new THREE.Matrix4(), holeQ = new THREE.Quaternion(), holeP = new THREE.Vector3(), holeS = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1); let holeN = 0, holeNext = 0;
  function addHole(x, y, z, nx, ny, nz, size) {
    const i = holeNext; holeNext = (holeNext + 1) % HOLES; holeN = Math.min(HOLES, holeN + 1); holes.count = holeN;
    holeQ.setFromUnitVectors(Z, holeP.set(nx, ny, nz)); const spin = new THREE.Quaternion().setFromAxisAngle(Z, Math.random() * 6.283); holeQ.multiply(spin);
    holeP.set(x + nx * .012, y + ny * .012, z + nz * .012); holeS.set(size, size, size); holes.setMatrixAt(i, holeM.compose(holeP, holeQ, holeS)); holes.instanceMatrix.needsUpdate = true; holeAge[i] = 0; holes._s = holes._s || new Float32Array(HOLES); holes._s[i] = size; holes._q = holes._q || new Array(HOLES); holes._q[i] = holeQ.clone(); holes._p = holes._p || new Array(HOLES); holes._p[i] = holeP.clone();
  }
  function updateHoles(dt) { let dirty = false; for (let i = 0; i < holeN; i++) { if (!holeAge[i] && holeAge[i] !== 0) continue; holeAge[i] += dt; if (holeAge[i] > 26 && holes._s[i] > 0) { const k = Math.max(0, 1 - (holeAge[i] - 26) / 4); holeS.set(holes._s[i] * k, holes._s[i] * k, holes._s[i] * k); holes.setMatrixAt(i, holeM.compose(holes._p[i], holes._q[i], holeS)); dirty = true; if (k === 0) holes._s[i] = 0; } } if (dirty) holes.instanceMatrix.needsUpdate = true; }
  /** a tracer ended at (x,y,z) travelling along (dx,dy,dz): work out what it hit and which way the surface faces, then show the effect */
  function impact(x, y, z, dx, dy, dz, dist) {
    if (!ctx.blockAt) return; const solid = (px, py, pz) => ctx.blockAt(px, py, pz) > 0 && ctx.blockAt(px, py, pz) !== 7;
    let ex = x, ey = y, ez = z; if (!solid(ex, ey, ez)) { ex += dx * .15; ey += dy * .15; ez += dz * .15; } if (!solid(ex, ey, ez)) return; // ended in the air (max range)
    let px = ex, py = ey, pz = ez, t = 0; while (t < .6 && solid(px, py, pz)) { t += .04; px = ex - dx * t; py = ey - dy * t; pz = ez - dz * t; }
    const c0 = [Math.floor(px), Math.floor(py), Math.floor(pz)], c1 = [Math.floor(ex - dx * (t - .04)), Math.floor(ey - dy * (t - .04)), Math.floor(ez - dz * (t - .04))]; let n = [c0[0] - c1[0], c0[1] - c1[1], c0[2] - c1[2]];
    if (Math.abs(n[0]) + Math.abs(n[1]) + Math.abs(n[2]) !== 1) { const a = [Math.abs(dx), Math.abs(dy), Math.abs(dz)], k = a.indexOf(Math.max(...a)); n = [0, 0, 0]; n[k] = -Math.sign([dx, dy, dz][k]) || 1; }
    const bid = ctx.blockAt(c1[0], c1[1], c1[2]) || ctx.blockAt(ex, ey, ez);
    // exact point on the face
    const hx = n[0] ? (n[0] > 0 ? c1[0] + 1 : c1[0]) : px, hy = n[1] ? (n[1] > 0 ? c1[1] + 1 : c1[1]) : py, hz = n[2] ? (n[2] > 0 ? c1[2] + 1 : c1[2]) : pz;
    if (ctx.impactFx) ctx.impactFx(hx, hy, hz, n[0], n[1], n[2], bid, dist);
    const kind = ctx.matKind ? ctx.matKind(bid) : 'stone'; if (kind !== 'glass' || Math.random() < .5) addHole(hx, hy, hz, n[0], n[1], n[2], .16 + Math.random() * .1);
  }
  // corpses: a fallen copy of the avatar + a blood pool that fades
  function spawnCorpse(id, x, y, z, yaw) {
    const o = ctx.other && ctx.other(id); if (!o || !o.mesh) return; const c = o.mesh.clone(true); c.position.set(x, y, z); c.rotation.set(0, o.mesh.rotation.y, 0); c.traverse(n => { if (n.isSprite) n.visible = false; });
    scene.add(c); const pool = new THREE.Mesh(new THREE.CircleGeometry(.9, 20), new THREE.MeshBasicMaterial({ color: 0x5a0709, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); pool.rotation.x = -Math.PI / 2; pool.position.set(x, y + .03, z); scene.add(pool);
    st.corpses.push({ c, pool, t: 0, x, y, z, tilt: Math.PI / 2, side: Math.random() < .5 ? 1 : -1, rig: c.rig || o.mesh.rig }); o.mesh.visible = false; o.hiddenUntil = performance.now() + 3200;
  }
  function updateCorpses(dt) {
    for (let i = st.corpses.length - 1; i >= 0; i--) {
      const k = st.corpses[i]; k.t += dt; const f = Math.min(1, k.t / .55), ease = 1 - (1 - f) * (1 - f);
      k.c.rotation.x = -k.tilt * ease; k.c.rotation.z = k.side * .35 * ease; k.c.position.y = k.y - .35 * ease + (f < 1 ? Math.sin(f * 3.14) * .25 : 0);
      if (k.rig && f < 1) { for (const l of ['armL', 'armR', 'legL', 'legR']) if (k.rig[l]) k.rig[l].rotation.x += ((Math.random() - .5) * 1.4 - k.rig[l].rotation.x) * .3; }
      k.pool.material.opacity = Math.min(.75, k.t * .5) * (k.t > 6 ? Math.max(0, 1 - (k.t - 6) / 1.5) : 1); k.pool.scale.setScalar(.4 + Math.min(1, k.t / 2.5) * .9);
      if (k.t > 7.5) { scene.remove(k.c); scene.remove(k.pool); k.pool.geometry.dispose(); k.pool.material.dispose(); st.corpses.splice(i, 1); }
    }
  }

  /* ---- first-person viewmodel: detailed weapons + animated arms ---- */
  const gun = new THREE.Group(); gun.visible = false; camera.add(gun); gun.position.set(.28, -.26, -.5);
  if (!camera.parent) scene.add(camera);
  const cvTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
  const brushed = cvTex(128, 128, (x, w, h) => { x.fillStyle = '#9a9ea6'; x.fillRect(0, 0, w, h); for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(${Math.random() < .5 ? '255,255,255' : '0,0,0'},${Math.random() * .12})`; x.fillRect(0, Math.random() * h, w, 1); } });
  const stipple = cvTex(64, 64, (x, w, h) => { x.fillStyle = '#8c8f95'; x.fillRect(0, 0, w, h); for (let i = 0; i < 420; i++) { x.fillStyle = `rgba(0,0,0,${.15 + Math.random() * .3})`; x.fillRect(Math.random() * w, Math.random() * h, 2, 2); } });
  const grain = cvTex(128, 64, (x, w, h) => { x.fillStyle = '#b08256'; x.fillRect(0, 0, w, h); for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(${Math.random() < .5 ? '60,30,10' : '240,200,150'},${Math.random() * .18})`; x.fillRect(0, Math.random() * h, w, 1 + Math.random() * 2); } });
  const M = (c, r, m, map) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, map: map || null });
  const gunMetal = M(0x40444b, .36, .85, brushed), blued = M(0x1a1c21, .3, .9, brushed), polymer = M(0x2b2e33, .8, .05, stipple), wood = M(0x7a5230, .7, 0, grain), white = M(0xf2f2f2, .5, 0), brass = M(0xb08a3a, .35, .9);
  const redLens = new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff2020, emissiveIntensity: 1.2, roughness: .2 }), glass = new THREE.MeshStandardMaterial({ color: 0x4a74a8, emissive: 0x16304f, roughness: .05, metalness: .4, transparent: true, opacity: .85 });
  const sleeveM = M(0x3a4636, .9, 0, stipple), gloveM = M(0x17181b, .65, .1, stipple), cuffM = M(0x222a20, .9, 0);
  const flashMat = new THREE.MeshBasicMaterial({ map: cvTex(64, 64, (x, w, h) => { const g = x.createRadialGradient(32, 32, 1, 32, 32, 30); g.addColorStop(0, 'rgba(255,255,230,1)'); g.addColorStop(.25, 'rgba(255,214,120,.95)'); g.addColorStop(1, 'rgba(255,120,30,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(255,230,160,.9)'; x.lineWidth = 3; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + .2; x.beginPath(); x.moveTo(32, 32); x.lineTo(32 + Math.cos(a) * 31, 32 + Math.sin(a) * 31); x.stroke(); } }), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const flash = new THREE.Mesh(new THREE.PlaneGeometry(.34, .34), flashMat); flash.renderOrder = 10;
  const wg = new THREE.Group(); gun.add(wg); // the weapon itself (rebuilt on weapon change); arms live on `gun` so they persist
  const bx = (w, h, d, x, y, z, m, parent = wg, rx = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.rotation.x = rx; parent.add(b); return b; };
  const cy = (r, len, x, y, z, m, parent = wg, r2 = r) => { const b = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, len, 14), m); b.rotation.x = Math.PI / 2; b.position.set(x, y, z); parent.add(b); return b; };
  const sub = (x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); wg.add(g); return g; };
  let spec = null, builtFor = -1;
  function buildGun(i) {
    if (i === builtFor) return; if (builtFor >= 0) st.equip = 1; builtFor = i;
    for (const c of [...wg.children]) { wg.remove(c); c.traverse(n => { if (n.geometry) n.geometry.dispose(); }); }
    const id = WEAPONS[i].id; let mag = null, pump = null, bolt = null, muzzle, gripR, gripL, magPt;
    if (id === 'pistol') {
      bx(.044, .05, .21, 0, .032, -.11, blued); for (let k = 0; k < 5; k++) bx(.046, .046, .006, 0, .034, -.015 - k * .012, gunMetal); bx(.03, .004, .06, .0, .058, -.1, M(0x050505, .9, 0)); // slide, serrations, ejection port
      bx(.04, .028, .2, 0, -.005, -.105, polymer); bx(.042, .11, .062, 0, -.065, .0, polymer, wg, .22); bx(.03, .008, .07, 0, -.04, -.075, polymer); bx(.03, .03, .008, 0, -.052, -.108, polymer); bx(.008, .024, .01, 0, -.036, -.058, gunMetal); // frame, grip, trigger guard, trigger
      cy(.0105, .03, 0, .034, -.222, gunMetal); bx(.006, .014, .008, 0, .062, -.205, white); bx(.006, .01, .008, -.012, .062, -.012, white); bx(.006, .01, .008, .012, .062, -.012, white); bx(.012, .004, .09, 0, .0, -.13, gunMetal); // sights, rail
      mag = sub(0, -.062, .006); mag.rotation.x = .22; bx(.036, .09, .05, 0, -.01, 0, blued, mag); bx(.04, .012, .056, 0, -.062, 0, polymer, mag); muzzle = -.245; gripR = [0, -.06, .012]; gripL = [-.012, -.09, .034]; magPt = [0, -.2, .02];
    } else if (id === 'rifle') {
      bx(.058, .066, .3, 0, .022, -.1, blued); bx(.056, .052, .22, 0, -.034, -.06, gunMetal); bx(.06, .02, .04, 0, .0, -.2, polymer); bx(.064, .068, .3, 0, .01, -.4, polymer); bx(.03, .012, .32, 0, .052, -.4, gunMetal); for (let k = 0; k < 8; k++) bx(.03, .008, .012, 0, .06, -.27 - k * .04, gunMetal); // receivers, handguard, rail + teeth
      bx(.05, .012, .26, 0, -.028, -.4, gunMetal); cy(.009, .16, 0, .014, -.62, blued); cy(.014, .055, 0, .014, -.7, gunMetal); for (let k = 0; k < 3; k++) cy(.016, .008, 0, .014, -.69 - k * .012, blued); bx(.008, .04, .008, 0, .07, -.62, blued); bx(.02, .006, .02, 0, .046, -.62, blued); // barrel, brake, front sight
      bx(.05, .008, .09, 0, .066, -.12, gunMetal); bx(.042, .052, .07, 0, .092, -.12, blued); bx(.032, .034, .004, 0, .094, -.158, redLens); bx(.04, .046, .004, 0, .092, -.082, glass); // red-dot optic on its mount
      bx(.05, .088, .2, 0, -.008, .18, polymer); cy(.016, .14, 0, .02, .1, gunMetal); bx(.052, .012, .06, 0, -.056, .27, polymer); bx(.044, .1, .06, 0, -.095, .045, polymer, wg, .3); bx(.03, .008, .07, 0, -.06, -.025, polymer); bx(.008, .022, .01, 0, -.04, -.005, gunMetal); bx(.05, .012, .03, 0, .06, .02, gunMetal); // stock, grip, trigger, charging handle
      mag = sub(0, -.05, -.1); mag.rotation.x = -.1; bx(.042, .1, .062, 0, -.05, 0, blued, mag); bx(.042, .06, .062, 0, -.12, -.014, blued, mag, -.2); bx(.046, .01, .066, 0, -.0, 0, gunMetal, mag); muzzle = -.73; gripR = [0, -.092, .05]; gripL = [0, -.05, -.42]; magPt = [0, -.24, -.08];
    } else if (id === 'shotgun') {
      bx(.058, .07, .26, 0, 0, -.05, blued); bx(.04, .012, .1, 0, .04, -.1, gunMetal); cy(.014, .56, 0, .02, -.45, blued); cy(.013, .46, 0, -.016, -.4, gunMetal); cy(.016, .02, 0, -.016, -.64, gunMetal); // receiver, barrel, magazine tube
      pump = sub(0, -.014, -.38); bx(.056, .05, .17, 0, 0, 0, wood, pump); for (let k = 0; k < 5; k++) bx(.058, .008, .01, 0, -.027, -.06 + k * .03, polymer, pump);
      bx(.05, .1, .26, 0, -.012, .2, wood, wg, -.07); bx(.054, .11, .02, 0, -.02, .33, polymer, wg, -.07); bx(.042, .09, .05, 0, -.068, .06, wood, wg, .25); bx(.02, .008, .08, 0, -.04, -.01, polymer); bx(.008, .02, .01, 0, -.03, .0, gunMetal); // stock, butt pad, grip
      bx(.006, .012, .006, 0, .036, -.73, white); bx(.014, .03, .12, 0, .045, -.03, gunMetal); bx(.04, .02, .05, 0, -.045, -.05, polymer); // bead, ejection port, loading gate
      muzzle = -.75; gripR = [0, -.066, .065]; gripL = [0, -.012, -.38]; magPt = [0, -.12, -.1];
    } else {
      bx(.052, .075, .3, 0, 0, -.05, blued); bx(.058, .02, .1, 0, .045, -.05, gunMetal); cy(.015, .6, 0, .014, -.62, gunMetal); cy(.022, .075, 0, .014, -.94, blued); for (let k = 0; k < 3; k++) bx(.048, .004, .014, 0, .014, -.92 - k * .02, M(0x050505, .9, 0)); // receiver, barrel, muzzle brake
      bx(.056, .058, .32, 0, -.008, -.4, polymer); bx(.012, .012, .2, -.028, -.05, -.5, gunMetal); bx(.012, .012, .2, .028, -.05, -.5, gunMetal); // handguard, folded bipod
      cy(.026, .26, 0, .088, -.06, blued); cy(.036, .07, 0, .088, -.22, blued, wg, .033); cy(.031, .06, 0, .088, .1, blued); cy(.019, .004, 0, .088, -.256, glass); bx(.02, .026, .02, 0, .12, -.06, gunMetal); bx(.026, .04, .016, 0, .055, -.12, gunMetal); bx(.026, .04, .016, 0, .055, .0, gunMetal); // scope, rings
      bolt = sub(0, .018, .035); bx(.018, .018, .09, 0, 0, 0, gunMetal, bolt); bx(.07, .012, .014, .04, 0, .03, gunMetal, bolt); const kn = new THREE.Mesh(new THREE.SphereGeometry(.017, 10, 8), polymer); kn.position.set(.078, 0, .03); bolt.add(kn); // bolt handle + knob
      bx(.054, .1, .32, 0, -.02, .22, polymer, wg, -.05); bx(.05, .04, .18, 0, .04, .2, polymer); bx(.044, .1, .06, 0, -.092, .07, polymer, wg, .3); bx(.008, .022, .01, 0, -.04, .02, gunMetal);
      mag = sub(0, -.06, -.04); bx(.04, .08, .1, 0, -.02, 0, blued, mag); muzzle = -.98; gripR = [0, -.078, .075]; gripL = [0, -.03, -.42]; magPt = [0, -.2, -.04];
    }
    wg.add(flash); flash.position.set(0, .016, muzzle);
    spec = { sightY: { pistol: .066, rifle: .094, shotgun: .042, sniper: .088 }[id], mag, pump, bolt, gripR, gripL, magPt, magY: mag ? mag.position.y : 0, pumpZ: pump ? pump.position.z : 0, boltZ: bolt ? bolt.position.z : 0, id };
  }
  // arms: shoulder -> elbow -> hand, two sleeve segments plus a gloved hand, re-aimed every frame so they follow the weapon
  const Zv = new THREE.Vector3(0, 0, 1), vA = new THREE.Vector3(), vB = new THREE.Vector3(), vD = new THREE.Vector3();
  const segs = [];
  const mkArm = () => { const up = new THREE.Mesh(new THREE.BoxGeometry(.095, .095, 1), sleeveM), fo = new THREE.Mesh(new THREE.BoxGeometry(.085, .085, 1), sleeveM), cuff = new THREE.Mesh(new THREE.BoxGeometry(.09, .09, .03), cuffM), hand = new THREE.Mesh(new THREE.BoxGeometry(.078, .066, .12), gloveM), thumb = new THREE.Mesh(new THREE.BoxGeometry(.03, .03, .07), gloveM); for (const m of [up, fo, cuff, hand, thumb]) { gun.add(m); m.frustumCulled = false; } segs.push(up, fo, cuff, hand, thumb); return { up, fo, cuff, hand, thumb, elbowSide: 0 }; };
  const armR = mkArm(), armL = mkArm(); armR.elbowSide = .09; armL.elbowSide = -.09;
  const seg = (m, a, b, len) => { vD.subVectors(b, a); const l = vD.length() || 1e-3; m.position.copy(a).addScaledVector(vD, .5); m.quaternion.setFromUnitVectors(Zv, vD.multiplyScalar(1 / l)); if (len) m.scale.z = l; return l; };
  function poseArm(arm, shoulder, hand, roll) {
    vA.set(shoulder[0], shoulder[1], shoulder[2]); vB.set(hand[0], hand[1], hand[2]);
    const el = new THREE.Vector3().addVectors(vA, vB).multiplyScalar(.5); el.y -= .07; el.x += arm.elbowSide; el.z += .04;
    seg(arm.up, vA, el, true); seg(arm.fo, el, vB, true); const fd = new THREE.Vector3().subVectors(vB, el).normalize();
    arm.cuff.position.copy(vB).addScaledVector(fd, -.075); arm.cuff.quaternion.setFromUnitVectors(Zv, fd);
    arm.hand.position.copy(vB).addScaledVector(fd, .0); arm.hand.quaternion.setFromUnitVectors(Zv, fd); arm.hand.rotateZ(roll || 0);
    arm.thumb.position.copy(vB).add(new THREE.Vector3(-Math.sign(arm.elbowSide) * .03, .04, -.02)); arm.thumb.quaternion.copy(arm.hand.quaternion);
  }
  const SH_R = [.2, -.46, .62], SH_L = [-.3, -.5, .6];
  const L3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  /** per-frame viewmodel animation: bob, sway, sprint/ADS poses, equip, recoil, weapon cycling, and the reload sequence with a magazine swap */
  const vm = { bobT: 0, lyaw: 0, lpit: 0, sx: 0, sy: 0, cyc: 0 };
  function animateViewmodel(dt) {
    if (!spec) return; const P = ctx.P, kk = Math.min(1, dt * 14), speed = Math.hypot(P.vx || 0, P.vz || 0), moving = P.onGround && speed > 1, amp = moving ? Math.min(1, speed / 5) : 0, now = performance.now();
    vm.bobT += dt * (speed * 1.5 + .6); let dyaw = P.yaw - vm.lyaw; dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw)); const dpit = P.pitch - vm.lpit; vm.lyaw = P.yaw; vm.lpit = P.pitch;
    vm.sx += (Math.max(-.06, Math.min(.06, -dyaw * 1.6)) - vm.sx) * Math.min(1, dt * 9); vm.sy += (Math.max(-.05, Math.min(.05, -dpit * 1.6)) - vm.sy) * Math.min(1, dt * 9);
    st.vk = Math.max(0, (st.vk || 0) - dt * 11); st.equip = Math.max(0, (st.equip || 0) - dt * 3.6); vm.cyc = Math.max(0, vm.cyc - dt * 2.2);
    const reloadMs = st.reloadMs || 2000, rp = now < st.reloadUntil ? 1 - (st.reloadUntil - now) / reloadMs : -1, sprint = speed > 6.2 && P.onGround && !st.ads && rp < 0, ads = st.ads;
    const bob = ads ? .15 : 1, tx = (ads ? 0 : sprint ? .16 : .28) + Math.cos(vm.bobT) * .007 * amp * bob + vm.sx, ty = (ads ? -spec.sightY : sprint ? -.33 : -.26) + Math.abs(Math.sin(vm.bobT)) * .012 * amp * bob + vm.sy - st.equip * .3;
    gun.position.x += (tx - gun.position.x) * kk; gun.position.y += (ty - gun.position.y) * kk; gun.position.z += ((sprint ? -.44 : -.5) + (st.vk || 0) * .06 - gun.position.z) * Math.min(1, dt * 18);
    let rx = (st.vk || 0) * .1 + st.equip * 1 + (sprint ? -.32 : 0), ry = (sprint ? .6 : 0) + vm.sx * 1.2, rz = (sprint ? -.35 : 0) - vm.sx * 1.6 + Math.sin(vm.bobT) * .006 * amp;
    let hl = spec.gripL, extraR = 0;
    if (rp >= 0) { // reload: tilt, left hand to the magazine, old mag drops, new mag rises, slap, return
      const e = t => t * t * (3 - 2 * t), p = rp, tilt = p < .15 ? e(p / .15) : p > .85 ? 1 - e((p - .85) / .15) : 1; rx += .18 * tilt; rz += (spec.id === 'shotgun' ? -.15 : -.5) * tilt; ry += .18 * tilt;
      if (spec.id === 'shotgun') { hl = L3(spec.gripL, spec.magPt, tilt); const sh = p > .15 && p < .85 ? Math.sin((p - .15) / .7 * Math.PI * 6) : 0; hl = L3(hl, [0, -.14, -.05], Math.max(0, sh) * .5); }
      else { hl = p < .22 ? L3(spec.gripL, spec.magPt, e(p / .22)) : p < .7 ? spec.magPt : L3(spec.magPt, spec.gripL, e((p - .7) / .3)); if (spec.mag) { spec.mag.visible = !(p > .3 && p < .5); const drop = p < .3 ? 0 : p < .5 ? 1 : 1 - e((p - .5) / .2); spec.mag.position.y = spec.magY - drop * .25 + (p < .3 ? 0 : 0); if (p > .3 && p < .5) spec.mag.visible = false; } }
      if (spec.bolt) { const b = p < .12 ? e(p / .12) : p < .2 ? 1 : p < .3 ? 1 - e((p - .2) / .1) * 0 : p > .78 && p < .9 ? 1 : 0; spec.bolt.rotation.z = -b * 1.1; spec.bolt.position.z = spec.boltZ + (p > .8 ? (p < .9 ? (p - .8) * 1.2 : (1 - p) * 1.2) : 0); }
      extraR = p > .7 && p < .8 ? Math.sin((p - .7) / .1 * Math.PI) * .02 : 0;
    } else if (spec.mag) { spec.mag.visible = true; spec.mag.position.y = spec.magY; if (spec.bolt) spec.bolt.rotation.z = 0; }
    if (spec.pump && rp < 0) spec.pump.position.z = spec.pumpZ + Math.sin(Math.min(1, vm.cyc) * Math.PI) * .09;
    if (spec.bolt && rp < 0) { spec.bolt.position.z = spec.boltZ + Math.sin(Math.min(1, vm.cyc) * Math.PI) * .07; spec.bolt.rotation.z = -Math.sin(Math.min(1, vm.cyc) * Math.PI) * .9; }
    gun.rotation.x += (rx - gun.rotation.x) * kk; gun.rotation.y += (ry - gun.rotation.y) * kk; gun.rotation.z += (rz - gun.rotation.z) * kk;
    if (spec.pump) hl = L3(hl, [0, spec.gripL[1], spec.pumpZ + (spec.pump.position.z - spec.pumpZ)], rp < 0 ? 1 : 0);
    poseArm(armR, SH_R, [spec.gripR[0], spec.gripR[1], spec.gripR[2] + extraR], 0); poseArm(armL, SH_L, hl, .15);
  }
  const scope = el('div', 'position:fixed;inset:0;z-index:5;pointer-events:none;display:none;background:radial-gradient(circle at 50% 50%,transparent 0,transparent 27vh,#000 27.3vh)', document.body);
  el('div', 'position:absolute;left:0;right:0;top:50%;height:1px;background:#000c', scope); el('div', 'position:absolute;top:0;bottom:0;left:50%;width:1px;background:#000c', scope);

  const active = () => ARENA_MODES.includes(ctx.mode());
  const pvp = () => FPS.includes(ctx.mode());
  const fmt = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  // world-space visuals: Battle Royale zone wall and Capture-the-Flag flags
  const zoneWall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 220, 64, 1, true), new THREE.MeshBasicMaterial({ color: 0x4aa3ff, transparent: true, opacity: .22, side: THREE.DoubleSide, depthWrite: false, fog: false }));
  zoneWall.visible = false; zoneWall.frustumCulled = false; scene.add(zoneWall);
  const flagMeshes = [0, 1].map(t => { const g = new THREE.Group(), col = TEAM_COL[t];
    g.add(new THREE.Mesh(new THREE.BoxGeometry(.12, 3.2, .12), new THREE.MeshStandardMaterial({ color: 0xdddddd })));
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(1.3, .8, .06), new THREE.MeshBasicMaterial({ color: col })); cloth.position.set(.7, 2.6, 0); g.add(cloth);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(.5, .5, 60, 12, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .18, side: THREE.DoubleSide, depthWrite: false, fog: false })); beam.position.y = 30; g.add(beam);
    g.visible = false; scene.add(g); return g; });
  const siteBeam = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 40, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xffaa33, transparent: true, opacity: .2, side: THREE.DoubleSide, depthWrite: false, fog: false })); siteBeam.visible = false; scene.add(siteBeam);
  function world3d(m) {
    const sb = m && m.kind === 'snd' && m.site; siteBeam.visible = !!sb; if (sb) { siteBeam.position.set(m.site[0], m.site[1] + 18, m.site[2]); const pl = m.bomb.st === 'planted'; siteBeam.material.color.set(pl ? 0xff3b3b : 0xffaa33); siteBeam.material.opacity = pl ? .22 + .18 * Math.sin(performance.now() / 120) : .2; }
    const z = m && m.kind === 'royale' && m.state === 'play' ? m.zone : null; zoneWall.visible = !!z; if (z) { zoneWall.position.set(z.x, ctx.P.y + 40, z.z); zoneWall.scale.set(z.r, 1, z.r); }
    const fl = m && m.kind === 'ctf' ? m.flags : null; flagMeshes.forEach((g, t) => { g.visible = !!fl; if (fl) { const f = fl[t]; g.position.set(f.x, f.y - (f.c ? 1.5 : 0), f.z); g.children[1].rotation.y = performance.now() / 400; } });
  }
  const setH = (el, html) => { if (el._h !== html) { el._h = html; el.innerHTML = html; } };
  const setT = (el, txt) => { if (el._t !== txt) { el._t = txt; el.textContent = txt; } };
  const setD = (el, v) => { if (el.style.display !== v) el.style.display = v; };
  function hud() {
    const on = active() && ctx.inGame(); root.style.display = on ? 'block' : 'none'; document.body.classList.toggle('arena', active()); document.body.classList.toggle('arena-gun', on && pvp() && ctx.mode() !== 'bedwars' && ctx.mode() !== 'td'); document.body.classList.toggle('arena-builds', on && (ctx.mode() === 'bedwars' || ctx.mode() === 'td'));
    gun.visible = on && pvp() && st.alive; if (!on) return;
    const m = st.mg, wp = WEAPONS[st.w];
    if (m) {
      const playLabel = { pvp: `First to ${m.goal} kills`, tdm: m.teams ? `<b style="color:${TEAM_COL[0]}">RED ${m.teams[0]}</b> &ndash; <b style="color:${TEAM_COL[1]}">${m.teams[1]} BLUE</b> &middot; first to ${m.goal}` : '', gungame: `Ladder: ${m.goal} weapons`, spleef: 'Last one standing',
        zombies: `Wave ${m.wave} &middot; ${m.left} left`, royale: `${m.alive} alive${m.zone ? ' &middot; zone ' + Math.round(m.zone.r) + 'm' : ''}`,
        ctf: m.teams ? `<b style="color:${TEAM_COL[0]}">RED ${m.teams[0]}</b> &ndash; <b style="color:${TEAM_COL[1]}">${m.teams[1]} BLUE</b> &middot; first to ${m.goal}` : '',
        hide: m.phase === 'hide' ? (m.seeker === ctx.myId() ? `Hold still - hiders scatter ${m.hideT}s` : `HIDE! ${m.hideT}s`) : (m.seeker === ctx.myId() ? 'Find them all!' : 'The seeker is hunting'),
        parkour: `Reach the diamond platform (${m.goal})`,
        snd: m.kind === 'snd' && m.teams && m.bomb ? `<b style="color:${TEAM_COL[0]}">ATK ${m.teams[0]}</b> &ndash; <b style="color:${TEAM_COL[1]}">${m.teams[1]} DEF</b> &middot; ` + (m.rs === 'post' ? 'next round...' : m.bomb.st === 'planted' ? `<b style="color:#ff6b6b">BOMB ${m.bomb.t}s</b>${m.bomb.df > 0 ? ' defusing ' + Math.round(m.bomb.df * 100) + '%' : ''}` : m.bomb.pl > 0 ? `planting ${Math.round(m.bomb.pl * 100)}%` : `round ${m.rt}s`) : '',
        raid: m.boss ? `Boss ${Math.round(m.boss.hp / m.boss.max * 100)}%${m.boss.phase ? ' &middot; ENRAGED' + (m.boss.phase > 1 ? ' x2' : '') : ''}` : 'Boss down!',
        td: m.core !== undefined ? `Wave ${m.wave}/${m.maxWave} &middot; core <b style="color:${m.core > 50 ? '#6ee7a8' : m.core > 25 ? '#ffd75e' : '#ff6b6b'}">${m.core}%</b> &middot; ${m.left} left &middot; turrets ${m.turrets} &middot; coins ${(m.board.find(r => r.id === ctx.myId()) || {}).c ?? 0} (gold block = ${m.cost})` : '',
        bedwars: m.beds ? `<span style="color:${TEAM_COL[0]}">RED bed ${m.beds[0] ? '&#9829;' : '&#10007;'}</span> &middot; <span style="color:${TEAM_COL[1]}">BLUE bed ${m.beds[1] ? '&#9829;' : '&#10007;'}</span>` : '' }[m.kind] || '';
      const label = { lobby: 'Waiting for players...', play: playLabel, end: `Winner: ${esc(m.winner)}` }[m.state];
      const title = { pvp: 'GUN ARENA', tdm: 'TEAM DEATHMATCH', gungame: 'GUN GAME', spleef: 'SPLEEF', zombies: 'ZOMBIES', royale: 'BATTLE ROYALE', ctf: 'CAPTURE THE FLAG', hide: 'HIDE & SEEK', snd: 'SEARCH & DESTROY', bedwars: 'BED WARS', raid: 'BOSS RAID', td: 'TOWER DEFENCE', parkour: 'PARKOUR' }[m.kind] || 'ARENA';
      setH(banner, `${title} &middot; ${label}${m.state !== 'end' ? ' &middot; ' + fmt(m.time) : ''}${TEAMY.includes(m.kind) ? ` &middot; you: <b style="color:${TEAM_COL[st.team]}">${TEAM_NAME[st.team]}</b>` : ''}`);
      setH(board, m.board.map((r, i) => `<div style="${TEAMY.includes(m.kind) ? 'border-left:3px solid ' + TEAM_COL[r.team] + ';padding-left:6px;' : ''}${r.id === ctx.myId() ? 'color:#ffd75e' : ''};${r.alive ? '' : 'opacity:.5'}">${i + 1}. ${r.name.replace(/</g, '&lt;')} <b style="float:right;margin-left:12px">${m.kind === 'spleef' || m.kind === 'royale' ? (r.alive ? 'alive' : 'out') : m.kind === 'gungame' ? `L${r.lv + 1} &middot; ${r.k}` : m.kind === 'parkour' ? `${r.k}/${m.goal}` : m.kind === 'hide' ? (r.id === m.seeker ? 'SEEKER' : r.alive ? 'hiding' : 'found') : r.k}</b></div>`).join(''));
    }
    setD(ammo, pvp() ? 'block' : 'none');
    const reloading = performance.now() < st.reloadUntil;
    setH(ammo, `<div style="font-size:12px;opacity:.8">${wp.name} &middot; ${st.gw === -2 ? 'unarmed' : st.gw >= 0 ? 'ladder weapon' : TOUCH ? 'tap to swap' : 'keys 1-4'}</div>${st.gw === -2 ? '&mdash;' : reloading ? 'Reloading...' : `${st.ammo[st.w]} <span style="font-size:14px;opacity:.7">/ ${wp.mag}</span>`}<div style="margin-top:5px;width:150px;height:9px;background:#0009;border-radius:5px;overflow:hidden;border:1px solid #fff3"><i style="display:block;height:100%;width:${Math.max(0, st.hp)}%;background:${st.hp > 60 ? '#6ee7a8' : st.hp > 30 ? '#ffd75e' : '#ff5555'};transition:width .15s"></i></div><div style="font-size:13px">&#9829; ${Math.max(0, Math.round(st.hp))}</div>`);
    setD(cross, pvp() && st.gw !== -2 ? 'block' : 'none');
    setD(dead, st.alive ? 'none' : 'grid'); if (!st.alive) renderDeathCard();
    world3d(m);
    const bb = m && m.kind === 'raid' && m.state === 'play' && m.boss; bossBar.style.display = bb ? 'block' : 'none'; if (bb) { bossFill.style.width = Math.max(0, bb.hp / bb.max * 100) + '%'; bossFill.style.background = bb.phase > 1 ? '#ff2d2d' : bb.phase ? '#ff8a3c' : '#c04bff'; }
  }

  const tracerPool = [];
  function tracer(from, to) {
    let l = tracerPool.pop();
    if (!l) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)); l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: .9 })); l.frustumCulled = false; }
    const a = l.geometry.attributes.position; a.array.set(from, 0); a.array.set(to, 3); a.needsUpdate = true; l.material.opacity = .9; scene.add(l); st.tracers.push({ l, t: 0 });
  }
  function shoot() {
    if (st.gw === -2) return;
    const wp = WEAPONS[st.w], now = performance.now();
    if (!pvp() || !st.alive || !st.mg || st.mg.state !== 'play' || now < st.reloadUntil || now - st.lastShot < wp.rate * 1000) return;
    if (st.ammo[st.w] <= 0) { if (ctx.dry) ctx.dry(); ctx.send({ t: 'reload', w: st.w }); return; }
    st.lastShot = now; st.ammo[st.w]--; const d = new THREE.Vector3(); camera.getWorldDirection(d);
    ctx.send({ t: 'shoot', w: st.w, dx: d.x, dy: d.y, dz: d.z, ads: st.ads });
    st.vk = 1; vm.cyc = 1; flash.rotation.z = Math.random() * 6.28; flash.scale.setScalar(.8 + Math.random() * .7); flashMat.opacity = 1; if (ctx.gun) ctx.gun(wp.id, 0, 0);
    // recoil: the view kicks up (and a little sideways), then recovers when you stop firing
    const k = wp.kick || [.01, .005], f = st.ads ? .6 : 1, dp = k[0] * f * (.8 + Math.random() * .4); ctx.P.pitch = Math.min(1.55, ctx.P.pitch + dp); ctx.P.yaw += (Math.random() - .5) * 2 * k[1] * f; st.rec += dp;
  }
  const nextWeapon = () => setWeapon((st.w + 1) % WEAPONS.length);
  function setWeapon(i) { if (st.gw >= 0) return; if (i >= 0 && i < WEAPONS.length && i !== st.w) { st.w = i; st.lastShot = performance.now() + 150; } }

  canvas.addEventListener('mousedown', e => { if (e.button === 0 && pvp() && ctx.canPlay()) { st.down = true; shoot(); } });
  addEventListener('mouseup', e => { if (e.button === 0) st.down = false; if (e.button === 2) st.ads = false; });
  canvas.addEventListener('mousedown', e => { if (e.button === 2 && pvp() && ctx.canPlay() && ctx.mode() !== 'bedwars' && ctx.mode() !== 'td') st.ads = true; }); // hold right mouse to aim down sights
  addEventListener('keydown', e => {
    if (!pvp() || !ctx.canPlay()) return;
    if (e.code >= 'Digit1' && e.code <= 'Digit4') setWeapon(+e.code.slice(5) - 1);
    else if (e.code === 'KeyR') ctx.send({ t: 'reload', w: st.w });
  });

  return {
    active, pvp, st,
    /** modes where right-click building is part of the game (Bed Wars) */
    builds: () => ctx.mode() === 'bedwars' || ctx.mode() === 'td',
    /** Touch controls: hold = fire (auto weapons repeat), tap = single shot, plus reload / swap. */
    fire(down) { if (down) { if (!pvp()) return; st.down = true; shoot(); } else st.down = false; },
    reload() { if (pvp()) ctx.send({ t: 'reload', w: st.w }); },
    nextWeapon, deathT: () => (!st.alive && st.deadAt ? (performance.now() - st.deadAt) / 1000 : 0), onDamage(m) { if (m.amt) damageIndicator(m.from, m.amt); }, zoomK: () => st.zk, sensK: () => Math.max(.25, st.zk),
    /** Per-frame: tracer fade, recoil settle, auto-fire, HUD refresh. */
    frame(dt) {
      for (let i = st.tracers.length - 1; i >= 0; i--) { const t = st.tracers[i]; t.t += dt; t.l.material.opacity = Math.max(0, .9 - t.t * 8); if (t.t > .12) { scene.remove(t.l); tracerPool.push(t.l); st.tracers.splice(i, 1); } }
      updateCorpses(dt); updateHoles(dt);
      if (!st.alive && st.died && st.died.kpos && performance.now() - st.deadAt < 2600) { // kill-cam: swing the view toward whoever killed you
        const P = ctx.P, kp = st.died.kpos, dx = kp[0] - P.x, dz = kp[2] - P.z, dyy = kp[1] + 1.4 - (P.y + 1.2), dd = Math.hypot(dx, dz) || 1, wantYaw = Math.atan2(-dx, -dz), wantPit = Math.atan2(dyy, dd);
        let dy = wantYaw - P.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); P.yaw += dy * Math.min(1, dt * 2.6); P.pitch += (wantPit - P.pitch) * Math.min(1, dt * 2.6);
      }
      buildGun(st.w); const wpn = WEAPONS[st.w], kk = Math.min(1, dt * 14);
      if (!st.alive || performance.now() < st.reloadUntil || !pvp()) st.ads = false;
      st.zk += ((st.ads ? 1 / (wpn.zoom || 1.3) : 1) - st.zk) * kk;
      animateViewmodel(dt);
      const scoped = wpn.id === 'sniper' && st.zk < .45; scope.style.display = scoped && gun.visible ? 'block' : 'none'; if (scoped) gun.visible = false;
      if (st.rec > 0) { const r = Math.min(st.rec, dt * (st.down ? .08 : .7)); ctx.P.pitch -= r; st.rec -= r; }
      flashMat.opacity = Math.max(0, flashMat.opacity - dt * 14);
      if (st.down && WEAPONS[st.w].auto) shoot();
      st.feed = st.feed.filter(f => performance.now() - f.at < 5000); setH(feed, st.feed.map(f => f.html).join('<br>'));
      hud();
    },
    handle(m) {
      switch (m.t) {
        case 'mg': st.mg = m; if (m.state === 'lobby') st.alive = true; break;
        case 'hp': { const hurt = m.hp < st.hp; st.hp = m.hp; st.ammo = m.ammo; st.team = m.team | 0; st.gw = m.gw ?? -1; if (st.gw >= 0) st.w = st.gw; st.alive = m.hp > 0; if (hurt) ctx.flashHurt(); break; }
        case 'reload': st.reloadMs = m.ms; st.reloadUntil = performance.now() + m.ms; if (ctx.reloadSnd) ctx.reloadSnd(m.ms); break;
        case 'hitmark': if (m.n) showDamageNumber(m.n, m.zone, m.kill); if (ctx.fleshOwn) ctx.fleshOwn(!!m.head); mark.style.opacity = 1; mark.style.borderColor = m.kill ? '#ff4040' : m.head ? '#ffd75e' : '#fff'; setTimeout(() => mark.style.opacity = 0, 140); if (ctx.hitmark) ctx.hitmark(m.head, m.kill); break;
        case 'shot': { if (ctx.blood) for (const h of m.hits || []) ctx.blood(h[0], h[1], h[2], -h[4] * .6, -h[5] * .6 + .2, -h[6] * .6, h[3] === 0 ? 18 : 11); const f = m.from, wpR = (WEAPONS[m.w] || WEAPONS[0]).range, camP = camera.position; for (const to of m.to) { const dx = to[0] - f[0], dy = to[1] - f[1], dz = to[2] - f[2], len = Math.hypot(dx, dy, dz) || 1; if (len >= wpR - .4) continue; if ((m.hits || []).some(h => Math.hypot(h[0] - to[0], h[1] - to[1], h[2] - to[2]) < .35)) continue; impact(to[0], to[1], to[2], dx / len, dy / len, dz / len, Math.hypot(to[0] - camP.x, to[1] - camP.y, to[2] - camP.z)); } }
          if (m.id !== ctx.myId()) { for (const to of m.to) tracer(m.from, to); if (ctx.gun) { const v = new THREE.Vector3(m.from[0], m.from[1], m.from[2]).sub(camera.position), dist = v.length(), rt = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion); ctx.gun(WEAPONS[m.w]?.id || 'rifle', dist, dist > .5 ? v.normalize().dot(rt) * .9 : 0); } } else for (const to of m.to) tracer([m.from[0], m.from[1] - .05, m.from[2]], to); break;
        case 'kill': { st.feed.push({ at: performance.now(), html: m.killer ? `${esc(m.killer)} <span style="opacity:.7">[${esc(m.weapon)}]</span>${m.hs ? ' <span style="color:#ffd75e">&#9678;</span>' : ''} ${esc(m.victim)}` : `${esc(m.victim)} <span style="opacity:.7">${esc(m.weapon)}</span>` }); if (st.feed.length > 5) st.feed.shift();
          if (m.vid && m.vid !== ctx.myId()) { spawnCorpse(m.vid, m.x, m.y, m.z, m.yaw); if (ctx.blood) { ctx.blood(m.x, m.y + 1.1, m.z, 0, .5, 0, 26, true); } if (ctx.death) ctx.death(false); }
          break; }
        case 'died': st.died = m; st.deadAt = performance.now(); if (ctx.blood) ctx.blood(ctx.P.x, ctx.P.y + 1, ctx.P.z, 0, .4, 0, 8); if (ctx.death) ctx.death(true); break;
      }
    },
    reset() { st.gw = -1; st.team = 0; st.mg = null; st.hp = MAX_HP; st.alive = true; st.died = null; st.deadAt = 0; st.ammo = WEAPONS.map(w => w.mag); st.reloadUntil = 0; },
  };
}
