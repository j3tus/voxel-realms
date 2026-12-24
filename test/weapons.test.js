// Gun feel, verified with real shots through the server's authoritative combat code: accuracy (hip vs aim-down-sights, bloom while
// spraying, movement penalty), damage falloff, headshots, time-to-kill.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GameWorld } from '../server/world.js';
import { WEAPONS } from '../shared/weapons.js';

const hooks = { log() {}, event() {}, motd: () => '', save() {}, worlds: () => [] };
const fakeWs = () => ({ readyState: 1, bufferedAmount: 0, send() {}, close() {}, terminate() {} });
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date', 'setTimeout'] }); }); afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });
const step = w => { vi.advanceTimersByTime(50); w.tick(); };

/** a flat pvp world with a shooter and a target `dist` blocks away, plus a damage recorder (damage is intercepted so nobody dies) */
function duel(dist) {
  const w = new GameWorld({ id: 't', name: 't', seed: 11, type: 'flat', mode: 'pvp', economy: false, mobs: false, maxPlayers: 16, bots: 0, botsFixed: true }, null, hooks);
  const [sx, , sz] = w.spawn; for (let a = -8; a <= 8; a++) for (let b = -8; b <= 8; b++) w.chunk(Math.floor(sx / 16) + a, Math.floor(sz / 16) + b);
  const A = w.join(fakeWs(), { name: 'A', uid: 'ua' }, '1.1.1.1'), B = w.join(fakeWs(), { name: 'B', uid: 'ub' }, '1.1.1.2');
  for (let i = 0; i < 20 * 14 && w.mg.state !== 'play'; i++) step(w);
  const rec = []; w.mg.damage = (q, n, by, head) => { rec.push({ n, head }); };
  const gy = w.spawn[1] + 60, place = () => { A.x = 0; A.y = gy; A.z = 0; B.x = dist; B.y = gy; B.z = 0; A.st = 0; A.yaw = Math.PI / 2 * -1; B.yaw = Math.PI / 2; }; // duelists face each other (forward = (-sin yaw, -cos yaw))
  place();
  const aim = (hy = .9) => { const dx = dist, dy = B.y + hy - (A.y + 1.62), l = Math.hypot(dx, dy); return { dx: dx / l, dy: dy / l, dz: 0 }; };
  /** fire one shot (waits out the fire-rate limit, refills ammo) and return the damage events it caused */
  const fire = (wi, o = {}) => { const g = A.mg; g.ammo[wi] = WEAPONS[wi].mag; g.reloadAt = 0; vi.advanceTimersByTime(o.gap ?? 5000); rec.length = 0; w.mg.shoot(A, { t: 'shoot', w: wi, ...aim(o.hy), ads: !!o.ads }); return rec.slice(); };
  return { w, A, B, rec, aim, fire, place };
}
const seeded = () => { let s = 12345; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
const hitRate = (d, wi, o, n = 400) => { const t = duel(d); vi.spyOn(Math, 'random').mockImplementation(seeded()); let hits = 0; for (let i = 0; i < n; i++) if (t.fire(wi, o).length) hits++; return hits / n; };

describe('weapon accuracy', () => {
  it('aiming down sights is clearly more accurate than hip-fire for every gun', () => {
    for (const wi of [0, 1, 3]) { const hip = hitRate(35, wi, { ads: false }), ads = hitRate(35, wi, { ads: true }); expect(ads, WEAPONS[wi].name).toBeGreaterThan(hip + .1); }
  }, 30000); // thousands of simulated shots: slow on small machines
  it('the sniper is a precision weapon: near-perfect when scoped, unreliable from the hip', () => {
    expect(hitRate(60, 3, { ads: true })).toBeGreaterThan(.95); expect(hitRate(60, 3, { ads: false })).toBeLessThan(.5);
  });
  it('sustained rifle fire blooms: the first shots are tight, a long spray is not', () => {
    const t = duel(25); vi.spyOn(Math, 'random').mockImplementation(seeded()); let early = 0, late = 0; const N = 60;
    for (let r = 0; r < N; r++) { t.A.mg.lastShot = 0; t.A.mg.bloom = 0; for (let i = 0; i < 24; i++) { vi.advanceTimersByTime(100); t.A.mg.ammo[1] = 30; t.A.mg.reloadAt = 0; t.rec.length = 0; t.w.mg.shoot(t.A, { t: 'shoot', w: 1, ...t.aim(), ads: false }); if (t.rec.length) { if (i < 4) early++; else if (i >= 16) late++; } } }
    expect(early / (N * 4)).toBeGreaterThan(late / (N * 8) + .05);
  });
  it('sprinting or jumping while shooting costs accuracy', () => {
    const t = duel(30); vi.spyOn(Math, 'random').mockImplementation(seeded()); const run = st => { let h = 0; for (let i = 0; i < 300; i++) { t.A.st = st; if (t.fire(1, {}).length) h++; } return h / 300; };
    const still = run(0), sprint = run(3), air = run(1); expect(still).toBeGreaterThan(sprint); expect(sprint).toBeGreaterThan(air);
  });
});

describe('damage model', () => {
  it('damage falls off with distance, and shotguns are devastating up close but useless far away', () => {
    vi.spyOn(Math, 'random').mockImplementation(() => .5); const near = duel(4), far = duel(70); const rifleNear = near.fire(1)[0].n, rifleFar = far.fire(1, { ads: true })[0]?.n ?? 0;
    expect(rifleNear).toBeGreaterThan(rifleFar); expect(rifleFar).toBeGreaterThan(0);
    const sg = duel(3); vi.spyOn(Math, 'random').mockImplementation(() => .5); const close = sg.fire(2).reduce((s, e) => s + e.n, 0); expect(close).toBeGreaterThanOrEqual(100); // point blank is (nearly) a one-shot kill
    const sg2 = duel(20); const mid = sg2.fire(2).reduce((s, e) => s + e.n, 0); expect(mid).toBeLessThan(close / 2);
  });
  it('headshots hurt more, and a scoped sniper headshot or body shot at range kills in one hit', () => {
    const t = duel(30); vi.spyOn(Math, 'random').mockImplementation(() => .5);
    const body = t.fire(1, { hy: .9 })[0], head = t.fire(1, { hy: 1.6 })[0]; expect(head.head).toBe(true); expect(head.n).toBeGreaterThan(body.n);
    expect(t.fire(3, { hy: .9, ads: true })[0].n).toBeGreaterThanOrEqual(100); // 100 hp: one sniper bullet to the body kills
  });
  it('time to kill is sensible: rifle about half a second, pistol slower, shotgun two blasts, sniper one', () => {
    vi.spyOn(Math, 'random').mockImplementation(() => .5);
    const ttk = wi => { const wp = WEAPONS[wi], per = duel(6).fire(wi).reduce((s, e) => s + e.n, 0) || 1; return Math.ceil(100 / per) * wp.rate; };
    expect(ttk(1)).toBeLessThan(.8); expect(ttk(1)).toBeGreaterThan(.2); expect(ttk(0)).toBeGreaterThan(ttk(1) * .8); expect(ttk(3)).toBeLessThan(1.5); expect(ttk(2)).toBeLessThan(2);
  }, 30000);
  it('magazines and reloads are enforced by the server', () => {
    const t = duel(10); const wp = WEAPONS[0]; t.A.mg.ammo[0] = 1; t.A.mg.reloadAt = 0; vi.advanceTimersByTime(3000); t.w.mg.shoot(t.A, { t: 'shoot', w: 0, ...t.aim() });
    expect(t.A.mg.ammo[0]).toBe(0); expect(t.A.mg.reloadAt).toBeGreaterThan(Date.now()); // auto-reload started
    t.rec.length = 0; t.w.mg.shoot(t.A, { t: 'shoot', w: 0, ...t.aim() }); expect(t.rec.length).toBe(0); // cannot fire while reloading
    vi.advanceTimersByTime(wp.reload * 1000 + 50); expect(t.A.mg.ammo[0]).toBe(wp.mag);
  });
});
