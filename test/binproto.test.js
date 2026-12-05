import { describe, it, expect } from 'vitest';
import { msgpackEncode, msgpackDecode, encodeClient, decodeClient, encodeServer, decodeServer } from '../shared/binproto.js';

const rt = o => msgpackDecode(msgpackEncode(o));
describe('binary protocol', () => {
  it('round-trips every scalar kind exactly (ints, negatives, big ints, strings incl. unicode, bools, null)', () => {
    for (const v of [0, 1, 127, 128, 255, 256, 65535, 65536, 4294967295, 4294967296, 2 ** 40, -1, -32, -33, -128, -129, -32768, -32769, -2147483648, -2147483649, 1e12, true, false, null, '', 'a', 'héllo ✓ 🎮', 'x'.repeat(40), 'y'.repeat(300), 'z'.repeat(70000)]) expect(rt(v)).toEqual(v);
  });
  it('non-integers never change by more than 0.001, and big or precise doubles stay exact', () => {
    for (const v of [0.5, 12.34, -7.125, 99999.5, 0.001, 3.14159, 8912.345, 1234567.891, 1e-9, -0.25]) { const r = rt(v); expect(Math.abs(r - v)).toBeLessThanOrEqual(0.0005 + 1e-12); }
    expect(rt(8912.345)).toBe(8912.345); expect(rt(1234567.891)).toBe(1234567.891);
  });
  it('round-trips nested messages like the real protocol', () => {
    const msgs = [{ t: 'init', id: 7, seed: 123456789, gen: { type: 'sky', mode: 'tdm' }, spawn: [.5, 61, .5], bin: true }, { t: 'shot', id: 3, w: 1, from: [1.25, 30.5, -4.75], to: [[10.5, 30.25, 2], [11, 30, 2.5]], hits: [[10.5, 30.25, 2, 1, .5, -.1, .8]] }, { t: 'edits', list: Array.from({ length: 500 }, (_, i) => [i, i % 80, 0 - i, i % 30]), last: false }, { t: 'chat', name: 'Ünï', text: 'hi 🎮', sys: false }, { t: 'x', a: [], b: {}, c: [[[]]] }];
    for (const m of msgs) expect(rt(m)).toEqual(m);
    const big = { k: Object.fromEntries(Array.from({ length: 40 }, (_, i) => ['key' + i, i])), arr: Array.from({ length: 70000 }, (_, i) => i & 255) }; expect(rt(big)).toEqual(big);
  });
  it('hot client frames are tiny and decode exactly', () => {
    const pos = { t: 'pos', x: 123.45, y: 61.2, z: -88.5, yaw: 1.5, pitch: -.3, st: 3 }, p = encodeClient(pos), d = decodeClient(p);
    expect(p.length).toBe(22); expect(JSON.stringify(pos).length).toBeGreaterThan(60); expect(d.t).toBe('pos'); expect(d.x).toBeCloseTo(123.45, 3); expect(d.z).toBeCloseTo(-88.5, 3); expect(d.yaw).toBeCloseTo(1.5, 5); expect(d.st).toBe(3);
    expect(decodeClient(encodeClient({ t: 'ping', ts: 8912.345 }))).toEqual({ t: 'ping', ts: 8912.345 });
    expect(decodeClient(encodeClient({ t: 'block', x: -100, y: 63, z: 2000000, id: 12 }))).toEqual({ t: 'block', x: -100, y: 63, z: 2000000, id: 12 });
    expect(encodeClient({ t: 'block', x: -100, y: 63, z: 2000000, id: 12 }).length).toBe(12);
    expect(decodeClient(encodeClient({ t: 'chat', text: 'hello there' }))).toEqual({ t: 'chat', text: 'hello there' });
    expect(decodeServer(encodeServer({ t: 'pong', ts: 1234.5678 }))).toEqual({ t: 'pong', ts: 1234.5678 });
    expect(decodeServer(encodeServer({ t: 'hp', hp: 80, ammo: [12, 30, 6, 5] }))).toEqual({ t: 'hp', hp: 80, ammo: [12, 30, 6, 5] });
  });
  it('rejects garbage without throwing', () => {
    for (let i = 0; i < 300; i++) { const g = new Uint8Array(1 + (Math.random() * 40 | 0)); for (let k = 0; k < g.length; k++) g[k] = Math.random() * 256; expect(() => decodeClient(g)).not.toThrow(); expect(() => decodeServer(g)).not.toThrow(); }
    expect(decodeClient(new Uint8Array([0x50, 1, 2]))).toBeNull(); expect(decodeClient(new Uint8Array([0x99]))).toBeNull();
  });
  it('is much smaller than JSON for typical traffic', () => {
    const typical = [{ t: 'shot', id: 3, w: 1, from: [1.25, 30.5, -4.75], to: [[10.5, 30.25, 2]], hits: [] }, { t: 'hp', hp: 80, ammo: [12, 30, 6, 5], gw: -1, team: 0 }, { t: 'hitmark', head: true, kill: false, n: 38, zone: 'head', pt: [1.5, 2.5, 3.5] }, { t: 'block', x: 10, y: 61, z: -4, id: 3 }];
    let j = 0, b = 0; for (const m of typical) { j += JSON.stringify(m).length; b += encodeServer(m).length; } expect(b).toBeLessThan(j * .75);
  });
});
