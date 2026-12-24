import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from './wsbin.cjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), PORT = 8178;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let proc, data;
beforeAll(async () => {
  data = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-proxy-')); proc = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), DATA_DIR: data, ADMIN_PASSWORD: 'test-admin-password-123', LOG_LEVEL: 'error', MAX_PER_IP: '1', TRUST_PROXY: '127.0.0.2' }, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/api/health`)).ok) break; } catch { /* starting */ } await sleep(150); }
}, 20000);
afterAll(async () => { await new Promise(r => { proc.once('exit', r); proc.kill(); setTimeout(r, 12000); }); fs.rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); });

// resolves true if the server keeps the connection, false if it refuses it
const stays = (from, forwardedFor, open) => new Promise(res => { const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws/main`, { localAddress: from, headers: { 'X-Forwarded-For': forwardedFor } }); open.push(ws); const t = setTimeout(() => res(true), 700); ws.on('close', () => { clearTimeout(t); res(false); }); });

describe.skipIf(process.platform !== 'linux')('behind a proxy named in TRUST_PROXY', () => {
  it('limits by the forwarded player address, and ignores the header from anyone else', async () => {
    const open = [];
    expect(await stays('127.0.0.2', '203.0.113.1', open)).toBe(true);
    expect(await stays('127.0.0.2', '203.0.113.2', open)).toBe(true);
    expect(await stays('127.0.0.2', '203.0.113.1', open)).toBe(false);
    expect(await stays('127.0.0.3', '203.0.113.7', open)).toBe(true);
    expect(await stays('127.0.0.3', '203.0.113.8', open)).toBe(false); // untrusted: still one address
    for (const ws of open) ws.terminate();
  });
});
