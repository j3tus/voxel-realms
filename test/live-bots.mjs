// Live, watchable load test. Unlike stress.mjs (which tears everything down each round) this keeps bots CONNECTED, ramps the count up
// until you press Ctrl+C, and leaves the bots in named worlds so you can join the game and watch them walk, build and chat.
//
//   node test/live-bots.mjs --url http://127.0.0.1:8080 --password <admin password>
//   options: --bypass <secret>  developer bypass for the server's bot protection (or env VR_BOT_BYPASS_SECRET)
//            --worlds 8   number of worlds to spread bots over     --maxp 64   players allowed per world (server cap: MAX_WORLD_PLAYERS, default 500)
//            --step 25    bots added per step        --every 15   seconds between steps      --max 1500   stop adding at this many
//            --watch live-0   world to print a join hint for
// Then open the game, Multiplayer -> your server -> pick the world "Live bots 0" (id live-0). Ctrl+C removes the bots and the worlds.
import crypto from 'node:crypto';
import WebSocket from './wsbin.cjs';
import { createWorldGen } from '../shared/worldgen.js';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('url', 'http://127.0.0.1:8080').replace(/\/$/, ''), WS = BASE.replace(/^http/, 'ws'), PW = arg('password', ''), WORLDS = Math.min(64, +arg('worlds', 8)), MAXP = +arg('maxp', 64), STEP = +arg('step', 25), EVERY = +arg('every', 15) * 1000, MAX = +arg('max', 1500), BYPASS = arg('bypass', process.env.VR_BOT_BYPASS_SECRET || ''); // developer secret from the server (see README: bot protection)
const sleep = ms => new Promise(r => setTimeout(r, ms));
const api = (m, p, b) => fetch(BASE + '/api/admin' + p, { method: m, headers: { Authorization: 'Bearer ' + PW, ...(b ? { 'Content-Type': 'application/json' } : {}) }, body: b ? JSON.stringify(b) : undefined }).then(r => r.json());
const NAMES = ['Rex', 'Nova', 'Blitz', 'Echo', 'Ghost', 'Viper', 'Zed', 'Mako', 'Jinx', 'Onyx', 'Pixel', 'Rogue', 'Sable', 'Tank', 'Vex', 'Wraith'];
const COL = ['#c0392b', '#2980b9', '#27ae60', '#8e44ad', '#f39c12', '#16a085', '#d35400', '#e84393'];
const LINES = ['hello!', 'building a house', 'nice view', 'anyone want to trade?', 'gg', 'follow me', 'this server is stable', 'stress testing in progress'];

const stats = { refused: 0, joined: 0, live: 0, drops: 0, rtts: [], joinMs: [] };
const bots = [], worldIds = [], gens = new Map();
let stopping = false;

function startBot(world, i) {
  const t0 = Date.now(), ws = new WebSocket(`${WS}/ws/${world}`, { perMessageDeflate: true }), b = { ws, timers: [], alive: false };
  let helloSent = false;
  const hello = extra => { if (helloSent || ws.readyState !== 1) return; helloSent = true; ws.send(JSON.stringify({ t: 'hello', name: NAMES[i % NAMES.length] + i, uid: 'live-' + world + '-' + i, skin: { shirt: COL[i % COL.length], pants: '#2c3e50', skin: '#e0b48f', hair: '#2b1d0e' }, v: 2, ...extra })); };
  ws.on('open', () => setTimeout(() => hello({}), 700)); // servers with bot protection send a challenge first; without the bypass secret this bot will be refused (that is the point)
  ws.on('message', (d, bin) => {
    if (bin) return; let m; try { m = JSON.parse(d); } catch { return; }
    if (m.t === 'challenge') { hello(BYPASS ? { bypass: crypto.createHmac('sha256', BYPASS).update('vr-bypass:' + m.nonce).digest('hex') } : {}); return; }
    if (m.t === 'kick' && !b.alive) { stats.refused++; return; }
    if (m.t === 'init') {
      const wg = gens.get(world) || (gens.set(world, createWorldGen(m.seed, m.gen)), gens.get(world));
      b.alive = true; stats.joined++; stats.live++; stats.joinMs.push(Date.now() - t0); if (stats.joinMs.length > 500) stats.joinMs.shift();
      let [x, , z] = m.spawn; x += (Math.random() - .5) * 24; z += (Math.random() - .5) * 24; let ang = Math.random() * 6.28, y = wg.terrainH(Math.floor(x), Math.floor(z)) + 1.2;
      const send = o => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
      b.timers.push(setInterval(() => { // wander, staying on the ground and inside ~60 blocks of spawn
        ang += (Math.random() - .5) * .5; const nx = x + Math.cos(ang) * .25, nz = z + Math.sin(ang) * .25; if (Math.hypot(nx - m.spawn[0], nz - m.spawn[2]) > 60) ang += Math.PI; else { x = nx; z = nz; }
        const gy = wg.terrainH(Math.floor(x), Math.floor(z)) + 1.2; y += Math.max(-.6, Math.min(.35, gy - y)); send({ t: 'pos', x, y, z, yaw: -ang - Math.PI / 2, pitch: 0, st: 0 });
      }, 66));
      b.timers.push(setInterval(() => { const bx = Math.floor(x + (Math.random() * 8 - 4)), bz = Math.floor(z + (Math.random() * 8 - 4)); send({ t: 'block', x: bx, y: wg.terrainH(bx, bz) + 1, z: bz, id: 1 + ((Math.random() * 10) | 0) }); }, 2500 + Math.random() * 2500));
      b.timers.push(setInterval(() => send({ t: 'chat', text: LINES[(Math.random() * LINES.length) | 0] }), 25000 + Math.random() * 40000));
      b.timers.push(setInterval(() => send({ t: 'ping', ts: Date.now() }), 3000));
    } else if (m.t === 'pong') { stats.rtts.push(Date.now() - m.ts); if (stats.rtts.length > 800) stats.rtts.shift(); }
  });
  ws.on('close', () => { b.timers.forEach(clearInterval); if (b.alive) { stats.live--; if (!stopping) stats.drops++; } });
  ws.on('error', () => {});
  bots.push(b); return b;
}

