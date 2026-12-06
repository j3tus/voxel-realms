// Bot protection for the game socket.
//   1. Handshake: every new connection gets a random proof-of-work challenge and must answer it in its hello (shared/pow.js does it in
//      ~0.1 s in a browser). Scripted clients that do not implement it are refused, and mass-joining gets expensive.
//   2. Behaviour: after joining, a few cheap signals catch automation that did pass the handshake (spamming chat, hundreds of moves with
//      the camera never turning, absurd message rates). Strikes kick; a single signal never does, except chat spam.
//   3. Developer bypass: a client that proves knowledge of the server's PRIVATE bypass secret (HMAC of the challenge nonce, so the secret
//      never crosses the wire and a captured hello cannot be replayed) skips both. The secret is random per server, stored only in
//      the server's config.json (mode 600) or the VR_BOT_BYPASS_SECRET variable, and is NOT in the source code, so it is not
//      guessable from the public repository. Rotate it from the admin API if it leaks.
// Modes: 'off' (no checks), 'log' (checks run, failures are only logged), 'enforce' (failures are refused/kicked).
import crypto from 'node:crypto';
import { sha256, leadingZeroBits } from '../shared/pow.js';

const enc = new TextEncoder();
export const MODES = ['off', 'log', 'enforce'];

export function createBotGuard(getCfg) {
  const stats = { challenged: 0, passed: 0, bypassed: 0, failed: 0, flagged: 0, kicked: 0 };
  const cfg = () => { const c = getCfg(); return { mode: MODES.includes(c.mode) ? c.mode : 'enforce', bits: Math.max(8, Math.min(22, c.bits | 0 || 16)), secret: String(c.secret || '') }; };
  const hmac = (secret, nonce) => crypto.createHmac('sha256', secret).update('vr-bypass:' + nonce).digest('hex');
  const eq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

  return {
    stats, cfg,
    /** the challenge to send when a socket opens (null when protection is off) */
    challenge() { const c = cfg(); if (c.mode === 'off') return null; stats.challenged++; return { t: 'challenge', nonce: crypto.randomBytes(12).toString('hex'), bits: c.bits }; },
    /** verify a hello against the challenge issued to this socket -> { ok, bypass, why } */
    verify(ch, h) {
      const c = cfg(); if (c.mode === 'off' || !ch) return { ok: true, bypass: false };
      if (h.bypass) { if (c.secret && eq(h.bypass, hmac(c.secret, ch.nonce))) { stats.bypassed++; return { ok: true, bypass: true }; } stats.failed++; return { ok: false, bypass: false, why: 'bad bypass' }; }
      const proof = typeof h.pow === 'string' ? h.pow : ''; if (!proof || proof.length > 20 || !/^\d+$/.test(proof)) { stats.failed++; return { ok: false, bypass: false, why: 'no proof of work' }; }
      if (leadingZeroBits(sha256(enc.encode(ch.nonce + ':' + proof))) >= ch.bits) { stats.passed++; return { ok: true, bypass: false }; }
      stats.failed++; return { ok: false, bypass: false, why: 'bad proof of work' };
    },
    /** helper for developer tools: the bypass value to put in a hello */
    bypassFor: (secret, nonce) => hmac(secret, nonce),
    /** per-player behaviour tracker; call .msg(m) for every game message. Returns { flag, kick } or null. */
    tracker() {
      let n = 0, dist = 0, lx = null, lz = null, yawMin = 9, yawMax = -9, pitMin = 9, pitMax = -9, strikes = 0, chats = [], rate = [];
      return {
        msg(m, now = Date.now()) {
          rate.push(now); while (rate.length && now - rate[0] > 1000) rate.shift();
          if (rate.length > 100) return { flag: 'message flood', kick: false };
          if (m.t === 'chat') {
            const txt = String(m.text || '').trim().toLowerCase(); chats.push([now, txt]); while (chats.length && now - chats[0][0] > 30000) chats.shift();
            if (txt && chats.filter(x => x[1] === txt).length >= 5) return { flag: 'chat spam', kick: true };
          } else if (m.t === 'pos') {
            n++; if (lx !== null) dist += Math.hypot(m.x - lx, m.z - lz); lx = m.x; lz = m.z;
            const yaw = +m.yaw || 0, pit = +m.pitch || 0; yawMin = Math.min(yawMin, yaw); yawMax = Math.max(yawMax, yaw); pitMin = Math.min(pitMin, pit); pitMax = Math.max(pitMax, pit);
            if (n >= 450) { // ~30 s of movement
              const robotic = dist >= 60 && yawMax - yawMin < .002 && pitMax - pitMin < .002;
              n = 0; dist = 0; yawMin = pitMin = 9; yawMax = pitMax = -9;
              if (robotic && ++strikes >= 3) return { flag: 'moved 3 times for 30 s without ever turning the camera', kick: true };
              if (robotic) return { flag: 'moved 30 s without turning the camera', kick: false };
            }
          }
          return null;
        },
      };
    },
  };
}
