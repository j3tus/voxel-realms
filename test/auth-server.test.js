// End-to-end: a real server process, real HTTP + WebSocket, in both auth modes.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from './wsbin.cjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function boot(port, env) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-authsrv-')); const p = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: String(port), DATA_DIR: data, ADMIN_PASSWORD: 'test-admin-password-123', LOG_LEVEL: 'error', MAX_PER_IP: '100', WS_RATE: '1000', VR_BOT_PROTECTION: 'off', ...env }, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/health`)).ok) break; } catch { /* starting */ } await sleep(150); }
  return { port, data, stop() { p.kill(); fs.rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); } };
}
const post = (port, p, body) => fetch(`http://127.0.0.1:${port}${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(async r => ({ status: r.status, j: await r.json() }));
const join = (port, hello) => new Promise(res => { const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/main`); let out = { init: null, kick: null }; ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', ...hello }))); ws.on('message', (d, bin) => { if (bin) return; const m = JSON.parse(d); if (m.t === 'init') { out.init = m; res({ ...out, ws }); } if (m.t === 'kick') out.kick = m.reason; }); ws.on('close', () => res({ ...out, ws })); setTimeout(() => res({ ...out, ws }), 4000); });

describe('accounts mode', () => {
  let s; beforeAll(async () => { s = await boot(8141, { AUTH_MODE: 'accounts' }); }, 20000); afterAll(() => s.stop());
  it('advertises the mode, refuses guests, and admits a logged-in player under the account name', async () => {
    const info = await (await fetch(`http://127.0.0.1:${s.port}/api/info`)).json(); expect(info.auth.mode).toBe('accounts');
    const guest = await join(s.port, { name: 'Guest', uid: 'abc' }); expect(guest.init).toBeNull(); expect(guest.kick).toMatch(/log in/i);
    const bad = await join(s.port, { name: 'Guest', token: 'x'.repeat(40) }); expect(bad.init).toBeNull(); expect(bad.kick).toMatch(/expired|log in/i);
    const reg = await post(s.port, '/api/auth/register', { name: 'Zed_9', password: 'a-long-password' }); expect(reg.status).toBe(200);
    const ok = await join(s.port, { name: 'SomeoneElse', token: reg.j.token, uid: 'spoofed' }); expect(ok.init).not.toBeNull(); ok.ws.close();
    const dup = await post(s.port, '/api/auth/register', { name: 'zed_9', password: 'another-password' }); expect(dup.status).toBe(409);
    const wrong = await post(s.port, '/api/auth/login', { name: 'Zed_9', password: 'not-the-password' }); expect(wrong.status).toBe(401);
  }, 20000);
});

describe('open mode (public)', () => {
  let s; beforeAll(async () => { s = await boot(8142, {}); }, 20000); afterAll(() => s.stop());
  it('lets guests in, protects registered names, and can be switched via the admin API', async () => {
    const g = await join(s.port, { name: 'Guest1', uid: 'g1' }); expect(g.init).not.toBeNull(); g.ws.close();
    await post(s.port, '/api/auth/register', { name: 'Owner', password: 'a-long-password' });
    const thief = await join(s.port, { name: 'owner', uid: 'g2' }); expect(thief.init).toBeNull(); expect(thief.kick).toMatch(/registered/i);
    const noAdmin = await fetch(`http://127.0.0.1:${s.port}/api/admin/auth`); expect(noAdmin.status).toBe(401);
    const r = await fetch(`http://127.0.0.1:${s.port}/api/admin/auth`, { method: 'PATCH', headers: { Authorization: 'Bearer test-admin-password-123', 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'accounts', registration: false }) }); expect((await r.json()).mode).toBe('accounts');
    const closed = await post(s.port, '/api/auth/register', { name: 'Late', password: 'a-long-password' }); expect(closed.status).toBe(403);
  }, 20000);
});