async function shutdown() {
  if (stopping) return; stopping = true; console.log('\nstopping: disconnecting bots and removing the live worlds...');
  for (const b of bots) { b.timers.forEach(clearInterval); try { b.ws.close(); } catch { /* gone */ } }
  await sleep(500); for (const id of worldIds) await api('DELETE', `/worlds/${id}`).catch(() => {}); console.log('done.'); process.exit(0);
}
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);

const s0 = await api('GET', '/status').catch(() => null); if (!s0 || s0.error) { console.log('cannot reach the admin API - check --url / --password', JSON.stringify(s0)); process.exit(2); }
const existing = new Map((await api('GET', '/worlds').catch(() => [])).map(w => [w.id, w]));
for (let k = 0; k < WORLDS; k++) {
  const id = 'live-' + k; let w = existing.get(id);
  if (!w) { const r = await api('POST', '/worlds', { name: 'Live bots ' + k, type: 'normal', mode: 'creative', economy: false, maxPlayers: MAXP, mobs: false, hostile: false, seed: 'live-' + k }); if (r.error) { console.log('could not create world', id, r.error); process.exit(2); } w = r; }
  worldIds.push(w.id);
}
console.log(`${WORLDS} worlds ready (${worldIds.slice(0, 3).join(', ')}${WORLDS > 3 ? ', ...' : ''}). Join the game -> Multiplayer -> ${BASE} -> world "${arg('watch', worldIds[0])}" to watch the bots. Ctrl+C to stop.\n`);

let n = 0, line = 0;
const avg = a => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length), pct = (a, p) => a.slice().sort((x, y) => x - y)[Math.floor(a.length * p)] ?? 0;
async function report() {
  const st = await api('GET', '/status').catch(() => null); if (!st || st.error) return;
  const rss = (st.rss / 1048576) | 0;
  if (line++ % 12 === 0) console.log('time      bots   live  refused  drops  tick ms  loop-lag p99  rss MB  join ms  ping p50 / p95 / max');
  console.log(`${new Date().toTimeString().slice(0, 8)}  ${String(n).padStart(5)}  ${String(stats.live).padStart(5)}  ${String(stats.refused).padStart(7)}  ${String(stats.drops).padStart(5)}  ${String(st.tickMs).padStart(7)}  ${String(st.loopLagP99).padStart(12)}  ${String(rss).padStart(6)}  ${String(Math.round(avg(stats.joinMs))).padStart(7)}  ${pct(stats.rtts, .5)} / ${pct(stats.rtts, .95)} / ${Math.max(0, ...stats.rtts)}`);
}
setInterval(report, 5000);
for (;;) {
  if (stopping) break;
  if (n < MAX) { const add = Math.min(STEP, MAX - n); for (let i = 0; i < add; i++) { const wid = worldIds[n % WORLDS]; startBot(wid, n); n++; if (i % 10 === 9) await sleep(150); } }
  await sleep(EVERY);
}
