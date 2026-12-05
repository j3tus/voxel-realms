// Hypixel-style minigames layered on a GameWorld: 'pvp' (gun arena, free-for-all) and 'spleef' (break the snow floor, last one standing).
import { B } from '../shared/blocks.js';
import { MAX_HP, hitZone, bulletDamage, ZONES, WEAPONS, HEAD_MULT, rayBox, rayBlocks } from '../shared/weapons.js';
import { MOB } from '../shared/mobs.js';

const R = 26; // arena radius (was 14): room for flanking routes, cover, towers and bunkers
/** Arena themes. Each room picks one from its seed, so rooms of the same game look different. */
const THEMES = [
  { name: 'Fortress', floorA: B.STONE_BRICK, floorB: B.COBBLE, wall: B.STONE_BRICK, trim: B.OBSIDIAN, cover: B.DARK_PLANKS, accent: B.GLOWSTONE, roof: B.GLASS },
  { name: 'Dunes', floorA: B.SANDSTONE, floorB: B.SAND, wall: B.SANDSTONE, trim: B.BRICK, cover: B.SANDSTONE, accent: B.GOLD_BLOCK, roof: B.GLASS },
  { name: 'Frost', floorA: B.SNOW, floorB: B.STONE, wall: B.STONE_BRICK, trim: B.ICE, cover: B.SNOW, accent: B.GLASS, roof: B.GLASS },
  { name: 'Nether', floorA: B.BRICK, floorB: B.OBSIDIAN, wall: B.BRICK, trim: B.OBSIDIAN, cover: B.OBSIDIAN, accent: B.GLOWSTONE, roof: B.GLASS },
];
const DECOR_MODES = ['pvp', 'tdm', 'gungame', 'zombies', 'hide']; // modes whose objectives do not depend on the old open layout
const ROUND_ARENAS = ['pvp', 'tdm', 'gungame', 'ctf', 'snd', 'bedwars', 'hide', 'zombies', 'raid']; // every mode built by the base class is a circular arena, so every one must spawn inside the circle
export const ARENA_MODES = ['pvp', 'tdm', 'gungame', 'zombies', 'royale', 'ctf', 'hide', 'snd', 'bedwars', 'raid', 'td', 'parkour', 'spleef', 'lobby'];
export const FPS_MODES = ['pvp', 'tdm', 'gungame', 'zombies', 'royale', 'ctf', 'hide', 'snd', 'bedwars', 'raid', 'td'];
export const TEAM_SIDE_MODES = ['tdm', 'ctf', 'snd', 'bedwars'];
const GG_ORDER = [0, 2, 1, 3]; // Gun Game ladder: pistol -> shotgun -> rifle -> sniper (a kill with the sniper wins)
const TDM_KILLS = 30;
const TEAMS = ['RED', 'BLUE'];
const PVP_KILLS = 15, PVP_TIME = 240, SPLEEF_TIME = 180, LOBBY = 8, END = 7, RESPAWN = 3;

export class Minigame {
  constructor(world) {
    this.w = world; this.kind = world.meta.mode; this.fps = FPS_MODES.includes(this.kind); this.winTeam = -1; this.state = 'lobby'; this.t = LOBBY; this.winner = ''; this.built = false; this.round = 0;
    const [sx, sy, sz] = world.spawn; this.cx = Math.floor(sx); this.cz = Math.floor(sz); this.gy = Math.floor(sy);
    this.floorY = this.gy + 9;
  }

