// Optional player accounts. A server picks its own mode:
//   open      anyone can join with any name (public servers). Logging in is still possible, and registered names are reserved
//             so nobody can impersonate a registered player.
//   accounts  players must register / log in; their identity (uid, wallet, ops, bans) is bound to the account, not to a
//             client-supplied id that anyone could copy.
// The optional join password (config.password) is a separate layer and still works in either mode.
// Passwords are scrypt-hashed (async, never blocks the game loop); session tokens are random, stored only as SHA-256 hashes.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
const SESSION_MS = 30 * 24 * 3600 * 1000, MAX_ACCOUNTS = 20000;
export const NAME_RE = /^[A-Za-z0-9_]{3,16}$/;
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const DUMMY_SALT = crypto.randomBytes(16).toString('hex');

export function createAuth(dataDir) {
  const file = path.join(dataDir, 'accounts.json');
  let db = { users: {}, sessions: {} }, saveT = null;
  try { const j = JSON.parse(fs.readFileSync(file, 'utf8')); if (j && j.users) db = { users: j.users, sessions: j.sessions || {} }; } catch { /* first run */ }
  const flush = () => { saveT = null; try { const tmp = file + '.' + process.pid + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(db)); fs.renameSync(tmp, file); try { fs.chmodSync(file, 0o600); } catch { /* windows */ } } catch { /* disk full: keep running */ } };
  const save = () => { if (!saveT) { saveT = setTimeout(flush, 400); saveT.unref?.(); } };
  const prune = () => { const now = Date.now(); for (const [h, s] of Object.entries(db.sessions)) if (s.exp < now) delete db.sessions[h]; };
  const fails = new Map(), regs = new Map(); // throttling, in memory

  db.users = Object.assign(Object.create(null), db.users); // no inherited entries: 'constructor' is a legal username, not a built-in

  const throttled = key => { const f = fails.get(key); return !!f && Date.now() < f.until; };
  const failed = key => { const f = fails.get(key) || { n: 0, until: 0, strikes: 0 }; if (++f.n >= 5) { f.strikes++; f.until = Date.now() + Math.min(900000, 30000 * 2 ** (f.strikes - 1)); f.n = 0; } fails.set(key, f); if (fails.size > 5000) fails.clear(); };
  const hashPw = async (pw, salt) => (await scrypt(String(pw), salt, 32)).toString('hex');
  const issue = u => { prune(); const token = crypto.randomBytes(32).toString('base64url'); db.sessions[sha(token)] = { u, exp: Date.now() + SESSION_MS }; save(); return token; };
  const view = u => ({ uid: 'acct-' + u.id, name: u.name });
  const err = (m, code = 400) => Object.assign(new Error(m), { code });

  return {
    count: () => Object.keys(db.users).length,
    /** is this display name owned by a registered account? */
    reserved: name => !!db.users[String(name || '').toLowerCase()],
    async register(name, password, ip) {
      name = String(name || '').trim(); password = String(password || '');
      if (!NAME_RE.test(name)) throw err('Username must be 3-16 letters, numbers or underscores');
      if (password.length < 8 || password.length > 128) throw err('Password must be 8-128 characters');
      if (password.toLowerCase() === name.toLowerCase()) throw err('Password cannot be your username');
      const r = regs.get(ip) || { n: 0, t: Date.now() }; if (Date.now() - r.t > 3600000) { r.n = 0; r.t = Date.now(); } if (r.n >= 5) throw err('Too many accounts created from this address; try later', 429);
      if (db.users[name.toLowerCase()]) throw err('That username is taken', 409);
      if (Object.keys(db.users).length >= MAX_ACCOUNTS) throw err('This server cannot take more accounts', 503);
      const salt = crypto.randomBytes(16).toString('hex'), hash = await hashPw(password, salt);
      if (db.users[name.toLowerCase()]) throw err('That username is taken', 409); // re-check after the async gap
      r.n++; regs.set(ip, r); if (regs.size > 5000) regs.clear();
      const u = db.users[name.toLowerCase()] = { id: crypto.randomBytes(8).toString('hex'), name, salt, hash, created: Date.now(), last: Date.now() };
      return { token: issue(name.toLowerCase()), name: u.name };
    },
    async login(name, password, ip) {
      const key = ip + '|' + String(name || '').toLowerCase(), ipKey = 'ip|' + ip;
      if (throttled(key) || throttled(ipKey)) throw err('Too many failed attempts; wait a bit', 429);
      const u = db.users[String(name || '').toLowerCase()], h = await hashPw(password, u ? u.salt : DUMMY_SALT); // same work whether or not the user exists
      const ok = !!u && crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(u.hash, 'hex'));
      if (!ok) { failed(key); failed(ipKey); throw err('Wrong username or password', 401); }
      fails.delete(key); u.last = Date.now(); return { token: issue(String(name).toLowerCase()), name: u.name };
    },
    /** session token -> { uid, name } | null */
    verify(token) {
      if (!token || typeof token !== 'string' || token.length > 100) return null;
      const s = db.sessions[sha(token)]; if (!s || s.exp < Date.now()) return null;
      const u = db.users[s.u]; return u ? view(u) : null;
    },
    logout(token) { if (token && db.sessions[sha(token)]) { delete db.sessions[sha(token)]; save(); } },
    list: () => Object.values(db.users).map(u => ({ name: u.name, uid: 'acct-' + u.id, created: u.created, last: u.last })),
    remove(name) { const k = String(name || '').toLowerCase(); if (!db.users[k]) return false; delete db.users[k]; for (const [h, s] of Object.entries(db.sessions)) if (s.u === k) delete db.sessions[h]; save(); return true; },
    async setPassword(name, password) {
      const k = String(name || '').toLowerCase(), u = db.users[k]; if (!u) return false; if (String(password).length < 8 || String(password).length > 128) throw err('Password must be 8-128 characters');
      u.salt = crypto.randomBytes(16).toString('hex'); u.hash = await hashPw(password, u.salt); for (const [h, s] of Object.entries(db.sessions)) if (s.u === k) delete db.sessions[h]; save(); return true;
    },
    flush,
  };
}
