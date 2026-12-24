import { describe, it, expect } from 'vitest';
import crypto from 'node:crypto';
import { createThrottle } from '../server/throttle.js';
import { isPrivateIp } from '../server/net.js';
import { createIdentity } from '../server/identity.js';
import { GameWorld } from '../server/world.js';

describe('admin login throttle', () => {
  it('locks out the guesser, not the owner, even when many addresses are guessing', () => {
    let t = 1e9; const th = createThrottle(() => t);
    for (let i = 0; i < 60; i++) th.failed('10.0.' + i + '.1');
    expect(th.blocked('10.0.3.1')).toBe(true); // one failure is enough during a spread-out attack
    expect(th.blocked('203.0.113.9')).toBe(false); // the owner's address has a clean record
    for (let i = 0; i < 5; i++) th.failed('198.51.100.7');
    t += 30000; expect(th.blocked('198.51.100.7')).toBe(true);
    t += 3600000; expect(th.blocked('198.51.100.7')).toBe(false);
  });
});

describe('who is told the LAN addresses', () => {
  it('only private and Tailscale callers', () => {
    for (const ip of ['127.0.0.1', '::1', '::ffff:192.168.1.4', '10.1.2.3', '172.20.0.2', '100.101.102.103', 'fd7a:115c::1']) expect(isPrivateIp(ip), ip).toBe(true);
    for (const ip of ['8.8.8.8', '172.32.0.1', '100.128.0.1', '2001:db8::1', '']) expect(isPrivateIp(ip), ip).toBe(false);
  });
});

describe('hosted sign-in', () => {
  it('stays off for a key set with neither issuer nor audience', () => {
    expect(createIdentity({ AUTH_JWKS_URL: 'https://id.example/keys' }).enabled).toBe(false);
    expect(createIdentity({ AUTH_JWKS_URL: 'https://id.example/keys', AUTH_AUDIENCE: 'vr' }).enabled).toBe(true);
  });
  it('does not refetch the key set for every unknown key id', async () => {
    let fetches = 0; const id = createIdentity({ AUTH_JWKS_URL: 'https://id.example/keys', AUTH_AUDIENCE: 'vr' }, async () => { fetches++; return { ok: true, json: async () => ({ keys: [] }) }; });
    const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
    for (let i = 0; i < 10; i++) await id.verify(b64({ alg: 'RS256', kid: crypto.randomUUID() }) + '.' + b64({ sub: 'x' }) + '.sig');
    expect(fetches).toBe(1);
  });
});

describe('game rules the server enforces', () => {
  const hooks = { log() {}, event() {}, motd: () => '', save() {}, worlds: () => [] };
  const make = (mode, extra = {}) => { const sent = []; const w = new GameWorld({ id: 'h', name: 'h', seed: 3, type: 'flat', mode, economy: false, mobs: false, maxPlayers: 8, ...extra }, null, hooks);
    const p = w.join({ readyState: 1, bufferedAmount: 0, send() {}, close() {}, terminate() {} }, { name: 'a', uid: '1' }, 'ip'); w.send = (_, m) => sent.push(m); return { w, p, sent }; };

  it('pays no bounty where the economy is off', () => {
    const { w, p } = make('creative'); w.eco.bounties = [{ id: 3, qty: 1, reward: 500, taken: false, uid: 'abc' }];
    const before = w.wallet(p).coins; w.handle(p, { t: 'bounty', uid: 'abc' }); expect(w.wallet(p).coins).toBe(before);
  });
  it('stops a speed hack but allows ordinary movement', () => {
    const { w, p, sent } = make('creative'); const x0 = p.x;
    w.handle(p, { t: 'pos', x: x0 + 1, y: p.y, z: p.z }); expect(p.x).toBe(x0 + 1);
    for (let i = 1; i <= 20; i++) w.handle(p, { t: 'pos', x: p.x + 70, y: p.y, z: p.z });
    expect(p.x - x0).toBeLessThan(150); expect(sent.some(m => m.t === 'tp')).toBe(true);
  });
});