  /* ---------- arena construction (through setBlock so it persists and syncs to clients) ---------- */
  theme() { return DECOR_MODES.includes(this.kind) ? THEMES[Math.abs(this.w.meta.seed | 0) % THEMES.length] : THEMES[0]; }
  build() {
    const w = this.w, { cx, cz, gy } = this, th = this.theme(), sky = w.meta.type === 'sky';
    if (this.fps) {
      // round arena: a circular floor, a wall ring, and (in a sky world) a floating rock island underneath. Anything outside the circle is cleared.
      const hash = (x, z) => { let h = (x * 374761393 + z * 668265263 + (w.meta.seed | 0)) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
      for (let x = -R - 1; x <= R + 1; x++) for (let z = -R - 1; z <= R + 1; z++) {
        const r = Math.hypot(x, z);
        if (r > R + .5) { if (!sky && Math.abs(x) <= R && Math.abs(z) <= R) { w.setBlock(cx + x, gy - 1, cz + z, B.GRASS); for (let y = 0; y < 12; y++) w.setBlock(cx + x, gy + y, cz + z, 0); } continue; }
        const edge = r > R - 1.1, spoke = DECOR_MODES.includes(this.kind) && (x === 0 || z === 0) && r < R - 3;
        w.setBlock(cx + x, gy - 1, cz + z, edge ? th.trim : spoke ? th.floorB : (Math.floor(r / 3) % 2 ? th.floorA : th.floorB));
        for (let y = 0; y < 12; y++) { const id = y < 7 && edge ? (y < 5 ? th.wall : y === 5 ? th.trim : (x + z) % 2 ? th.roof : 0) : 0; if (id || !sky) w.setBlock(cx + x, gy + y, cz + z, id); } // 5-high wall, trim, battlements
        if (sky) { // the island's underside: a tapering rock cone with a ragged edge
          const depth = Math.round((R - r) * .55 + hash(x, z) * 3.2 - 1); w.setBlock(cx + x, gy - 2, cz + z, th.floorB);
          for (let d = 1; d <= depth; d++) w.setBlock(cx + x, gy - 2 - d, cz + z, d > 2 && hash(x + 7, z + d) > .965 ? B.STONE : d > 3 && hash(z, x + d) > .93 ? B.GRAVEL : B.STONE);
        }
      }
      if (DECOR_MODES.includes(this.kind)) this.decorate(th);
      else { const cover = [[-9, -9], [9, 9], [-9, 9], [9, -9], [0, 0], [0, -15], [0, 15], [-15, 0], [15, 0], [-17, -5], [17, 5], [-5, 17], [5, -17]];
        for (const [x, z] of cover) for (let y = 0; y < 3; y++) for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) w.setBlock(cx + x + a, gy + y, cz + z + b, y === 2 ? B.GLASS : B.DARK_PLANKS); }
    } else this.buildFloor();
    this.built = true;
  }
  /** the full layout, scaled to the arena radius: buttressed lit walls, a two-tier citadel with stairs, two rings of arc cover plus scattered crates, four sniper towers, four roofed bunkers with doorways and windows */
  decorate(th) {
    const w = this.w, { cx, cz, gy } = this, put = (x, y, z, id) => w.setBlock(cx + x, gy + y, cz + z, id);
    let sd = (w.meta.seed | 0) || 1; const rnd = () => { sd = (sd * 1664525 + 1013904223) | 0; return ((sd >>> 8) & 0xffff) / 65536; };
    // 1. buttress pillars + lamps along the wall
    const nb = Math.round(R * 1.2); for (let k = 0; k < nb; k++) { const a = k * 2 * Math.PI / nb, x = Math.round(Math.cos(a) * (R - 1.6)), z = Math.round(Math.sin(a) * (R - 1.6)); for (let y = 0; y < 5; y++) put(x, y, z, th.trim); put(x, 5, z, th.accent); }
    // 2. citadel: tier 1 (2 high, r<=8) and tier 2 (r<=4.6, 4 high) with stairs on all four sides and an accent beacon
    for (let x = -9; x <= 9; x++) for (let z = -9; z <= 9; z++) { const r = Math.hypot(x, z);
      if (r <= 8.2) { put(x, 0, z, th.floorA); put(x, 1, z, r > 7.2 ? th.trim : th.floorA); }
      if (r <= 4.6) { put(x, 2, z, th.floorA); put(x, 3, z, r > 3.8 ? th.trim : th.floorA); } }
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let v = -1; v <= 1; v++) { const at = (d, y) => put(dx ? dx * d : v, y, dz ? dz * d : v, th.floorB); at(9, 0); at(6, 2); at(5, 2); }
    put(0, 4, 0, th.accent); put(0, 5, 0, th.accent);
    // 3. arc cover in two rings, each arc broken by gaps so lanes stay open
    for (const rr0 of [13.2, 19.7]) for (let k = 0; k < 5; k++) for (let d = 0; d <= 44; d += 3) { const a = (k * 72 + (rr0 > 15 ? 36 : 8) + d) * Math.PI / 180; for (const rr of [rr0, rr0 + 1]) { const x = Math.round(Math.cos(a) * rr), z = Math.round(Math.sin(a) * rr); for (let y = 0; y < 2; y++) put(x, y, z, y ? th.trim : th.cover); } }
    // 4. scattered cover: crates, L-walls and pillars between the rings
    for (let i = 0; i < 22; i++) { const a = rnd() * 6.283, r = 10 + rnd() * (R - 17), x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r), kind = (rnd() * 3) | 0;
      if (kind === 0) for (let y = 0; y < 2; y++) for (let u = 0; u < 2; u++) for (let v = 0; v < 2; v++) put(x + u, y, z + v, y ? th.trim : th.cover);
      else if (kind === 1) { const horiz = rnd() < .5; for (let s = 0; s < 4; s++) for (let y = 0; y < 2; y++) { put(x + (horiz ? s : 0), y, z + (horiz ? 0 : s), th.cover); if (s === 0) put(x + (horiz ? 0 : 1), y, z + (horiz ? 1 : 0), th.cover); } }
      else for (let y = 0; y < 3; y++) put(x, y, z, y === 2 ? th.accent : th.trim); }
    // 5. sniper towers on the diagonals: pillars, a 5x5 deck 5 up with rails, and a stair of 5 steps up to the open edge
    for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
      const tx = sx * 14, tz = sz * 14;
      for (const [px, pz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) for (let y = 0; y < 5; y++) put(tx + px, y, tz + pz, th.trim);
      for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) { put(tx + x, 4, tz + z, th.floorA); if ((Math.abs(x) === 2 || Math.abs(z) === 2) && !(z === 2 * -sz && Math.abs(x) <= 1)) put(tx + x, 5, tz + z, th.cover); }
      put(tx + 2 * sx, 6, tz + 2 * sz, th.accent);
      for (let s = 0; s < 4; s++) for (let v = -1; v <= 1; v++) { const x = tx + v, z = tz - sz * (3 + s); for (let y = 0; y <= s; y++) put(x, y, z, th.floorB); }
    }
    // 6. bunkers on the four axes: 9x9, 4-high walls, roof, two doorways, window slits, lamps inside
    for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const loc = (u, v) => [ax * (17 + u) - az * v, az * (17 + u) + ax * v];
      for (let u = -4; u <= 4; u++) for (let v = -4; v <= 4; v++) { const [x, z] = loc(u, v), wall = Math.abs(u) === 4 || Math.abs(v) === 4;
        for (let y = 0; y < 5; y++) { let id = 0; if (y === 4) id = th.cover; else if (wall) id = th.wall;
          const door = (u === -4 && Math.abs(v) <= 1 && y < 3) || (Math.abs(v) === 4 && Math.abs(u) <= 1 && y < 3), slit = (u === 4 && y === 2 && Math.abs(v) % 2 === 0 && Math.abs(v) < 4);
          if (door) id = 0; else if (slit) id = th.roof; put(x, y, z, id); } }
      for (const [u, v] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) { const [x, z] = loc(u, v); put(x, 3, z, th.accent); }
    }
  }
  buildFloor() {
    const w = this.w, { cx, cz, floorY } = this;
    for (let x = -R; x <= R; x++) for (let z = -R; z <= R; z++) { const inside = Math.hypot(x, z) <= R + .5; w.setBlock(cx + x, floorY, cz + z, inside ? B.SNOW : 0); w.setBlock(cx + x, floorY + 1, cz + z, 0); w.setBlock(cx + x, floorY + 2, cz + z, 0); } // round spleef platform
  }
  spawnPoint(i) {
    if (this.kind === 'spleef') { const a = (i * 2.399) % (Math.PI * 2), r = 3 + (i * 1.7) % 9; return [this.cx + .5 + Math.cos(a) * r, this.floorY + 1, this.cz + .5 + Math.sin(a) * r]; }
    const round = ROUND_ARENAS.includes(this.kind);
    for (let k = 0; k < 20; k++) {
      const side = TEAM_SIDE_MODES.includes(this.kind) && typeof this.spawnTeam === 'number' ? (this.spawnTeam === 0 ? -1 : 1) : 0;
      let x, z;
      if (round) { // uniform point in the circle; team modes mirror it onto their half
        const rr = (R - 3) * Math.sqrt(Math.random()), an = Math.random() * Math.PI * 2; let dx = Math.floor(rr * Math.cos(an)); if (side && Math.sign(dx || side) !== side) dx = -dx; if (side && !dx) dx = side;
        x = this.cx + dx; z = this.cz + Math.floor(rr * Math.sin(an));
      } else { x = side ? this.cx + side * (R - 3 - Math.floor(Math.random() * 3)) : this.cx + Math.floor((Math.random() * 2 - 1) * (R - 2)); z = this.cz + Math.floor((Math.random() * 2 - 1) * (R - 2)); }
      if (!this.w.getB(x, this.gy, z) && !this.w.getB(x, this.gy + 1, z)) return [x + .5, this.gy, z + .5];
    }
    return [this.cx + .5, this.gy, this.cz + 3.5];
  }

  /* ---------- players ---------- */
  onJoin(p) {
    p.mg = { hp: MAX_HP, kills: 0, deaths: 0, alive: this.state !== 'play', lastShot: 0, ammo: WEAPONS.map(x => x.mag), reloadAt: 0, respawnAt: 0, wins: 0, team: this.nextTeam(), level: 0 };
    if (!this.built) this.build();
    this.place(p); this.sendState(p); this.broadcastBoard();
  }
  onLeave() { this.broadcastBoard(); }
  nextTeam() { const c = [0, 0]; for (const q of this.list()) c[q.mg.team | 0]++; return c[0] <= c[1] ? 0 : 1; }
  /** fell off the floating island: back onto the arena, no penalty */
  rescue(p) { this.place(p); this.w.send(p, { t: 'toast', text: 'You fell off the island - back in the arena!' }); }
  place(p, i = this.w.players.size + Math.floor(Math.random() * 7)) { this.spawnTeam = p.mg?.team; const [x, y, z] = this.spawnPoint(i); p.x = x; p.y = y; p.z = z; this.w.send(p, { t: 'tp', x, y, z }); }
  list() { return [...this.w.players.values()].filter(p => p.mg); }
  teamScore() { const t = [0, 0]; for (const q of this.list()) t[q.mg.team | 0] += q.mg.kills; return t; }
  board() { return this.list().map(p => ({ id: p.id, name: p.name, k: p.mg.kills, d: p.mg.deaths, alive: p.mg.alive, w: p.mg.wins, team: p.mg.team | 0, lv: p.mg.level | 0 })).sort((a, b) => b.k - a.k || a.d - b.d); }
  snapshot() { return { t: 'mg', kind: this.kind, state: this.state, time: Math.ceil(this.t), winner: this.winner, board: this.board().slice(0, 10), goal: this.kind === 'pvp' ? PVP_KILLS : this.kind === 'tdm' ? TDM_KILLS : this.kind === 'gungame' ? GG_ORDER.length : 0, teams: this.kind === 'tdm' ? this.teamScore() : undefined }; }
  broadcastBoard() { this.w.broadcast(this.snapshot()); }
  sendState(p) { this.w.send(p, this.snapshot()); this.sendHp(p); }
  /** -1 free choice, >=0 forced weapon index, -2 disarmed (client can't fire) */
  gunLock(p) { return this.kind === 'gungame' ? GG_ORDER[Math.min(p.mg.level, GG_ORDER.length - 1)] : -1; }
  canHit(p, q) { return this.kind !== 'tdm' || q.mg.team !== p.mg.team; }
  mobKilled() { /* hook */ }
  blockShot() { /* hook: a bullet hit the block at (x, y, z) */ }
  sendHp(p) { this.w.send(p, { t: 'hp', hp: p.mg.hp, ammo: p.mg.ammo, gw: this.gunLock(p), team: p.mg.team | 0 }); }

  /* ---------- combat ---------- */
  shoot(p, m) {
    if (!this.fps || this.state !== 'play' || !p.mg.alive) return;
    let wi = m.w | 0; const lock = this.gunLock(p); if (lock === -2) return; if (lock >= 0) wi = lock; const wp = WEAPONS[wi]; if (!wp) return; const now = Date.now(), g = p.mg;
    if (now < g.reloadAt || now - g.lastShot < wp.rate * 1000 * .9 || g.ammo[wi] <= 0) return;
    const d = [m.dx, m.dy, m.dz]; if (!d.every(Number.isFinite)) return; const l = Math.hypot(...d); if (l < .5 || l > 1.5) return;
    const dtS = Math.max(0, (now - g.lastShot) / 1000); g.bloom = Math.max(0, (g.bloom || 0) - dtS * (wp.recover || .1)); const ads = !!m.ads;
    const sp = wp.spread * (ads ? wp.ads : 1) + g.bloom * (ads ? .5 : 1) + (p.st === 1 ? .03 : p.st === 3 ? .014 : 0) * (wp.pellets > 1 ? .3 : 1); // hip-fire cone + sustained-fire bloom + airborne/sprint penalty
    g.bloom = Math.min(wp.bloomMax || 0, g.bloom + (wp.bloom || 0)); g.lastShot = now; g.ammo[wi]--;
    const ox = p.x, oy = p.y + 1.62, oz = p.z, tracers = [], bloodHits = [];
    for (let i = 0; i < wp.pellets; i++) {
      const dx = d[0] / l + (Math.random() - .5) * sp * 2, dy = d[1] / l + (Math.random() - .5) * sp * 2, dz = d[2] / l + (Math.random() - .5) * sp * 2, n = Math.hypot(dx, dy, dz);
      const ux = dx / n, uy = dy / n, uz = dz / n;
      let best = rayBlocks(this.w.getB.bind(this.w), ox, oy, oz, ux, uy, uz, wp.range), hit = null, mobHit = null, zone = 'chest';
      for (const q of this.list()) {
        if (q === p || !q.mg.alive || !this.canHit(p, q)) continue;
        const t = rayBox(ox, oy, oz, ux, uy, uz, q.x - .3, q.y, q.z - .3, q.x + .3, q.y + 1.8, q.z + .3);
        if (t >= 0 && t < best) { best = t; hit = q; zone = hitZone(ox + ux * t, oy + uy * t, oz + uz * t, q); }
      }
      for (const mb of this.w.sim.mobs.values()) {
        const md = MOB[mb.type] || MOB.zombie, hw = Math.max(.35, md.w / 2), t = rayBox(ox, oy, oz, ux, uy, uz, mb.x - hw, mb.y, mb.z - hw, mb.x + hw, mb.y + Math.max(1.2, md.h), mb.z + hw);
        if (t >= 0 && t < best) { best = t; hit = null; mobHit = mb; }
      }
      if (!hit && !mobHit && best < wp.range) this.blockShot(p, Math.floor(ox + ux * best), Math.floor(oy + uy * best), Math.floor(oz + uz * best));
      tracers.push([+(ox + ux * best).toFixed(2), +(oy + uy * best).toFixed(2), +(oz + uz * best).toFixed(2)]);
      if (hit) { const pt = [+(ox + ux * best).toFixed(2), +(oy + uy * best).toFixed(2), +(oz + uz * best).toFixed(2)]; bloodHits.push([pt[0], pt[1], pt[2], ZONES.indexOf(zone), +ux.toFixed(2), +uy.toFixed(2), +uz.toFixed(2)]); this.damage(hit, bulletDamage(wp, best, zone), p, zone === 'head', wp.name, zone, pt); }
      else if (mobHit) { const res = this.w.sim.hit(mobHit.id, wp.dmg, p.x, p.z); if (res?.killed) this.mobKilled(p, res.m); }
    }
    this.w.broadcast({ t: 'shot', id: p.id, w: wi, from: [+ox.toFixed(2), +(oy - .15).toFixed(2), +oz.toFixed(2)], to: tracers, hits: bloodHits });
    if (g.ammo[wi] <= 0) this.reload(p, wi); else this.sendHp(p);
  }
  reload(p, wi) {
    const wp = WEAPONS[wi]; if (!wp || !p.mg || Date.now() < p.mg.reloadAt) return;
    p.mg.reloadAt = Date.now() + wp.reload * 1000;
    setTimeout(() => { if (p.mg) { p.mg.ammo[wi] = wp.mag; this.sendHp(p); } }, wp.reload * 1000);
    this.w.send(p, { t: 'reload', w: wi, ms: wp.reload * 1000 });
  }
  damage(q, n, by, head, wname, zone = head ? 'head' : 'chest', pt = null) {
    const g = q.mg; if (!g.alive) return; g.hp = Math.max(0, g.hp - n); g.lastHurt = Date.now();
    // victim: where the shot came from (directional indicator), how much, and which body part; attacker: a hit marker with the damage number
    this.w.send(q, { t: 'dmg', n: 0, kx: 0, kz: 0, amt: n, zone, from: by && by !== q ? [+by.x.toFixed(1), +by.z.toFixed(1)] : null }); this.sendHp(q);
    this.w.send(by, { t: 'hitmark', head, kill: g.hp <= 0, n, zone, pt });
    if (g.hp <= 0) this.kill(q, by, wname, head, zone);
  }
  kill(q, by, wname, hs = false, zone = '') {
    const g = q.mg; g.alive = false; g.deaths++; g.respawnAt = Date.now() + RESPAWN * 1000;
    // the victim gets a death card + kill-cam target; everybody gets the corpse + blood
    if (this.fps) this.w.send(q, { t: 'died', by: by && by !== q ? by.name : '', kid: by && by !== q ? by.id : 0, weapon: wname || '', hs, zone, dist: by && by !== q ? +Math.hypot(by.x - q.x, by.z - q.z).toFixed(0) : 0, khp: by && by !== q ? by.mg.hp : 0, kpos: by ? [+by.x.toFixed(1), +by.y.toFixed(1), +by.z.toFixed(1)] : null, ms: RESPAWN * 1000, streak: by && by !== q ? by.mg.kills + 1 : 0 });
    if (by && by !== q) { by.mg.kills++; this.w.addCoins(by, 5, 'earned'); if (this.kind === 'gungame') this.levelUp(by); }
    this.w.broadcast({ t: 'kill', killer: by ? by.name : '', victim: q.name, weapon: wname || '', vid: q.id, kid: by ? by.id : 0, hs, x: +q.x.toFixed(1), y: +q.y.toFixed(1), z: +q.z.toFixed(1), yaw: +(q.yaw || 0).toFixed(2) });
    this.broadcastBoard();
    if (this.kind === 'pvp' && by && by.mg.kills >= PVP_KILLS) this.endRound(by.name);
    else if (this.kind === 'tdm' && this.state === 'play') { const t = this.teamScore(); if (t[0] >= TDM_KILLS || t[1] >= TDM_KILLS) this.endRound(TEAMS[t[0] >= t[1] ? 0 : 1] + ' TEAM', t[0] >= t[1] ? 0 : 1); }
  }

  /** Gun Game: a kill advances the ladder (new weapon, full health + ammo); a kill with the last weapon wins. */
  levelUp(by) {
    const g = by.mg; if (g.level >= GG_ORDER.length - 1) { this.endRound(by.name); return; }
    g.level++; g.hp = MAX_HP; g.ammo = WEAPONS.map(x => x.mag); g.reloadAt = 0; this.sendHp(by); this.w.send(by, { t: 'toast', text: `Level ${g.level + 1}/${GG_ORDER.length}: ${WEAPONS[GG_ORDER[g.level]].name}` });
  }

  /* ---------- round state machine (called each server tick) ---------- */
  tick(dt) {
    const players = this.list(); if (!players.length) { this.state = 'lobby'; this.t = LOBBY; return; }
    const now = Date.now();
    if (this.state === 'lobby') {
      if (players.length < 2) { this.t = LOBBY; if (this.w.ticks % 40 === 0) this.broadcastBoard(); return; }
      this.t -= dt; if (this.w.ticks % 20 === 0) this.broadcastBoard(); if (this.t <= 0) this.startRound(players);
    } else if (this.state === 'play') {
      this.t -= dt;
      for (const p of players) {
        const g = p.mg;
        if (this.fps && !g.alive && g.respawnAt && now >= g.respawnAt) { g.alive = true; g.hp = MAX_HP; g.ammo = WEAPONS.map(x => x.mag); g.respawnAt = 0; this.place(p); this.sendHp(p); this.broadcastBoard(); }
        if (this.kind === 'spleef' && g.alive && p.y < this.floorY - 2.5) { g.alive = false; g.deaths++; this.w.broadcast({ t: 'kill', killer: '', victim: p.name, weapon: 'fell' }); this.broadcastBoard(); }
        if (this.fps && g.alive && p.y < this.gy - (this.w.meta.type === 'sky' ? 34 : 8)) { if (this.w.meta.type === 'sky') this.rescue(p); else this.kill(p, null, 'void'); }
      }
      if (this.w.ticks % 20 === 0) this.broadcastBoard();
      if (this.kind === 'spleef') { const alive = players.filter(p => p.mg.alive); if (alive.length <= 1 && players.length >= 2) this.endRound(alive[0]?.name || ''); }
      if (this.t <= 0) { if (this.kind === 'tdm') { const t = this.teamScore(); this.endRound(t[0] === t[1] ? 'DRAW' : TEAMS[t[0] > t[1] ? 0 : 1] + ' TEAM', t[0] === t[1] ? -1 : t[0] > t[1] ? 0 : 1); } else if (this.kind === 'gungame') { const b = this.list().sort((a, c) => c.mg.level - a.mg.level || c.mg.kills - a.mg.kills)[0]; this.endRound(b?.name || ''); } else this.endRound(this.board()[0]?.name || ''); }
    } else {
      this.t -= dt; if (this.w.ticks % 20 === 0) this.broadcastBoard();
      if (this.t <= 0) { this.state = 'lobby'; this.t = LOBBY; for (const p of players) { p.mg.alive = true; p.mg.hp = MAX_HP; p.mg.kills = 0; this.place(p); this.sendHp(p); } this.broadcastBoard(); }
    }
  }
  startRound(players) {
    this.round++; this.state = 'play'; this.winner = ''; this.t = this.kind === 'tdm' ? 300 : this.fps ? PVP_TIME : SPLEEF_TIME;
    if (this.kind === 'spleef') this.buildFloor();
    let i = 0; for (const [n, p] of players.entries()) p.mg.team = n % 2; // balanced teams each round
    for (const p of players) { const g = p.mg; g.level = 0; g.alive = true; g.hp = MAX_HP; g.kills = 0; g.deaths = 0; g.ammo = WEAPONS.map(x => x.mag); g.reloadAt = 0; this.place(p, i++); this.sendHp(p); }
    this.w.system(`${{ pvp: 'Gun Arena', tdm: 'Team Deathmatch', gungame: 'Gun Game', spleef: 'Spleef' }[this.kind]} round ${this.round} started!`); this.broadcastBoard();
  }
  endRound(name, team = -1) {
    if (this.state !== 'play') return; this.state = 'end'; this.t = END; this.winner = name || 'nobody'; this.winTeam = team;
    if (team >= 0) for (const m of this.list().filter(q => q.mg.team === team)) { m.mg.wins++; this.w.addCoins(m, 25, 'earned'); this.w.send(m, { t: 'toast', text: 'Your team won! +25 coins' }); }
    const win = team >= 0 ? null : this.list().find(p => p.name === name);
    if (win) { win.mg.wins++; this.w.addCoins(win, 25, 'earned'); this.w.send(win, { t: 'toast', text: 'You won! +25 coins' }); }
    this.w.system(`Round over - winner: ${this.winner}`); this.broadcastBoard();
  }
  /** Spleef: only breaking the snow floor during a round is allowed. */
  allowBlock(p, x, y, z, id) { return this.kind === 'spleef' && this.state === 'play' && !!p.mg?.alive && id === 0 && y === this.floorY && this.w.getB(x, y, z) === B.SNOW; }
}
