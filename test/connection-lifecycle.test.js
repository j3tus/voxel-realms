// Players who have gone, or been kicked, must really be out of the game.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from './wsbin.cjs';
import { newAccount } from './helpers.js';
import { encodeClient } from '../shared/binproto.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), PORT = 8174, PW = 'test-admin-password-123';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const H = { Authorization: 'Bearer ' + PW };
const kp = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
let proc, data, jwks;
beforeAll(async () => {
  // a slow identity provider, so there is a window between the hello and the join
  jwks = http.createServer((q, r) => setTimeout(() => r.end(JSON.stringify({ keys: [{ ...kp.publicKey.export({ format: 'jwk' }), kid: 'k1' }] })), 800));
  await new Promise(r => jwks.listen(0, '127.0.0.1', r));
  data = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-life-')); proc = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), DATA_DIR: data, ADMIN_PASSWORD: PW, LOG_LEVEL: 'error', VR_BOT_PROTECTION: 'off', AUTH_AUDIENCE: 'vr-test', AUTH_JWKS_URL: `http://127.0.0.1:${jwks.address().port}/` }, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/api/health`)).ok) break; } catch { /* starting */ } await sleep(150); }
}, 20000);
afterAll(async () => { await new Promise(r => { proc.once('exit', r); proc.kill(); setTimeout(r, 12000); }); jwks.close(); fs.rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); });

const players = async () => (await fetch(`http://127.0.0.1:${PORT}/api/admin/players`, { headers: H })).json();
const open = (token, onMsg) => { const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws/main`); ws.on('message', (d, bin) => { if (bin) return; const m = JSON.parse(d); if (m.t === 'challenge') ws.send(JSON.stringify({ t: 'hello', v: 2, token })); onMsg?.(m); }); return ws; };
const join = token => new Promise(res => { const seen = []; const ws = open(token, m => { seen.push(m); if (m.t === 'init') res({ ws, seen, id: m.id }); }); });

describe('connection lifecycle', () => {
  it('does not add a player who disconnected while their sign-in was being checked', async () => {
    const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
    const body = b64({ alg: 'RS256', kid: 'k1' }) + '.' + b64({ sub: 'u1', name: 'ghosty', aud: 'vr-test', exp: Math.floor(Date.now() / 1000) + 600 });
    const ws = open(body + '.' + crypto.sign('RSA-SHA256', Buffer.from(body), kp.privateKey).toString('base64url'));
    await sleep(300); ws.close(); await sleep(1500);
    expect((await players()).map(p => p.name)).not.toContain('ghosty');
  });
  it('ignores a kicked client that keeps the socket open and keeps sending', async () => {
    const a = await join(await newAccount(PORT)), b = await join(await newAccount(PORT));
    b.ws._receiver.removeAllListeners('conclude'); // never answer the server's close frame
    await fetch(`http://127.0.0.1:${PORT}/api/admin/players/${b.id}/kick`, { method: 'POST', headers: { ...H, 'Content-Type': 'application/json' }, body: '{}' });
    await sleep(300);
    const frame = Buffer.from(encodeClient({ t: 'chat', text: 'still here after kick' }));
    b.ws._sender.send(frame, { fin: true, opcode: 2, mask: true, binary: true, compress: false, rsv1: false, readOnly: false });
    await sleep(600);
    expect(a.seen.some(m => m.text === 'still here after kick')).toBe(false);
    a.ws.close(); b.ws.terminate();
  });
  it('keeps the player name when the same account signs in again', async () => {
    await sleep(500); const token = await newAccount(PORT);
    const first = await join(token); const name = (await players()).find(p => p.id === first.id).name;
    const second = await join(token); const now = await players();
    expect(now.map(p => p.name)).toEqual([name]);
    second.ws.close(); first.ws.close();
  });
});
