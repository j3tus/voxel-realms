// Optional WebTransport (HTTP/3 over QUIC) transport for the game socket. Browsers use it instead of WebSocket when the server enables it and
// they support it; everything else keeps using WebSocket, and the game logic cannot tell the difference: a session is wrapped in an object
// that behaves like a `ws` socket (send / close / on('message'|'close'|'pong') ...).
//
//   reliable messages   one bidirectional stream opened by the client, binary frames each prefixed with a u32 little-endian length
//   lossy messages      QUIC datagrams: the client's position updates, and entity-state frames (0x03) that fit in one datagram.
//                       A lost datagram is simply superseded by the next one, so nothing ever stalls behind a retransmit
//                       (the head-of-line blocking a TCP/WebSocket connection suffers on a lossy network).
//
// Needs the optional native packages (npm i @fails-components/webtransport @fails-components/webtransport-transport-http3-quiche), UDP reachable on
// VR_WT_PORT, and a TLS certificate: a real one (Let's Encrypt) for a public server, or a short-lived ECDSA one from `npm run wt:cert` for LAN/dev,
// in which case the certificate hash is advertised and the browser pins it (serverCertificateHashes).
import fs from 'node:fs';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';

const MAX_FRAME = 1 << 20;
const concat = (a, b) => { if (!a.length) return b; const o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };

export class WtSocket extends EventEmitter {
  constructor(session) { super(); this.session = session; this.readyState = 0; this.bufferedAmount = 0; this.isAlive = true; this.writer = null; this.dgw = null; this.maxDg = 1000; this.isWt = true; }
  async init() {
    const s = this.session; this.maxDg = Math.max(200, (s.datagrams?.maxDatagramSize || 1200) - 16);
    let timer; const ctl = (await Promise.race([s.incomingBidirectionalStreams.getReader().read(), new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('no control stream in time')), 10000); })]).finally(() => clearTimeout(timer))).value; if (!ctl) throw new Error('no control stream'); // the client opens it first
    this.writer = ctl.writable.getWriter(); try { this.dgw = (s.datagrams.createWritable ? s.datagrams.createWritable() : s.datagrams.writable).getWriter(); } catch { /* no datagrams */ }
    this.readyState = 1;
    (async () => { const rd = ctl.readable.getReader(); let buf = new Uint8Array(0);
      try { for (;;) { const { done, value } = await rd.read(); if (done) break; buf = concat(buf, value);
        while (buf.length >= 4) { const n = new DataView(buf.buffer, buf.byteOffset, 4).getUint32(0, true); if (n > MAX_FRAME) { this.close(4002, 'frame too big'); return; } if (buf.length < 4 + n) break; if (n === 0) { buf = buf.subarray(4); continue; } /* empty frame = the client announcing its stream */ this.emit('message', Buffer.from(buf.subarray(4, 4 + n)), true); buf = buf.subarray(4 + n); } } } catch { /* closed */ }
      this.#closed(); })();
    (async () => { try { const dr = s.datagrams.readable.getReader(); for (;;) { const { done, value } = await dr.read(); if (done) break; this.emit('message', Buffer.from(value), true); } } catch { /* closed */ } })();
    s.closed.then(() => this.#closed(), () => this.#closed());
  }
  #closed() { if (this.readyState === 3) return; this.readyState = 3; this.emit('close'); }
  send(data) {
    if (this.readyState !== 1) return; const u = data instanceof Uint8Array ? data : new Uint8Array(data);
    if (u[0] === 3 && u.length <= this.maxDg && this.dgw) { this.dgw.write(u).catch(() => {}); return; } // entity state: unreliable datagram when it fits
    const f = new Uint8Array(4 + u.length); new DataView(f.buffer).setUint32(0, u.length, true); f.set(u, 4); this.writer.write(f).catch(() => this.terminate());
  }
  close(code = 1000, reason = '') { if (this.readyState === 3) return; try { this.session.close({ closeCode: code, reason: String(reason).slice(0, 100) }); } catch { /* already closed */ } setTimeout(() => this.#closed(), 50); }
  terminate() { this.close(1011, 'terminated'); }
  ping() { this.isAlive = true; this.emit('pong', Buffer.alloc(0)); } // QUIC keeps the connection alive and times it out itself
}

/** Start the HTTP/3 server. Returns { port, hash } (hash = hex SHA-256 of the certificate when it qualifies for browser pinning) or null when unavailable. */
export async function startWebTransport({ port, host = '0.0.0.0', certFile, keyFile, onConnection, log }) {
  let mod; try { mod = await import('@fails-components/webtransport'); } catch (e) { log('warn', 'WebTransport disabled: the optional packages are not installed (' + e.code + ')'); return null; }
  let cert, key; try { cert = fs.readFileSync(certFile, 'utf8'); key = fs.readFileSync(keyFile, 'utf8'); } catch { log('warn', `WebTransport disabled: cannot read ${certFile} / ${keyFile} (run: npm run wt:cert, or set VR_WT_CERT and VR_WT_KEY)`); return null; }
  let hash = null; try { const x = new crypto.X509Certificate(cert); if (x.publicKey.asymmetricKeyType === 'ec' && (new Date(x.validTo) - new Date(x.validFrom)) <= 14 * 864e5) hash = x.fingerprint256.split(':').join('').toLowerCase(); } catch { /* not pinnable */ }
  const server = new mod.Http3Server({ port, host, secret: crypto.randomBytes(16).toString('hex'), cert, privKey: key });
  server.startServer(); try { await server.ready; } catch (e) { log('warn', 'WebTransport failed to start: ' + e.message); return null; }
  (async () => { const reader = (await server.sessionStream('/wt')).getReader();
    for (;;) { const { done, value: session } = await reader.read(); if (done) break;
      (async () => { try { await session.ready; const sock = new WtSocket(session); await sock.init(); onConnection(sock, String(session.peerAddress || 'wt').replace(/^\[?([^\]]*)\]?:\d+$/, '$1')); } catch (e) { try { session.close(); } catch { /* gone */ } log('warn', 'WebTransport session failed: ' + e.message); } })(); } })().catch(e => log('error', 'WebTransport loop: ' + e.message));
  log('info', `WebTransport (HTTP/3) listening on udp/${port}${hash ? ', pinned certificate hash ' + hash.slice(0, 16) + '...' : ' with a CA certificate'}`);
  return { port, hash, stop: () => { try { server.stopServer(); } catch { /* ignore */ } } };
}
