// External identity providers. Every player signs in; a server can accept
//   * its own built-in accounts (server/auth.js, always available),
//   * Voxel Realms hosted accounts / any Supabase project (free tier works): set SUPABASE_URL (+ SUPABASE_ANON_KEY for clients, + SUPABASE_JWT_SECRET
//     for projects that still sign with a shared secret; newer projects publish a JWKS and need nothing else),
//   * any standards-compliant identity provider (Auth0, Keycloak, Clerk, Firebase, Google ...): AUTH_JWKS_URL (or AUTH_JWT_SECRET for HS256),
//     AUTH_ISSUER and AUTH_AUDIENCE.
// The client signs in with the provider, then sends the provider's access token (a JWT) in its hello; this module verifies the signature, expiry, issuer
// and audience with node:crypto only (HS256, RS256 and ES256), and turns the claims into a stable uid and a display name.
import crypto from 'node:crypto';

const b64u = s => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
const json = s => { try { return JSON.parse(b64u(s).toString('utf8')); } catch { return null; } };

/** Verify a compact JWT. `keyFor(header)` returns a crypto key / secret / JWK. Returns the payload or null. */
export function verifyJwt(token, { secret, jwk, issuer, audience, now = Math.floor(Date.now() / 1000), leeway = 30 } = {}) {
  const parts = String(token || '').split('.'); if (parts.length !== 3) return null;
  const header = json(parts[0]), payload = json(parts[1]); if (!header || !payload || typeof payload !== 'object') return null;
  const data = Buffer.from(parts[0] + '.' + parts[1]), sig = b64u(parts[2]);
  try {
    if (header.alg === 'HS256') { if (!secret) return null; const mac = crypto.createHmac('sha256', secret).update(data).digest(); if (mac.length !== sig.length || !crypto.timingSafeEqual(mac, sig)) return null; }
    else if (header.alg === 'RS256') { if (!jwk || jwk.kty !== 'RSA') return null; if (!crypto.verify('RSA-SHA256', data, crypto.createPublicKey({ key: jwk, format: 'jwk' }), sig)) return null; }
    else if (header.alg === 'ES256') { if (!jwk || jwk.kty !== 'EC') return null; if (!crypto.verify('sha256', data, { key: crypto.createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, sig)) return null; }
    else return null; // 'none' and anything else is refused
  } catch { return null; }
  if (typeof payload.exp !== 'number' || payload.exp + leeway < now) return null;
  if (typeof payload.nbf === 'number' && payload.nbf - leeway > now) return null;
  if (issuer && payload.iss !== issuer) return null;
  if (audience) { const a = Array.isArray(payload.aud) ? payload.aud : [payload.aud]; if (!a.includes(audience)) return null; }
  if (!payload.sub) return null;
  return payload;
}

const clean = s => String(s || '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 16);
/** a display name from provider claims (Supabase: user_metadata.username; OIDC: preferred_username / name / email) */
export function nameFromClaims(c) {
  const cands = [c.user_metadata?.username, c.user_metadata?.user_name, c.preferred_username, c.nickname, c.name, String(c.email || '').split('@')[0]];
  for (const x of cands) { const n = clean(String(x || '').replace(/\s+/g, '_')); if (n.length >= 3) return n; }
  return 'Player' + crypto.createHash('sha256').update(String(c.sub)).digest('hex').slice(0, 5);
}

/** 40 characters at most. A subject that does not fit, or loses characters, is hashed: cutting it short would give different people the same uid. */
function uidFor(prefix, sub) {
  const full = prefix + '-' + String(sub);
  return /^[\w-]{1,40}$/.test(full) ? full : prefix + '-' + crypto.createHash('sha256').update(String(sub)).digest('hex').slice(0, 32);
}

export function createIdentity(env = process.env, fetchImpl = globalThis.fetch) {
  const sbUrl = (env.SUPABASE_URL || '').replace(/\/+$/, '');
  const secret = env.AUTH_JWT_SECRET || env.SUPABASE_JWT_SECRET || '';
  const jwksUrl = env.AUTH_JWKS_URL || (sbUrl ? sbUrl + '/auth/v1/.well-known/jwks.json' : '');
  const issuer = env.AUTH_ISSUER || (sbUrl ? sbUrl + '/auth/v1' : '');
  const audience = env.AUTH_AUDIENCE || (sbUrl ? 'authenticated' : '');
  const prefix = sbUrl ? 'sb' : 'idp';
  // a key set alone accepts any token it ever signed, including ones meant for another app: require an issuer or an audience as well
  const open = !!jwksUrl && !secret && !issuer && !audience;
  if (open) console.warn('  !!! Hosted sign-in is OFF: set AUTH_ISSUER or AUTH_AUDIENCE together with AUTH_JWKS_URL.');
  const enabled = !!(secret || (jwksUrl && !open));
  let jwks = { at: 0, keys: [] }, triedAt = 0;
  async function keyFor(kid) {
    if (!jwksUrl) return null;
    if (Date.now() - jwks.at > 600000 || (kid && !jwks.keys.some(k => k.kid === kid) && Date.now() - triedAt > 30000)) { // refresh every 10 minutes, or when an unknown key id shows up (key rotation)
      triedAt = Date.now();
      try { const r = await fetchImpl(jwksUrl, { headers: { accept: 'application/json' } }); if (r.ok) jwks = { at: Date.now(), keys: (await r.json()).keys || [] }; } catch { /* keep the old keys */ }
    }
    return jwks.keys.find(k => !kid || k.kid === kid) || jwks.keys[0] || null;
  }
  return {
    enabled, provider: sbUrl ? 'supabase' : enabled ? 'oidc' : null,
    /** what clients need to sign in with the hosted provider (the anon key is public by design) */
    publicInfo: () => (!enabled ? null : sbUrl ? { provider: 'supabase', url: sbUrl, anonKey: env.SUPABASE_ANON_KEY || undefined } : { provider: 'oidc', issuer: issuer || undefined }),
    /** token -> { uid, name } | null */
    async verify(token) {
      if (!enabled || !token) return null;
      const header = json(String(token).split('.')[0] || ''); if (!header) return null;
      const claims = verifyJwt(token, { secret: header.alg === 'HS256' ? secret : '', jwk: header.alg === 'HS256' ? null : await keyFor(header.kid), issuer, audience });
      if (!claims) return null;
      return { uid: uidFor(prefix, claims.sub), name: nameFromClaims(claims), provider: prefix };
    },
  };
}
