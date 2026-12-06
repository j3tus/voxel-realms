// WebTransport client transport (the server side is server/wt.js). It exposes the small part of the WebSocket API that main.js uses
// (send, close, readyState, onopen / onmessage / onclose / onerror), so the rest of the client is unchanged.
//   reliable messages  one bidirectional stream, each binary frame prefixed with a u32 little-endian length
//   lossy messages     QUIC datagrams: our position updates (frame 0x50) go upstream, entity-state frames (0x03) arrive downstream
// A lost datagram is just replaced by the next one, so a bad network cannot stall the game behind a retransmit (head-of-line blocking).
const concat = (a, b) => { if (!a.length) return b; const o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };

export class WtSock {
  static get supported() { return typeof WebTransport !== 'undefined'; }
  /** connect and open the control stream; rejects (so the caller can fall back to WebSocket) on any failure or timeout */
  static async open(url, hashHex, timeoutMs = 3500) {
    const opts = hashHex ? { serverCertificateHashes: [{ algorithm: 'sha-256', value: Uint8Array.from(hashHex.match(/../g).map(h => parseInt(h, 16))) }] } : {};
    const wt = new WebTransport(url, opts); let t;
    try { await Promise.race([wt.ready, new Promise((_, rej) => { t = setTimeout(() => rej(new Error('webtransport timeout')), timeoutMs); })]); } catch (e) { try { wt.close(); } catch { /* never opened */ } throw e; } finally { clearTimeout(t); }
    return new WtSock(wt, await wt.createBidirectionalStream());
  }
  constructor(wt, stream) {
    this.wt = wt; this.isWt = true; this.readyState = 1; this.binaryType = 'arraybuffer'; this.onopen = this.onmessage = this.onclose = this.onerror = null;
    this.writer = stream.writable.getWriter(); this.writer.write(new Uint8Array(4)).catch(() => {}); /* empty frame: a QUIC stream is only visible to the server once something is written, and the server speaks first (its bot-protection challenge) */ this.dgw = null; try { this.dgw = (wt.datagrams.createWritable ? wt.datagrams.createWritable() : wt.datagrams.writable).getWriter(); } catch { /* no datagrams: everything uses the stream */ }
    this.maxDg = Math.max(200, (wt.datagrams.maxDatagramSize || 1200) - 16);
    (async () => { const rd = stream.readable.getReader(); let buf = new Uint8Array(0);
      try { for (;;) { const { done, value } = await rd.read(); if (done) break; buf = concat(buf, value);
        while (buf.length >= 4) { const n = new DataView(buf.buffer, buf.byteOffset, 4).getUint32(0, true); if (buf.length < 4 + n) break; this.#deliver(buf.subarray(4, 4 + n)); buf = buf.subarray(4 + n); } } } catch { /* closed */ }
      this.#end(); })();
    (async () => { try { const dr = wt.datagrams.readable.getReader(); for (;;) { const { done, value } = await dr.read(); if (done) break; this.#deliver(value); } } catch { /* closed */ } })();
    wt.closed.then(() => this.#end(), () => this.#end());
  }
  #deliver(u8) { if (this.onmessage) this.onmessage({ data: u8.slice().buffer }); }
  #end() { if (this.readyState === 3) return; this.readyState = 3; if (this.onclose) this.onclose({}); }
  send(u8) {
    if (this.readyState !== 1) return;
    if (u8[0] === 0x50 && this.dgw && u8.length <= this.maxDg) { this.dgw.write(u8).catch(() => {}); return; } // position update: unreliable datagram
    const f = new Uint8Array(4 + u8.length); new DataView(f.buffer).setUint32(0, u8.length, true); f.set(u8, 4); this.writer.write(f).catch(() => this.#end());
  }
  close() { if (this.readyState === 3) return; try { this.wt.close(); } catch { /* already closed */ } this.#end(); }
}
