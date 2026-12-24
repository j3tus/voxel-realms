// Bots only fill empty seats: a player arriving at a room they have filled takes one of theirs.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from './wsbin.cjs';
import { newAccount } from './helpers.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), PORT = 8197, PW = 'test-admin-password-123';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const H = { Authorization: 'Bearer ' + PW, 'Content-Type': 'application/json' };
let proc, data;
beforeAll(async () => {
  data = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-seats-')); proc = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), DATA_DIR: data, ADMIN_PASSWORD: PW, VR_BOT_PROTECTION: 'off' }, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/api/health`)).ok) break; } catch { /* starting */ } await sleep(150); }
}, 20000);
afterAll(async () => { await new Promise(r => { proc.once('exit', r); proc.kill(); setTimeout(r, 12000); }); fs.rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }, 20000);

const bots = async id => (await (await fetch(`http://127.0.0.1:${PORT}/api/admin/worlds`, { headers: H })).json()).find(w => w.id === id);
const join = async id => { const token = await newAccount(PORT); return new Promise(res => { const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws/${id}`); ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', token, v: 2 })));
  ws.on('message', (d, bin) => { if (bin) return; const m = JSON.parse(d); if (m.t === 'init') res({ ws, ok: true }); if (m.t === 'kick') res({ ws, ok: false, reason: m.reason }); }); }); };

describe('seats in a room with bots', () => {
  it('a player takes a bot\'s seat, and is only refused once players fill the room', async () => {
    const { id } = await (await fetch(`http://127.0.0.1:${PORT}/api/admin/rooms`, { method: 'POST', headers: H, body: JSON.stringify({ mode: 'ctf', name: 'Seats', players: 3, bots: 8 }) })).json();
    // ask for far more bots than seats: a busy machine runs fewer than asked, never more than fit
    await fetch(`http://127.0.0.1:${PORT}/api/admin/worlds/${id}/bots`, { method: 'PATCH', headers: H, body: JSON.stringify({ bots: 31, fixed: true }) });
    const a = await join(id); expect(a.ok).toBe(true);
    for (let i = 0; i < 40 && (await bots(id)).liveBots < 2; i++) await sleep(250);
    expect((await bots(id)).liveBots).toBe(2); // full: one player, two bots
    const rest = [await join(id), await join(id)]; expect(rest.map(x => x.ok)).toEqual([true, true]);
    const d = await join(id); expect(d).toMatchObject({ ok: false, reason: 'World is full' });
    for (const x of [a, ...rest, d]) x.ws.close();
  }, 30000);
});
