// The game socket's wire format, shared by the browser client and the server. It is binary only: there is no JSON on /ws/:world.
//
//   frame byte 0   meaning
//   0x03           (server -> client) interest-managed entity state, defined in server/world.js
//   0x4D 'M'       a MessagePack-encoded message object (everything that has no dedicated frame)
//   0x50 'P'       (client -> server) position:  f32 x, y, z, yaw, pitch + u8 state                 = 22 bytes  (JSON ~85)
//   0x49 'I'       (client -> server) ping:      f64 ts                                              =  9 bytes  (JSON ~30)
//   0x51 'Q'       (server -> client) pong:      f64 ts                                              =  9 bytes
//   0x42 'B'       (client -> server) block edit: i32 x, i16 y, i32 z, u8 id                         = 12 bytes  (JSON ~45)
//
// The MessagePack subset is implemented here (no dependency): nil, bool, ints, float32/float64, str, array, map with string keys.
// Non-integers are stored as float32 only when that loses less than 0.001, otherwise float64, so values never visibly change.

const enc = new TextEncoder(), dec = new TextDecoder();
export const F_STATE = 3, F_MSGPACK = 0x4d, F_POS = 0x50, F_PING = 0x49, F_PONG = 0x51, F_BLOCK = 0x42;

/* ---------- MessagePack subset ---------- */
class Writer {
  constructor() { this.b = new Uint8Array(256); this.v = new DataView(this.b.buffer); this.n = 0; }
  need(k) { if (this.n + k > this.b.length) { const nb = new Uint8Array(Math.max(this.b.length * 2, this.n + k)); nb.set(this.b); this.b = nb; this.v = new DataView(nb.buffer); } }
  u8(x) { this.need(1); this.b[this.n++] = x; }
  u16(x) { this.need(2); this.v.setUint16(this.n, x); this.n += 2; }
  u32(x) { this.need(4); this.v.setUint32(this.n, x); this.n += 4; }
  i8(x) { this.need(1); this.v.setInt8(this.n, x); this.n += 1; }
  i16(x) { this.need(2); this.v.setInt16(this.n, x); this.n += 2; }
  i32(x) { this.need(4); this.v.setInt32(this.n, x); this.n += 4; }
  f32(x) { this.need(4); this.v.setFloat32(this.n, x); this.n += 4; }
  f64(x) { this.need(8); this.v.setFloat64(this.n, x); this.n += 8; }
  bytes(a) { this.need(a.length); this.b.set(a, this.n); this.n += a.length; }
  out() { return this.b.slice(0, this.n); }
}
function put(w, x) {
  if (x === null || x === undefined) return w.u8(0xc0);
  switch (typeof x) {
    case 'boolean': return w.u8(x ? 0xc3 : 0xc2);
    case 'number': {
      if (Number.isInteger(x)) {
        if (x >= 0) { if (x < 128) return w.u8(x); if (x < 256) { w.u8(0xcc); return w.u8(x); } if (x < 65536) { w.u8(0xcd); return w.u16(x); } if (x < 4294967296) { w.u8(0xce); return w.u32(x); } }
        else { if (x >= -32) return w.u8(x & 0xff); if (x >= -128) { w.u8(0xd0); return w.i8(x); } if (x >= -32768) { w.u8(0xd1); return w.i16(x); } if (x >= -2147483648) { w.u8(0xd2); return w.i32(x); } }
        w.u8(0xcb); return w.f64(x); // beyond 32 bits: exact as a double up to 2^53
      }
      if (!Number.isFinite(x)) return w.u8(0xc0);
      if (Math.abs(x) < 1e5 && Math.round(Math.fround(x) * 1000) === Math.round(x * 1000)) { w.u8(0xca); return w.f32(x); }
      w.u8(0xcb); return w.f64(x);
    }
    case 'string': {
      const s = enc.encode(x), n = s.length;
      if (n < 32) w.u8(0xa0 | n); else if (n < 256) { w.u8(0xd9); w.u8(n); } else if (n < 65536) { w.u8(0xda); w.u16(n); } else { w.u8(0xdb); w.u32(n); }
      return w.bytes(s);
    }
    case 'object': {
      if (Array.isArray(x)) { const n = x.length; if (n < 16) w.u8(0x90 | n); else if (n < 65536) { w.u8(0xdc); w.u16(n); } else { w.u8(0xdd); w.u32(n); } for (let i = 0; i < n; i++) put(w, x[i]); return; }
      const keys = Object.keys(x).filter(k => x[k] !== undefined), n = keys.length;
      if (n < 16) w.u8(0x80 | n); else if (n < 65536) { w.u8(0xde); w.u16(n); } else { w.u8(0xdf); w.u32(n); }
      for (const k of keys) { put(w, k); put(w, x[k]); } return;
    }
    default: return w.u8(0xc0);
  }
}
export function msgpackEncode(obj) { const w = new Writer(); put(w, obj); return w.out(); }
const MAX_DEPTH = 32;
export function msgpackDecode(u8) {
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); let o = 0;
  const str = n => { const s = dec.decode(u8.subarray(o, o + n)); o += n; return s; };
  // decoded before anyone has authenticated, so a header must never make us allocate more than the frame can actually hold (every item is at least one byte), nor nest without end
  let depth = 0; const open = n => { if (n > u8.length - o || ++depth > MAX_DEPTH) throw new Error('bad msgpack container'); };
  const arr = n => { open(n); const a = new Array(n); for (let i = 0; i < n; i++) a[i] = get(); depth--; return a; };
  const map = n => { open(n * 2); const m = []; for (let i = 0; i < n; i++) { const k = get(); if (k === '__proto__') throw new Error('bad msgpack key'); m.push([k, get()]); } depth--; return Object.fromEntries(m); };
  function get() {
    const t = u8[o++];
    if (t < 0x80) return t; if (t >= 0xe0) return t - 256; if (t >= 0xa0 && t < 0xc0) return str(t & 31); if (t >= 0x90 && t < 0xa0) return arr(t & 15); if (t >= 0x80 && t < 0x90) return map(t & 15);
    switch (t) {
      case 0xc0: return null; case 0xc2: return false; case 0xc3: return true;
      case 0xcc: return u8[o++]; case 0xcd: { const x = v.getUint16(o); o += 2; return x; } case 0xce: { const x = v.getUint32(o); o += 4; return x; }
      case 0xd0: { const x = v.getInt8(o); o += 1; return x; } case 0xd1: { const x = v.getInt16(o); o += 2; return x; } case 0xd2: { const x = v.getInt32(o); o += 4; return x; }
      case 0xca: { const x = v.getFloat32(o); o += 4; return Math.round(x * 1000) / 1000; } case 0xcb: { const x = v.getFloat64(o); o += 8; return x; }
      case 0xd9: { const n = u8[o++]; return str(n); } case 0xda: { const n = v.getUint16(o); o += 2; return str(n); } case 0xdb: { const n = v.getUint32(o); o += 4; return str(n); }
      case 0xdc: { const n = v.getUint16(o); o += 2; return arr(n); } case 0xdd: { const n = v.getUint32(o); o += 4; return arr(n); }
      case 0xde: { const n = v.getUint16(o); o += 2; return map(n); } case 0xdf: { const n = v.getUint32(o); o += 4; return map(n); }
      default: throw new Error('bad msgpack tag ' + t);
    }
  }
  return get();
}

