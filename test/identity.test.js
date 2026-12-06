import { describe, it, expect } from 'vitest';
import crypto from 'node:crypto';
import { verifyJwt, nameFromClaims, createIdentity } from '../server/identity.js';

const b64u = b => Buffer.from(b).toString('base64url');
const sign = (payload, secret, alg = 'HS256') => { const h = b64u(JSON.stringify({ alg, typ: 'JWT' })), p = b64u(JSON.stringify(payload)); return `${h}.${p}.${b64u(crypto.createHmac('sha256', secret).update(h + '.' + p).digest())}`; };
const now = Math.floor(Date.now() / 1000), base = { sub: 'abc-123', exp: now + 600 };

describe('identity (JWT verification)', () => {
  it('accepts a valid HS256 token and checks signature, expiry, not-before, issuer and audience', () => {
    expect(verifyJwt(sign(base, 's3cret'), { secret: 's3cret' })?.sub).toBe('abc-123');
    expect(verifyJwt(sign(base, 'other'), { secret: 's3cret' })).toBeNull();
    expect(verifyJwt(sign({ ...base, exp: now - 3600 }, 's3cret'), { secret: 's3cret' })).toBeNull();
    expect(verifyJwt(sign({ ...base, nbf: now + 3600 }, 's3cret'), { secret: 's3cret' })).toBeNull();
    expect(verifyJwt(sign({ ...base, iss: 'a' }, 's3cret'), { secret: 's3cret', issuer: 'b' })).toBeNull();
    expect(verifyJwt(sign({ ...base, aud: ['x', 'y'] }, 's3cret'), { secret: 's3cret', audience: 'y' })).not.toBeNull();
    expect(verifyJwt(sign({ ...base, aud: 'x' }, 's3cret'), { secret: 's3cret', audience: 'y' })).toBeNull();
    expect(verifyJwt(sign({ exp: now + 600 }, 's3cret'), { secret: 's3cret' })).toBeNull(); // no subject
  });
  it('never accepts alg:none, unknown algorithms, or junk', () => {
    const none = `${b64u(JSON.stringify({ alg: 'none' }))}.${b64u(JSON.stringify(base))}.`;
    expect(verifyJwt(none, { secret: 's3cret' })).toBeNull(); expect(verifyJwt(none, {})).toBeNull();
    for (const j of ['', 'a.b', 'a.b.c', 'x'.repeat(50), null, undefined]) expect(verifyJwt(j, { secret: 's3cret' })).toBeNull();
  });
  it('verifies RS256 and ES256 tokens against a JWK (how Supabase and most providers sign)', () => {
    for (const [alg, gen, sigOpts] of [['RS256', () => crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }), {}], ['ES256', () => crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }), { dsaEncoding: 'ieee-p1363' }]]) {
      const { publicKey, privateKey } = gen(), jwk = publicKey.export({ format: 'jwk' }), h = b64u(JSON.stringify({ alg })), p = b64u(JSON.stringify(base));
      const sig = b64u(crypto.sign(alg === 'RS256' ? 'RSA-SHA256' : 'sha256', Buffer.from(h + '.' + p), alg === 'RS256' ? privateKey : { key: privateKey, ...sigOpts }));
      expect(verifyJwt(`${h}.${p}.${sig}`, { jwk })?.sub, alg).toBe('abc-123');
      expect(verifyJwt(`${h}.${p}.${sig.slice(0, -4)}AAAA`, { jwk }), alg + ' tampered').toBeNull();
      expect(verifyJwt(`${h}.${p}.${sig}`, { secret: 'x' }), alg + ' without a key').toBeNull(); // an RS/ES token can never be checked as HS256 (no algorithm confusion)
    }
  });
  it('derives a safe display name from provider claims', () => {
    expect(nameFromClaims({ sub: '1', user_metadata: { username: 'Sky Walker!' } })).toBe('Sky_Walker');
    expect(nameFromClaims({ sub: '1', preferred_username: 'bob99' })).toBe('bob99');
    expect(nameFromClaims({ sub: '1', email: 'jane.doe@example.com' })).toBe('janedoe');
    expect(nameFromClaims({ sub: '1', email: 'a@b.c' })).toMatch(/^Player[0-9a-f]{5}$/);
  });
  it('a configured Supabase project verifies tokens and yields a stable uid; unconfigured it accepts nothing', async () => {
    const id = createIdentity({ SUPABASE_URL: 'https://p.supabase.co', SUPABASE_JWT_SECRET: 's3cret', SUPABASE_ANON_KEY: 'pub' });
    const tok = sign({ ...base, iss: 'https://p.supabase.co/auth/v1', aud: 'authenticated', user_metadata: { username: 'Mia' } }, 's3cret');
    expect(await id.verify(tok)).toEqual({ uid: 'sb-abc-123', name: 'Mia', provider: 'sb' }); expect(id.publicInfo()).toEqual({ provider: 'supabase', url: 'https://p.supabase.co', anonKey: 'pub' });
    expect(await createIdentity({}).verify(tok)).toBeNull(); expect(createIdentity({}).publicInfo()).toBeNull();
  });
});
