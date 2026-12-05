import { describe, it, expect } from 'vitest';
import { GameWorld } from '../server/world.js';
import { ceToCompact, compactToCe } from '../server/store.js';

const hooks = { log() {}, event() {}, motd: () => '', save() {}, worlds: () => [] };
const mk = saved => { const w = new GameWorld({ id: 't', name: 't', seed: 3, type: 'flat', mode: 'creative', economy: false, mobs: false, maxPlayers: 8 }, saved || null, hooks); const [sx, , sz] = w.spawn; for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) w.chunk(Math.floor(sx / 16) + a, Math.floor(sz / 16) + b); return w; };
const waterCount = (w, cx, cz, r, y0, y1) => { let n = 0; for (let x = cx - r; x <= cx + r; x++) for (let z = cz - r; z <= cz + r; z++) for (let y = y0; y <= y1; y++) if (w.getB(x, y, z) === 7) n++; return n; };

describe('water pump in a real world', () => {
  it('placed like any block, it floods the surrounding area over a few seconds, and keeps working after the world is saved and reloaded', () => {
    const w = mk(); w.join({ readyState: 1, bufferedAmount: 0, send() {}, close() {}, terminate() {} }, { name: 'P', uid: 'u' }, '1.1.1.1'); const [sx, sy, sz] = w.spawn, X = Math.floor(sx) + 20, Z = Math.floor(sz), gy = Math.floor(sy);
    // dig a 7x7x2 pit and put the pump at ground level on its edge-adjacent cell
    for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) for (let y = gy - 3; y < gy; y++) w.setBlock(X + x, y, Z + z, 0);
    w.setBlock(X, gy - 1, Z, 31); expect(w.fluid.pumps.size).toBe(1);
    for (let i = 0; i < 200; i++) w.tick();
    const filled = waterCount(w, X, Z, 3, gy - 3, gy); expect(filled).toBeGreaterThan(40); // the pit fills (and the pump keeps going while there is somewhere to flow)
    // persistence: a fresh world built from the saved edits knows about the pump again
    const saved = { ce: compactToCe(ceToCompact(w.ce)) }, w2 = mk(saved); expect(w2.fluid.pumps.size).toBe(1);
    w.setBlock(X, gy - 1, Z, 0); expect(w.fluid.pumps.size).toBe(0); // breaking it stops it
  });
});