/* ---------- frames ---------- */
const withPrefix = (code, payload) => { const out = new Uint8Array(payload.length + 1); out[0] = code; out.set(payload, 1); return out; };

/** client -> server */
export function encodeClient(m) {
  if (m.t === 'pos' && Number.isFinite(m.x)) { const b = new Uint8Array(22), v = new DataView(b.buffer); b[0] = F_POS; v.setFloat32(1, m.x, true); v.setFloat32(5, m.y, true); v.setFloat32(9, m.z, true); v.setFloat32(13, +m.yaw || 0, true); v.setFloat32(17, +m.pitch || 0, true); b[21] = (m.st | 0) & 255; return b; }
  if (m.t === 'ping' && Number.isFinite(m.ts)) { const b = new Uint8Array(9), v = new DataView(b.buffer); b[0] = F_PING; v.setFloat64(1, m.ts, true); return b; }
  if (m.t === 'block' && Number.isInteger(m.x) && Number.isInteger(m.y) && Number.isInteger(m.z) && Number.isInteger(m.id) && m.x >= -2147483648 && m.x <= 2147483647 && m.z >= -2147483648 && m.z <= 2147483647 && m.y >= -32768 && m.y <= 32767 && m.id >= 0 && m.id < 256) {
    const b = new Uint8Array(12), v = new DataView(b.buffer); b[0] = F_BLOCK; v.setInt32(1, m.x, true); v.setInt16(5, m.y, true); v.setInt32(7, m.z, true); b[11] = m.id; return b;
  }
  return withPrefix(F_MSGPACK, msgpackEncode(m));
}
/** server side: bytes from a client -> message object (unvalidated; the caller validates generic messages) or null */
export function decodeClient(u8) {
  try {
    const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    switch (u8[0]) {
      case F_POS: if (u8.length !== 22) return null; return { t: 'pos', x: v.getFloat32(1, true), y: v.getFloat32(5, true), z: v.getFloat32(9, true), yaw: v.getFloat32(13, true), pitch: v.getFloat32(17, true), st: u8[21] };
      case F_PING: if (u8.length !== 9) return null; return { t: 'ping', ts: v.getFloat64(1, true) };
      case F_BLOCK: if (u8.length !== 12) return null; return { t: 'block', x: v.getInt32(1, true), y: v.getInt16(5, true), z: v.getInt32(7, true), id: u8[11] };
      case F_MSGPACK: return msgpackDecode(u8.subarray(1));
      default: return null;
    }
  } catch { return null; }
}
/** server -> client */
export function encodeServer(m) {
  if (m.t === 'pong' && Number.isFinite(m.ts)) { const b = new Uint8Array(9), v = new DataView(b.buffer); b[0] = F_PONG; v.setFloat64(1, m.ts, true); return b; }
  return withPrefix(F_MSGPACK, msgpackEncode(m));
}
/** client side: a non-state binary frame -> message object, or null when it is not a message frame */
export function decodeServer(u8) {
  try {
    if (u8[0] === F_PONG) return { t: 'pong', ts: new DataView(u8.buffer, u8.byteOffset, u8.byteLength).getFloat64(1, true) };
    if (u8[0] === F_MSGPACK) return msgpackDecode(u8.subarray(1));
  } catch { /* corrupt frame */ }
  return null;
}
