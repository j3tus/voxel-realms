import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { guardData } from '../server/dataguard.js';
import { DATA_FORMAT } from '../shared/version.js';

const mk = (withData = true) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-dg-')); if (withData) { fs.mkdirSync(path.join(d, 'worlds')); fs.writeFileSync(path.join(d, 'config.json'), '{"name":"x"}'); fs.writeFileSync(path.join(d, 'worlds', 'main.meta.json'), '{"w":1}'); fs.writeFileSync(path.join(d, 'accounts.json'), '{"users":{}}'); } return d; };
const backups = d => { try { return fs.readdirSync(path.join(d, 'backups', 'version-change')); } catch { return []; } };
const stamp = (d, o) => fs.writeFileSync(path.join(d, 'data-version.json'), JSON.stringify(o));

describe('data guard (progress safety across versions)', () => {
  it('a brand-new data folder just gets stamped, with no backup and no fuss (empty folders created at startup do not count as data)', () => {
    const d = mk(false); fs.mkdirSync(path.join(d, 'worlds')); fs.mkdirSync(path.join(d, 'backups'));
    expect(guardData(d, '1.2.0').action).toBe('fresh'); expect(backups(d)).toEqual([]); expect(JSON.parse(fs.readFileSync(path.join(d, 'data-version.json'), 'utf8')).version).toBe('1.2.0');
  });
  it('running the same version again does nothing', () => { const d = mk(); stamp(d, { format: DATA_FORMAT, version: '1.2.0' }); expect(guardData(d, '1.2.0').action).toBe('same'); expect(backups(d)).toEqual([]); });
  it('upgrading to a new release makes a full, restorable backup first, and the live data is untouched', () => {
    const d = mk(); stamp(d, { format: DATA_FORMAT, version: '1.1.1' }); const r = guardData(d, '1.2.0'); expect(r.action).toBe('changed'); expect(backups(d).length).toBe(1);
    for (const f of ['config.json', 'accounts.json', 'worlds/main.meta.json']) expect(fs.readFileSync(path.join(r.backup, f), 'utf8')).toBe(fs.readFileSync(path.join(d, f), 'utf8'));
    expect(fs.existsSync(path.join(r.backup, 'backups'))).toBe(false); // never recursive
  });
  it('moving between a pre-release and its release (or between betas) of the same release number does not copy anything: stable and beta share the same data', () => {
    const d = mk(); stamp(d, { format: DATA_FORMAT, version: '1.2.0-beta.1' }); expect(guardData(d, '1.2.0-beta.2').backup).toBeUndefined(); expect(guardData(d, '1.2.0').backup).toBeUndefined(); expect(backups(d)).toEqual([]);
    expect(guardData(d, '1.1.1').backup).toBeTruthy(); // but going back to an older release number does snapshot (the beta may have written content the older build does not know)
  });
  it('refuses data written by a newer data format, unless explicitly overridden', () => {
    const d = mk(); stamp(d, { format: DATA_FORMAT + 1, version: '9.0.0' }); expect(() => guardData(d, '1.2.0', {})).toThrow(/newer|only understands/i); expect(() => guardData(d, '1.2.0', { VR_ALLOW_DOWNGRADE: '1' })).not.toThrow();
  });
  it('treats data from a build that predates versioning as a normal upgrade (backup, then stamp)', () => { const d = mk(); expect(guardData(d, '1.1.1').backup).toBeTruthy(); expect(fs.existsSync(path.join(d, 'data-version.json'))).toBe(true); });
  it('keeps only the newest 5 version-change backups', () => { const d = mk(); stamp(d, { format: DATA_FORMAT, version: '1.0.0' }); for (let i = 1; i <= 8; i++) { guardData(d, `1.${i}.0`); } expect(backups(d).length).toBeLessThanOrEqual(5); });
});
