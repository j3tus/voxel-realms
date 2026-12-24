import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from './wsbin.cjs';
import { newAccount } from './helpers.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), PORT = 8176;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let proc, data;
beforeAll(async () => {
  data = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-priv-')); proc = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), DATA_DIR: data, ADMIN_PASSWORD: 'test-admin-password-123', LOG_LEVEL: 'error', VR_BOT_PROTECTION: 'off' }, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/api/health`)).ok) break; } catch { /* starting */ } await sleep(150); }
}, 20000);
afterAll(async () => { await new Promise(r => { proc.once('exit', r); proc.kill(); setTimeout(r, 12000); }); fs.rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); });

describe('private games', () => {
  it('are not listed by the public info endpoint', async () => {
    const token = await newAccount(PORT), ids = async () => (await (await fetch(`http://127.0.0.1:${PORT}/api/info`)).json()).worlds.map(w => w.id);
    const before = await ids(), seen = [];
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws/main`);
    ws.on('message', (d, bin) => { if (bin) return; const m = JSON.parse(d); seen.push(m); if (m.t === 'challenge') ws.send(JSON.stringify({ t: 'hello', v: 2, token })); if (m.t === 'init') ws.send(JSON.stringify({ t: 'chat', text: '/create pvp' })); });
    for (let i = 0; i < 100 && !seen.some(m => /created|\/join/i.test(m.text || '')); i++) await sleep(150);
    expect(seen.some(m => /created|\/join/i.test(m.text || ''))).toBe(true); // the game really was made
    expect(await ids()).toEqual(before);
    ws.close();
  });
});
