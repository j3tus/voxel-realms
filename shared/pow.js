// Tiny synchronous SHA-256 + proof-of-work solver, shared by the browser client and the server's tests. The server challenges every new
// connection (see server/botguard.js): the client must find a counter so that sha256(nonce + ':' + counter) starts with `bits` zero bits.
// That costs a real browser ~0.1 s once per join, but makes mass-joining with scripted clients expensive and forces them to implement
// the handshake. (Developers skip it with the server's private bypass secret; the secret is never in this repository.)

const P = []; for (let n = 2; P.length < 64; n++) if (P.every(p => n % p)) P.push(n);
const frac = x => x - Math.floor(x);
const K = Uint32Array.from(P, p => Math.floor(frac(Math.cbrt(p)) * 4294967296));
const H0 = Uint32Array.from(P.slice(0, 8), p => Math.floor(frac(Math.sqrt(p)) * 4294967296));
const rotr = (x, n) => (x >>> n) | (x << (32 - n));

/** SHA-256 of a Uint8Array -> Uint8Array(32) */
export function sha256(msg) {
  const len = msg.length, padded = new Uint8Array(((len + 9 + 63) >> 6) << 6); padded.set(msg); padded[len] = 0x80;
  const dv = new DataView(padded.buffer); dv.setUint32(padded.length - 4, (len * 8) >>> 0); dv.setUint32(padded.length - 8, Math.floor(len / 536870912));
  const h = H0.slice(), w = new Uint32Array(64);
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) { const a = w[i - 15], b = w[i - 2]; w[i] = (w[i - 16] + (rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3)) + w[i - 7] + (rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10))) >>> 0; }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0, t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  const out = new Uint8Array(32), o = new DataView(out.buffer); for (let i = 0; i < 8; i++) o.setUint32(i * 4, h[i] >>> 0); return out;
}

export function leadingZeroBits(buf) { let n = 0; for (const byte of buf) { if (byte === 0) { n += 8; continue; } n += Math.clz32(byte) - 24; break; } return n; }

/** find a counter (as a string) that satisfies the challenge */
export function solvePow(nonce, bits) {
  const enc = new TextEncoder(), prefix = nonce + ':';
  for (let i = 0; i < 1e8; i++) { const s = String(i); if (leadingZeroBits(sha256(enc.encode(prefix + s))) >= bits) return s; }
  return '';
}
