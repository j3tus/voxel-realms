// With ADMIN_PORT set (the default for ./vr and docker compose), the public game port must never reach the admin, and in-game moderation must still work.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from './wsbin.cjs';
import { newAccount } from './helpers.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), PORT = 8171, ADMIN = 8172, PW = 'test-admin-password-123';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const H = { Authorization: 'Bearer ' + PW };
let proc, data;
beforeAll(async () => {
  data = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-adminport-')); proc = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), ADMIN_PORT: String(ADMIN), DATA_DIR: data, ADMIN_PASSWORD: PW, LOG_LEVEL: 'error', VR_BOT_PROTECTION: 'off' }, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/api/health`)).ok) break; } catch { /* starting */ } await sleep(150); }
  await sleep(300);
}, 20000);
afterAll(async () => { await new Promise(r => { proc.once('exit', r); proc.kill(); setTimeout(r, 12000); }); fs.rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); });

const join = token => new Promise((res, rej) => {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws/main`);
  ws.on('message', (d, bin) => { if (bin) return; const m = JSON.parse(d); if (m.t === 'challenge') ws.send(JSON.stringify({ t: 'hello', v: 2, token })); if (m.t === 'init') res({ ws, id: m.id }); if (m.t === 'kick') rej(new Error(m.reason)); });
});

describe('admin port isolation', () => {
  it('answers 404 on the game port for admin paths, however they are spelled', async () => {
    for (const p of ['/api/admin/status', '/api/%61dmin/status', '/%61pi/admin/status', '/api/admin/%73tatus', '/%61dmin/', '/%61dmin/index.html'])
      expect((await fetch(`http://127.0.0.1:${PORT}${p}`, { headers: H })).status, p).toBe(404);
    expect((await fetch(`http://127.0.0.1:${ADMIN}/api/admin/status`, { headers: H })).status).toBe(200);
  });
  it('lets an in-game operator kick a player', async () => {
    const op = await join(await newAccount(PORT)), other = await join(await newAccount(PORT));
    await fetch(`http://127.0.0.1:${ADMIN}/api/admin/players/${op.id}/op`, { method: 'POST', headers: { ...H, 'Content-Type': 'application/json' }, body: '{"value":true}' });
    const players = await (await fetch(`http://127.0.0.1:${ADMIN}/api/admin/players`, { headers: H })).json();
    const closed = new Promise(r => other.ws.on('close', () => r(true)));
    op.ws.send(JSON.stringify({ t: 'chat', text: '/kick ' + players.find(p => p.id === other.id).name }));
    expect(await Promise.race([closed, sleep(3000).then(() => false)])).toBe(true);
    op.ws.close();
  });
});
