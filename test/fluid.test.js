import { describe, it, expect } from 'vitest';
import { Fluid, isWater, waterLevel, FLOW0 } from '../shared/fluid.js';
const mk = () => {
  const m = new Map(); const get = (x, y, z) => y < 0 ? 3 : (m.get(x + ',' + y + ',' + z) ?? (y === 0 ? 3 : 0));
  const f = new Fluid(get, (x, y, z, id) => m.set(x + ',' + y + ',' + z, id));
  const run = () => { for (let i = 0; i < 200 && f.step(); i++); };
  return { m, get, f, run, put: (x, y, z, id) => { m.set(x + ',' + y + ',' + z, id); f.poke(x, y, z); } };
};
describe('fluid', () => {
  it('spreads horizontally and decays to level 1', () => {
    const t = mk(); t.put(0, 1, 0, 7); t.run();
    expect(waterLevel(t.get(1, 1, 0))).toBe(7); expect(waterLevel(t.get(7, 1, 0))).toBe(1); expect(t.get(8, 1, 0)).toBe(0);
  });
  it('falls down a hole', () => {
    const t = mk(); t.m.set('1,0,0', 0); t.m.set('1,-1,0', 3); t.put(0, 1, 0, 7); t.run();
    expect(isWater(t.get(1, 0, 0))).toBe(true);
  });
  it('retracts when the source is removed', () => {
    const t = mk(); t.put(0, 1, 0, 7); t.run(); t.put(0, 1, 0, 0); t.run();
    for (let x = -8; x <= 8; x++) expect(isWater(t.get(x, 1, 0))).toBe(false);
  });
  it('does not flood without bound', () => {
    const t = mk(); t.put(0, 1, 0, 7); t.run(); expect(t.m.size).toBeLessThan(300);
  });
  it('waterfall: source over a drop falls and spreads on the floor', () => {
    const t = mk(); t.put(0, 4, 0, 7); t.run();
    for (let y = 1; y <= 3; y++) expect(isWater(t.get(0, y, 0))).toBe(true);
    expect(isWater(t.get(1, 1, 0))).toBe(true);
  });
  it('waterfall retracts fully when the source is removed', () => {
    const t = mk(); t.put(0, 4, 0, 7); t.run(); t.put(0, 4, 0, 0); t.run();
    for (let y = 1; y <= 4; y++) for (let x = -8; x <= 8; x++) expect(isWater(t.get(x, y, 0))).toBe(false);
  });
  it('walls block flow', () => {
    const t = mk(); t.put(2, 1, 0, 3); t.put(0, 1, 0, 7); t.run();
    expect(isWater(t.get(1, 1, 0))).toBe(true); expect(t.get(2, 1, 0)).toBe(3); expect(waterLevel(t.get(3, 1, 0))).toBeLessThan(waterLevel(t.get(1, 1, 0)));
  });
  it('removing one of two sources keeps the other flowing', () => {
    const t = mk(); t.put(0, 1, 0, 7); t.put(6, 1, 0, 7); t.run(); t.put(0, 1, 0, 0); t.run();
    expect(waterLevel(t.get(5, 1, 0))).toBe(7); expect(isWater(t.get(-3, 1, 0))).toBe(false);
  });
  it('never overwrites sources', () => {
    const t = mk(); t.put(0, 1, 0, 7); t.put(2, 1, 0, 7); t.run();
    expect(t.get(0, 1, 0)).toBe(7); expect(t.get(2, 1, 0)).toBe(7);
  });
  it('is stable: a settled pool produces no more changes', () => {
    const t = mk(); t.put(0, 1, 0, 7); t.run(); const snap = JSON.stringify([...t.m]); t.f.poke(0, 1, 0); t.run();
    expect(JSON.stringify([...t.m])).toBe(snap);
  });
});

describe('water pump', () => {
  const mk = (solid) => { const w = new Map(), get = (x, y, z) => w.get(x + ',' + y + ',' + z) ?? (solid(x, y, z) ? 3 : 0), set = (x, y, z, id) => w.set(x + ',' + y + ',' + z, id); return { w, get, set, f: new Fluid(get, set) }; };
  const count = (w, id = 7) => [...w.values()].filter(v => v === id).length;
  it('fills a walled basin completely, from the bottom up, and stops at the pump height', () => {
    // a 9x9 basin (floor y=9, walls around, 4 deep) with the pump hanging inside it at y=13
    const { w, get, set, f } = mk((x, y, z) => y <= 9 || ((Math.abs(x) === 5 || Math.abs(z) === 5) && y <= 13));
    set(0, 13, 0, 31); f.poke(0, 13, 0); expect(f.pumps.size).toBe(1);
    let first = true; for (let i = 0; i < 400; i++) { const n = f.pumpStep(); if (first && n) { first = false; const ys = [...w.entries()].filter(([, v]) => v === 7).map(([k]) => +k.split(',')[1]); expect(Math.max(...ys)).toBeLessThanOrEqual(10 + 1); } f.step(500); if (!n) break; }
    expect(count(w)).toBe(9 * 9 * 4 - 1); // y=10..13 inside the 9x9 basin (minus the cell the pump itself occupies)
    for (const [k, v] of w) if (v === 7) expect(+k.split(',')[1]).toBeLessThanOrEqual(13);
  });
  it('does not flood upward past its own level, beyond its radius, or through walls', () => {
    const { w, f, set } = mk((x, y, z) => y <= 9);       // an open plain: only the radius limits it
    set(0, 10, 0, 31); f.poke(0, 10, 0); for (let i = 0; i < 40; i++) f.pumpStep();
    for (const [k, v] of w) if (v === 7) { const [x, y, z] = k.split(',').map(Number); expect(y).toBeLessThanOrEqual(10); expect(Math.abs(x)).toBeLessThanOrEqual(16); expect(Math.abs(z)).toBeLessThanOrEqual(16); }
    expect(count(w)).toBeGreaterThan(500);
  });
  it('stops when the pump is broken, and caps how many pumps run', () => {
    const { w, f, set } = mk((x, y, z) => y <= 9);
    set(0, 10, 0, 31); f.poke(0, 10, 0); f.pumpStep(); const n1 = count(w); expect(n1).toBeGreaterThan(0);
    set(0, 10, 0, 0); f.poke(0, 10, 0); expect(f.pumps.size).toBe(0); f.pumpStep(); expect(count(w)).toBe(n1);
    for (let i = 0; i < 12; i++) { set(40 + i * 40, 10, 0, 31); f.poke(40 + i * 40, 10, 0); } expect(f.pumps.size).toBe(12); const before = count(w); f.pumpStep(10, 16, 14, 8); expect(count(w) - before).toBeLessThanOrEqual(80); // only 8 of 12 pumps ran
  });
});
