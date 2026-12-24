// A single malformed message must never stop the server.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from './wsbin.cjs';
import { newAccount } from './helpers.js';
import { solvePow } from '../shared/pow.js';
import { msgpackEncode, F_MSGPACK } from '../shared/binproto.js';
import { parseGameObject } from '../server/protocol.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), PORT = 8173;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let proc, data;
beforeAll(async () => {
  data = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-malformed-')); proc = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), DATA_DIR: data, ADMIN_PASSWORD: 'test-admin-password-123', LOG_LEVEL: 'error', VR_BOT_PROTECTION: 'enforce' }, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/api/health`)).ok) break; } catch { /* starting */ } await sleep(150); }
}, 20000);
afterAll(async () => { await new Promise(r => { if (proc.exitCode !== null) return r(); proc.once('exit', r); proc.kill(); setTimeout(r, 12000); }); fs.rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); });

const alive = async () => { await sleep(500); return proc.exitCode === null && (await fetch(`http://127.0.0.1:${PORT}/api/health`)).ok; };

describe('malformed input', () => {
  it('rejects a position whose optional fields are not numbers', () => {
    expect(parseGameObject({ t: 'pos', x: 1, y: 2, z: 3, yaw: { valueOf: 1 } })).toBeNull();
    expect(parseGameObject({ t: 'pos', x: 1, y: 2, z: 3, yaw: 1, pitch: 0, st: 1 })).not.toBeNull();
  });
  it('survives odd JSON on the unauthenticated admin stream', async () => {
    for (const msg of ['null', '{"t":"auth","token":{"toString":1}}']) {
      const ws = new WebSocket(`ws://127.0.0.1:${PORT}/api/admin/stream`); ws.on('error', () => {});
      await new Promise(r => ws.once('open', r)); ws.send(Buffer.from(msg)); expect(await alive(), msg).toBe(true); ws.close();
    }
  });
  it('survives a bad position from a signed-in player', async () => {
    const token = await newAccount(PORT), ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws/main`);
    await new Promise(res => ws.on('message', (d, bin) => { if (bin) return; const m = JSON.parse(d); if (m.t === 'challenge') ws.send(JSON.stringify({ t: 'hello', v: 2, token, pow: solvePow(m.nonce, m.bits) })); if (m.t === 'init') res(); }));
    ws.send(Buffer.concat([Buffer.from([F_MSGPACK]), Buffer.from(msgpackEncode({ t: 'pos', x: 1, y: 30, z: 1, yaw: { valueOf: 1, toString: 1 } }))]));
    expect(await alive()).toBe(true); ws.close();
  }, 20000);
});
