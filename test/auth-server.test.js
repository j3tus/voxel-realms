// End-to-end sign-in rules against real server processes: there are no guests. Everyone needs an account (built-in, or a hosted/custom identity
// provider's JWT); only a developer holding the bot-protection bypass secret may join without one. Also protocol-version negotiation.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from './wsbin.cjs';
import { newAccount } from './helpers.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function boot(port, env) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-authsrv-')); const p = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: String(port), DATA_DIR: data, ADMIN_PASSWORD: 'test-admin-password-123', LOG_LEVEL: 'error', MAX_PER_IP: '100', WS_RATE: '1000', VR_BOT_PROTECTION: 'off', ...env }, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/health`)).ok) break; } catch { /* starting */ } await sleep(150); }
  return { port, data, async stop() { await new Promise(r => { p.once('exit', r); p.kill(); setTimeout(r, 12000); }); fs.rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); } };
}
const post = (port, p, body) => fetch(`http://127.0.0.1:${port}${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(async r => ({ status: r.status, j: await r.json() }));
const join = (port, hello) => new Promise(res => { const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/main`); let out = { init: null, kick: null }; ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', ...hello }))); ws.on('message', (d, bin) => { if (bin) return; const m = JSON.parse(d); if (m.t === 'init') { out.init = m; res({ ...out, ws }); } if (m.t === 'kick') out.kick = m.reason; }); ws.on('close', () => res({ ...out, ws })); setTimeout(() => res({ ...out, ws }), 4000); });
const b64u = b => Buffer.from(b).toString('base64url');
const hs256 = (payload, secret) => { const h = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' })), p = b64u(JSON.stringify(payload)); return `${h}.${p}.${b64u(crypto.createHmac('sha256', secret).update(h + '.' + p).digest())}`; };

describe('sign-in is required (no guests)', () => {
  let s; beforeAll(async () => { s = await boot(8141, {}); }, 20000); afterAll(() => s.stop());
  it('advertises that sign-in is required, refuses anonymous clients, and admits a signed-in player under the account name', async () => {
    const info = await (await fetch(`http://127.0.0.1:${s.port}/api/info`)).json(); expect(info.auth.required).toBe(true); expect(info.auth.local).toBe(true); expect(typeof info.version).toBe('string'); expect(info.protocol).toBe(2);
    const anon = await join(s.port, { name: 'Anon', uid: 'abc', v: 2 }); expect(anon.init).toBeNull(); expect(anon.kick).toMatch(/Sign in/i);
    const forged = await join(s.port, { name: 'Anon', uid: 'acct-123', token: 'x'.repeat(40), v: 2 }); expect(forged.init).toBeNull(); expect(forged.kick).toMatch(/expired|sign in/i); // a made-up session or a copied uid gets nothing
    const reg = await post(s.port, '/api/auth/register', { name: 'Zed_9', password: 'a-long-password' }); expect(reg.status).toBe(200);
    const ok = await join(s.port, { name: 'SomeoneElse', token: reg.j.token, uid: 'spoofed', v: 2 }); expect(ok.init).not.toBeNull(); ok.ws.close();
    expect((await post(s.port, '/api/auth/register', { name: 'zed_9', password: 'another-password' })).status).toBe(409);
    expect((await post(s.port, '/api/auth/login', { name: 'Zed_9', password: 'not-the-password' })).status).toBe(401);
  }, 25000);
  it('registration can be closed by the admin, and the old guest mode is gone', async () => {
    expect((await fetch(`http://127.0.0.1:${s.port}/api/admin/auth`)).status).toBe(401);
    const r = await fetch(`http://127.0.0.1:${s.port}/api/admin/auth`, { method: 'PATCH', headers: { Authorization: 'Bearer test-admin-password-123', 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'open', registration: false }) });
    const j = await r.json(); expect(j.registration).toBe(false); expect(j.mode).toBeUndefined(); // 'open' is ignored: there is no open mode
    expect((await post(s.port, '/api/auth/register', { name: 'Late', password: 'a-long-password' })).status).toBe(403);
  }, 15000);
});

describe('hosted / custom identity provider (JWT)', () => {
  const SECRET = 'a-shared-secret-for-tests-only-123456';
  let s; beforeAll(async () => { s = await boot(8146, { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'anon-public-key', SUPABASE_JWT_SECRET: SECRET }); }, 20000); afterAll(() => s.stop());
  const claims = (o = {}) => ({ sub: '3f2c9b1e-0000-4000-8000-0123456789ab', iss: 'https://example.supabase.co/auth/v1', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600, user_metadata: { username: 'Skylar' }, ...o });
  it('advertises the hosted provider (public key only) and signs in with a valid token under the provider identity and name', async () => {
    const info = await (await fetch(`http://127.0.0.1:${s.port}/api/info`)).json(); expect(info.auth.hosted).toEqual({ provider: 'supabase', url: 'https://example.supabase.co', anonKey: 'anon-public-key' }); expect(JSON.stringify(info)).not.toContain(SECRET);
    const ok = await join(s.port, { name: 'ignored', token: hs256(claims(), SECRET), v: 2 }); expect(ok.init).not.toBeNull(); ok.ws.close();
  }, 15000);
  it('rejects tampered, expired, wrong-issuer, wrong-audience and unsigned tokens', async () => {
    for (const [label, tok] of [['wrong secret', hs256(claims(), 'another-secret-another-secret-12345')], ['expired', hs256(claims({ exp: Math.floor(Date.now() / 1000) - 3600 }), SECRET)], ['issuer', hs256(claims({ iss: 'https://evil.example/auth/v1' }), SECRET)], ['audience', hs256(claims({ aud: 'other' }), SECRET)],
      ['alg none', `${b64u(JSON.stringify({ alg: 'none' }))}.${b64u(JSON.stringify(claims()))}.`]]) { const r = await join(s.port, { name: 'X', token: tok, v: 2 }); expect(r.init, label).toBeNull(); }
  }, 30000);
});

describe('version compatibility', () => {
  let s; beforeAll(async () => { s = await boot(8147, {}); }, 20000); afterAll(() => s.stop());
  it('refuses a client with a different protocol and says which side to update', async () => {
    const token = await newAccount(s.port);
    const old = await join(s.port, { name: 'Old', token, v: 1, ver: '0.9.0' }); expect(old.init).toBeNull(); expect(old.kick).toMatch(/too old|Update/i);
    const newer = await join(s.port, { name: 'New', token, v: 9, ver: '9.0.0' }); expect(newer.init).toBeNull(); expect(newer.kick).toMatch(/older version|server owner/i);
    const same = await join(s.port, { name: 'Same', token, v: 2, ver: '1.1.1' }); expect(same.init).not.toBeNull(); same.ws.close();
  }, 25000);
});
