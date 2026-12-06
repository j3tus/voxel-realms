// End-to-end bot protection against a real server process: scripted clients are refused, real clients (proof of work) and developers
// (private bypass secret) get in.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from './wsbin.cjs';
import { solvePow } from '../shared/pow.js';
import { newAccount } from './helpers.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..'), SECRET = 'dev-only-secret-for-tests', PORT = 8143;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let proc, data, TOKEN = '';
beforeAll(async () => {
  data = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-guard-')); proc = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), DATA_DIR: data, ADMIN_PASSWORD: 'test-admin-password-123', LOG_LEVEL: 'error', MAX_PER_IP: '100', WS_RATE: '1000', VR_BOT_PROTECTION: 'enforce', VR_BOT_BYPASS_SECRET: SECRET }, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/api/health`)).ok) break; } catch { /* starting */ } await sleep(150); }
  TOKEN = await newAccount(PORT);
}, 20000);
afterAll(async () => { await new Promise(r => { proc.once('exit', r); proc.kill(); setTimeout(r, 12000); }); fs.rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); });

/** connect; `how(challenge)` returns the extra hello fields (or null to send a naive hello straight away, like a simple script) */
const join = (how, name = 'T') => new Promise(res => {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws/main`), out = { init: false, kick: null, challenge: null }; const done = () => { res(out); try { ws.close(); } catch { /* closed */ } };
  ws.on('open', () => { if (!how) ws.send(JSON.stringify({ t: 'hello', name })); });
  ws.on('message', (d, bin) => { if (bin) return; const m = JSON.parse(d); if (m.t === 'challenge') { out.challenge = m; if (how) ws.send(JSON.stringify({ t: 'hello', name, token: TOKEN, ...how(m) })); } if (m.t === 'init') { out.init = true; done(); } if (m.t === 'kick') out.kick = m.reason; });
  ws.on('close', () => res(out)); setTimeout(done, 4000);
});

describe('bot protection (enforce)', () => {
  it('refuses a naive scripted client, and a client with a wrong proof', async () => {
    const naive = await join(null); expect(naive.challenge).not.toBeNull(); expect(naive.init).toBe(false); expect(naive.kick).toMatch(/Automated/);
    const wrong = await join(() => ({ pow: '1' })); expect(wrong.init).toBe(false);
  });
  it('admits a client that solves the proof of work (the real game client does this)', async () => {
    const ok = await join(c => ({ pow: solvePow(c.nonce, c.bits) })); expect(ok.init).toBe(true);
  }, 15000);
  it('admits a developer who proves the private secret, and refuses a wrong one', async () => {
    const dev = await join(c => ({ bypass: crypto.createHmac('sha256', SECRET).update('vr-bypass:' + c.nonce).digest('hex') })); expect(dev.init).toBe(true);
    const bad = await join(c => ({ bypass: crypto.createHmac('sha256', 'guess').update('vr-bypass:' + c.nonce).digest('hex') })); expect(bad.init).toBe(false);
  }, 15000);
  it('does not expose the secret publicly; admin can read it', async () => {
    const info = await (await fetch(`http://127.0.0.1:${PORT}/api/info`)).text(); expect(info).not.toContain(SECRET);
    expect((await fetch(`http://127.0.0.1:${PORT}/api/admin/botguard/secret`)).status).toBe(401);
    const r = await (await fetch(`http://127.0.0.1:${PORT}/api/admin/botguard/secret`, { headers: { Authorization: 'Bearer test-admin-password-123' } })).json(); expect(r.secret).toBeTruthy();
  });
});
