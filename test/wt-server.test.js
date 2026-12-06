// End-to-end WebTransport (HTTP/3): a real server process with the optional listener enabled, and a real WebTransport client.
// Skipped automatically where the optional native packages or the openssl command are unavailable.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { encodeClient, decodeServer, F_STATE } from '../shared/binproto.js';
import { solvePow } from '../shared/pow.js';
import { newAccount } from './helpers.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..'), PORT = 8145, WT = 4745, sleep = ms => new Promise(r => setTimeout(r, ms));
let WebTransport = null, haveOpenssl = true, proc, data, info;
try { ({ WebTransport } = await import('@fails-components/webtransport')); } catch { /* optional package missing */ }
try { execFileSync('openssl', ['version'], { stdio: 'ignore' }); } catch { haveOpenssl = false; }
const run = WebTransport && haveOpenssl ? describe : describe.skip;

run('WebTransport transport', () => {
  beforeAll(async () => {
    data = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-wt-'));
    execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-keyout', path.join(data, 'wt-key.pem'), '-out', path.join(data, 'wt-cert.pem'), '-days', '10', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1'], { stdio: 'ignore' });
    proc = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), DATA_DIR: data, ADMIN_PASSWORD: 'test-admin-password-123', LOG_LEVEL: 'error', MAX_PER_IP: '100', WS_RATE: '1000', VR_BOT_PROTECTION: 'enforce', VR_WT_PORT: String(WT), VR_WT_HOST: '127.0.0.1' }, stdio: 'ignore' });
    for (let i = 0; i < 80; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/api/health`)).ok) break; } catch { /* starting */ } await sleep(150); }
    await sleep(800); info = await (await fetch(`http://127.0.0.1:${PORT}/api/info`)).json();
  }, 30000);
  afterAll(async () => { if (proc) await new Promise(r => { proc.once('exit', r); proc.kill(); setTimeout(r, 12000); }); fs.rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); });

  it('is advertised in /api/info with a pinnable certificate hash', () => { expect(info.wt.port).toBe(WT); expect(info.wt.hash).toMatch(/^[0-9a-f]{64}$/); });

  it('runs a full game session: hello on the reliable stream, state frames, position datagrams, ping and chat', async () => {
    const hash = Uint8Array.from(info.wt.hash.match(/../g).map(h => parseInt(h, 16)));
    const wt = new WebTransport(`https://127.0.0.1:${WT}/wt`, { serverCertificateHashes: [{ algorithm: 'sha-256', value: hash }] }); await wt.ready;
    const stream = await wt.createBidirectionalStream(), w = stream.writable.getWriter(), got = [], dgrams = []; let states = 0;
    const sendFrame = o => { const b = encodeClient(o), f = new Uint8Array(4 + b.length); new DataView(f.buffer).setUint32(0, b.length, true); f.set(b, 4); return w.write(f); };
    const onFrame = u => { if (u[0] === F_STATE) { states++; return; } const m = decodeServer(u); if (m) got.push(m); };
    (async () => { const rd = stream.readable.getReader(); let buf = new Uint8Array(0); for (;;) { const { done, value } = await rd.read(); if (done) break; const nb = new Uint8Array(buf.length + value.length); nb.set(buf); nb.set(value, buf.length); buf = nb; while (buf.length >= 4) { const n = new DataView(buf.buffer, buf.byteOffset, 4).getUint32(0, true); if (buf.length < 4 + n) break; onFrame(buf.slice(4, 4 + n)); buf = buf.subarray(4 + n); } } })().catch(() => {});
    (async () => { const dr = wt.datagrams.readable.getReader(); for (;;) { const { done, value } = await dr.read(); if (done) break; dgrams.push(value.length); onFrame(value); } })().catch(() => {});
    await w.write(new Uint8Array(4)); // announce the stream (empty frame), exactly like the browser client
    for (let i = 0; i < 60 && !got.some(m => m.t === 'challenge'); i++) await sleep(50);
    const ch = got.find(m => m.t === 'challenge'); expect(ch).toBeTruthy(); // the server speaks first: bot-protection challenge
    await sendFrame({ t: 'hello', world: 'main', name: 'WtPlayer', uid: 'wt1', pow: solvePow(ch.nonce, ch.bits), token: await newAccount(PORT) });
    for (let i = 0; i < 100 && !got.some(m => m.t === 'init'); i++) await sleep(50);
    expect(got.some(m => m.t === 'init')).toBe(true);
    const dw = (wt.datagrams.createWritable ? wt.datagrams.createWritable() : wt.datagrams.writable).getWriter();
    for (let i = 0; i < 40; i++) { await dw.write(encodeClient({ t: 'pos', x: 10 + i * .1, y: 28, z: 5, yaw: 1, pitch: 0, st: 0 })); await sleep(20); } // position updates as datagrams
    await sendFrame({ t: 'ping', ts: 4242 }); await sendFrame({ t: 'chat', text: 'hello over HTTP/3' });
    for (let i = 0; i < 60 && !(got.some(m => m.t === 'pong') && got.some(m => m.t === 'chat' && m.text === 'hello over HTTP/3')); i++) await sleep(50);
    expect(got.find(m => m.t === 'pong')?.ts).toBe(4242); expect(got.some(m => m.t === 'chat' && m.text === 'hello over HTTP/3')).toBe(true);
    await sleep(500); expect(states).toBeGreaterThan(0); // entity-state frames keep arriving (datagrams when they fit)
    wt.close();
  }, 30000);

  it('rejects a bad world and bad hello cleanly', async () => {
    const hash = Uint8Array.from(info.wt.hash.match(/../g).map(h => parseInt(h, 16)));
    const wt = new WebTransport(`https://127.0.0.1:${WT}/wt`, { serverCertificateHashes: [{ algorithm: 'sha-256', value: hash }] }); await wt.ready;
    const stream = await wt.createBidirectionalStream(), w = stream.writable.getWriter(); await w.write(new Uint8Array(4)); await sleep(300); const b = encodeClient({ t: 'hello', world: 'no-such-world', name: 'X' }), f = new Uint8Array(4 + b.length); new DataView(f.buffer).setUint32(0, b.length, true); f.set(b, 4); await w.write(f);
    const info2 = await Promise.race([wt.closed.then(c => ({ closed: true, c }), () => ({ closed: true })), sleep(5000).then(() => ({ closed: false }))]); expect(info2.closed).toBe(true);
  }, 20000);
});
