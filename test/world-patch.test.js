import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), PORT = 8177, PW = 'test-admin-password-123';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let proc, data;
beforeAll(async () => {
  data = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-patch-')); proc = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), DATA_DIR: data, ADMIN_PASSWORD: PW, LOG_LEVEL: 'error' }, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/api/health`)).ok) break; } catch { /* starting */ } await sleep(150); }
}, 20000);
afterAll(async () => { await new Promise(r => { proc.once('exit', r); proc.kill(); setTimeout(r, 12000); }); fs.rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); });

const call = (method, p, body) => fetch(`http://127.0.0.1:${PORT}/api/admin${p}`, { method, headers: { Authorization: 'Bearer ' + PW, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) });
const saved = id => JSON.parse(fs.readFileSync(path.join(data, 'config.json'), 'utf8')).worlds.find(w => w.id === id);

describe('editing a world', () => {
  it('changes only the settings that were sent', async () => {
    const { id } = await (await call('POST', '/worlds', { name: 'Farm', mode: 'survival', economy: true, mobs: false, hostile: false, maxPlayers: 40, dayLength: 900 })).json();
    expect((await call('PATCH', '/worlds/' + id, { name: 'Ranch' })).status).toBe(200);
    expect(saved(id)).toMatchObject({ name: 'Ranch', economy: true, mobs: false, hostile: false, maxPlayers: 40, dayLength: 900 });
    expect((await call('PATCH', '/worlds/' + id, { dayLength: 1 })).status).toBe(400);
  });
});
