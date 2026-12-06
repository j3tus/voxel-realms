import { describe, it, expect } from 'vitest';
import crypto from 'node:crypto';
import { sha256, solvePow, leadingZeroBits } from '../shared/pow.js';
import { createBotGuard } from '../server/botguard.js';

describe('shared/pow', () => {
  it('sha256 matches node crypto for assorted lengths (incl. block boundaries)', () => {
    for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 1000]) { const b = crypto.randomBytes(n); expect(Buffer.from(sha256(b)).toString('hex')).toBe(crypto.createHash('sha256').update(b).digest('hex')); }
    expect(Buffer.from(sha256(new TextEncoder().encode('abc'))).toString('hex')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
  it('solvePow finds a valid counter that the server accepts', () => {
    const g = createBotGuard(() => ({ mode: 'enforce', bits: 12, secret: 's' })), ch = g.challenge();
    const pow = solvePow(ch.nonce, ch.bits); expect(g.verify(ch, { pow }).ok).toBe(true); expect(leadingZeroBits(crypto.createHash('sha256').update(ch.nonce + ':' + pow).digest())).toBeGreaterThanOrEqual(12);
  });
});

describe('bot guard', () => {
  const mk = (mode = 'enforce') => createBotGuard(() => ({ mode, bits: 10, secret: 'top-secret-dev-key' }));
  it('refuses clients with no/invalid proof, accepts the right proof, and never accepts a replayed proof for another nonce', () => {
    const g = mk(), ch = g.challenge(), ch2 = g.challenge();
    expect(g.verify(ch, {}).ok).toBe(false); expect(g.verify(ch, { pow: 'abc' }).ok).toBe(false);
    const good = solvePow(ch.nonce, ch.bits); expect(g.verify(ch, { pow: good }).ok).toBe(true);
    let replay = 0; for (let i = 0; i < 20; i++) if (g.verify(ch2, { pow: good }).ok) replay++; expect(replay).toBeLessThan(2); // ~1/1024 chance per try
  });
  it('developer bypass: only the HMAC of THIS nonce with the right secret works', () => {
    const g = mk(), ch = g.challenge(), other = g.challenge();
    expect(g.verify(ch, { bypass: g.bypassFor('top-secret-dev-key', ch.nonce) })).toMatchObject({ ok: true, bypass: true });
    expect(g.verify(ch, { bypass: g.bypassFor('wrong-secret', ch.nonce) }).ok).toBe(false);
    expect(g.verify(other, { bypass: g.bypassFor('top-secret-dev-key', ch.nonce) }).ok).toBe(false); // captured bypass cannot be replayed
    expect(g.verify(ch, { bypass: 'top-secret-dev-key' }).ok).toBe(false); // sending the raw secret is not accepted either
  });
  it('off mode issues no challenge; behaviour tracker flags spam and camera-less movement', () => {
    expect(mk('off').challenge()).toBeNull();
    const t = mk().tracker(); let r = null; for (let i = 0; i < 5; i++) r = t.msg({ t: 'chat', text: 'BUY GOLD' }, 1000 + i); expect(r).toMatchObject({ kick: true });
    const w = mk().tracker(); let last = null; for (let k = 0; k < 3; k++) for (let i = 0; i < 450; i++) { const r2 = w.msg({ t: 'pos', x: (k * 450 + i) * .3, z: 0, yaw: 1, pitch: 0 }, (k * 450 + i) * 66); if (r2) last = r2; }
    expect(last).toMatchObject({ kick: true });
    const human = mk().tracker(); let flagged = 0; for (let i = 0; i < 1800; i++) if (human.msg({ t: 'pos', x: i * .3, z: 0, yaw: Math.sin(i / 20) * .5, pitch: Math.sin(i / 33) * .2 }, i * 66)) flagged++; expect(flagged).toBe(0);
  });
});
