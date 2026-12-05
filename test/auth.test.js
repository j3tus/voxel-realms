import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAuth } from '../server/auth.js';

let dir, auth;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-auth-')); auth = createAuth(dir); });

describe('accounts', () => {
  it('registers, logs in, and resolves a session token to a stable uid + name', async () => {
    const r = await auth.register('Alice_1', 'correct horse', '1.1.1.1'); expect(r.token.length).toBeGreaterThan(30);
    const who = auth.verify(r.token); expect(who.name).toBe('Alice_1'); expect(who.uid).toMatch(/^acct-/);
    const l = await auth.login('alice_1', 'correct horse', '1.1.1.1'); expect(auth.verify(l.token).uid).toBe(who.uid);
  });
  it('rejects bad names, short passwords, duplicates (case-insensitive) and wrong passwords', async () => {
    await expect(auth.register('a b', 'longenough1', 'x')).rejects.toThrow(/Username/);
    await expect(auth.register('Bobby', 'short', 'x')).rejects.toThrow(/Password/);
    await auth.register('Bobby', 'longenough1', 'x'); await expect(auth.register('bobby', 'longenough1', 'x')).rejects.toThrow(/taken/);
    await expect(auth.login('Bobby', 'nope-nope-nope', 'x')).rejects.toThrow(/Wrong/);
    await expect(auth.login('ghost', 'whatever123', 'x')).rejects.toThrow(/Wrong/); // same message for unknown users
  });
  it('throttles repeated failures, and reserves registered names', async () => {
    await auth.register('Carol', 'longenough1', 'x'); expect(auth.reserved('carol')).toBe(true); expect(auth.reserved('nobody')).toBe(false);
    for (let i = 0; i < 5; i++) await expect(auth.login('Carol', 'bad-password-' + i, '9.9.9.9')).rejects.toThrow();
    await expect(auth.login('Carol', 'longenough1', '9.9.9.9')).rejects.toThrow(/Too many/); // even the right password is locked out now
  });
  it('logout, password reset and removal revoke sessions; data persists across restarts and stores no plaintext', async () => {
    const r = await auth.register('Dave', 'longenough1', 'x'); auth.logout(r.token); expect(auth.verify(r.token)).toBeNull();
    const l = await auth.login('Dave', 'longenough1', 'x'); await auth.setPassword('Dave', 'brand-new-pass'); expect(auth.verify(l.token)).toBeNull();
    await expect(auth.login('Dave', 'longenough1', 'x')).rejects.toThrow(); const l2 = await auth.login('Dave', 'brand-new-pass', 'x'); auth.flush();
    const again = createAuth(dir); expect(again.verify(l2.token).name).toBe('Dave');
    const raw = fs.readFileSync(path.join(dir, 'accounts.json'), 'utf8'); expect(raw).not.toContain('brand-new-pass'); expect(raw).not.toContain(l2.token);
    expect(again.remove('Dave')).toBe(true); expect(again.verify(l2.token)).toBeNull();
  });
});
