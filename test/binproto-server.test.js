// End-to-end: the game socket is binary-only. A real server, a real binary client, plus a check that plain JSON text frames are refused.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws'; // the raw library: no shim, so this test really speaks (or breaks) the wire format
import { encodeClient, decodeServer, F_STATE } from '../shared/binproto.js';
import { newAccount } from './helpers.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..'), PORT = 8144, sleep = ms => new Promise(r => setTimeout(r, ms));
let proc, data;
beforeAll(async () => {
  data = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-bin-')); proc = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), DATA_DIR: data, ADMIN_PASSWORD: 'test-admin-password-123', LOG_LEVEL: 'error', MAX_PER_IP: '100', WS_RATE: '1000', VR_BOT_PROTECTION: 'off' }, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/api/health`)).ok) break; } catch { /* starting */ } await sleep(150); }
}, 20000);
afterAll(async () => { await new Promise(r => { proc.once('exit', r); proc.kill(); setTimeout(r, 12000); }); fs.rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); });

describe('binary-only game socket', () => {
  it('speaks binary both ways, round-trips ping/chat, streams state, and is far smaller than the same traffic as JSON', async () => {
    const token = await newAccount(PORT);
    const r = await new Promise(res => {
      const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws/main`), out = { got: [], sent: [], inB: 0, outB: 0, state: 0, text: 0 };
      const send = o => { const b = encodeClient(o); out.sent.push(o); out.outB += b.length; ws.send(b); };
      ws.on('open', () => ws.send(encodeClient({ t: 'hello', name: 'Bin', uid: 'u1', token })));
      ws.on('message', (d, isBin) => { out.inB += d.length; if (!isBin) { out.text++; return; } if (d[0] === F_STATE) { out.state++; return; } const m = decodeServer(new Uint8Array(d)); if (!m) return; out.got.push(m);
        if (m.t === 'init') (async () => { for (let i = 0; i < 60; i++) { send({ t: 'pos', x: 10 + i * .1, y: 28, z: 5, yaw: 1 + i * .01, pitch: 0, st: 0 }); if (i % 20 === 0) send({ t: 'ping', ts: 1000 + i }); await sleep(20); } send({ t: 'chat', text: 'hello binary world' }); send({ t: 'block', x: 3, y: 30, z: 4, id: 1 }); await sleep(600); ws.close(); res(out); })(); });
      setTimeout(() => res(out), 8000);
    });
    expect(r.text).toBe(0); // the server never sends a text frame
    expect(r.got.some(m => m.t === 'init')).toBe(true); expect(r.got.filter(m => m.t === 'pong').length).toBe(3); expect(r.got.some(m => m.t === 'chat' && m.text === 'hello binary world')).toBe(true); expect(r.state).toBeGreaterThan(0);
    const jsonUp = r.sent.reduce((a, m) => a + JSON.stringify(m).length, 0), jsonDown = r.got.reduce((a, m) => a + JSON.stringify(m).length, 0);
    expect(r.outB).toBeLessThan(jsonUp * .4);
    console.log(`upstream ${r.outB} B binary vs ${jsonUp} B as JSON (${Math.round((1 - r.outB / jsonUp) * 100)}% less); message frames downstream ${r.got.length} msgs, ${jsonDown} B as JSON`);
  }, 20000);
  it('refuses JSON text frames outright, before and after joining', async () => {
    const code = await new Promise(res => { const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws/main`); ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', name: 'Old', uid: 'u2' }))); ws.on('close', c => res(c)); setTimeout(() => res(-1), 4000); });
    expect(code).toBe(4002);
    const tok2 = await newAccount(PORT);
    const afterJoin = await new Promise(res => { const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws/main`); let joined = false, sent = 0; ws.on('open', () => ws.send(encodeClient({ t: 'hello', name: 'Mix', uid: 'u3', token: tok2 }))); ws.on('message', (d, bin) => { if (bin && d[0] !== F_STATE && !joined) { const m = decodeServer(new Uint8Array(d)); if (m?.t === 'init') { joined = true; for (let i = 0; i < 25; i++) { ws.send(JSON.stringify({ t: 'pos', x: 1, y: 2, z: 3 })); sent++; } } } }); ws.on('close', c => res(c)); setTimeout(() => res(-1), 5000); });
    expect(afterJoin).toBe(4002); // protocol violations are cut off
  }, 20000);
});
