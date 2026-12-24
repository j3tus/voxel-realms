import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from './wsbin.cjs';
import { createAuth } from '../server/auth.js';
import { createIdentity } from '../server/identity.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), PORT = 8179, SECRET = 'x'.repeat(32), PW = 'test-admin-password-123';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const jwt = claims => { const b = o => Buffer.from(JSON.stringify(o)).toString('base64url'), d = b({ alg: 'HS256' }) + '.' + b({ exp: Math.floor(Date.now() / 1000) + 600, ...claims }); return d + '.' + crypto.createHmac('sha256', SECRET).update(d).digest('base64url'); };
let proc, data;
beforeAll(async () => {
  data = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-name-')); proc = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), DATA_DIR: data, ADMIN_PASSWORD: PW, LOG_LEVEL: 'error', VR_BOT_PROTECTION: 'off', AUTH_JWT_SECRET: SECRET }, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/api/health`)).ok) break; } catch { /* starting */ } await sleep(150); }
}, 20000);
afterAll(async () => { await new Promise(r => { proc.once('exit', r); proc.kill(); setTimeout(r, 12000); }); fs.rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); });

describe('identities', () => {
  it('a hosted sign-in cannot take the name of a registered player', async () => {
    const r = await fetch(`http://127.0.0.1:${PORT}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Alice', password: 'correct-horse-9' }) });
    expect(r.ok).toBe(true);
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws/main`);
    ws.on('message', (d, bin) => { if (!bin && JSON.parse(d).t === 'challenge') ws.send(JSON.stringify({ t: 'hello', v: 2, token: jwt({ sub: 'other-person', preferred_username: 'alice' }) })); });
    await sleep(1000);
    const names = (await (await fetch(`http://127.0.0.1:${PORT}/api/admin/players`, { headers: { Authorization: 'Bearer ' + PW } })).json()).map(p => p.name);
    ws.close();
    expect(names).toHaveLength(1);
    expect(names[0]).toMatch(/^alice_[0-9a-f]{5}$/);
  });
  it('long provider subjects do not collide', async () => {
    const id = createIdentity({ AUTH_JWT_SECRET: SECRET }), stem = 'auth0|organisation-connection-name|';
    const a = await id.verify(jwt({ sub: stem + 'user-0001' })), b = await id.verify(jwt({ sub: stem + 'user-0002' }));
    expect(a.uid).not.toBe(b.uid);
    expect(a.uid.length).toBeLessThanOrEqual(40);
    expect((await id.verify(jwt({ sub: 'abc-123' }))).uid).toBe('idp-abc-123'); // short ids are unchanged
  });
  it('object property names are ordinary usernames', async () => {
    const auth = createAuth(data + '/nowhere');
    expect(auth.reserved('constructor')).toBe(false);
    await expect(auth.login('constructor', 'whatever-123', 'ip')).rejects.toThrow('Wrong username or password');
  });
});
