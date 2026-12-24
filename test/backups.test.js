import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let data, store;
beforeAll(async () => { data = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-bak-')); process.env.DATA_DIR = data; store = await import('../server/store.js'); });
afterAll(() => { delete process.env.DATA_DIR; fs.rmSync(data, { recursive: true, force: true }); });

describe('world backups', () => {
  it('of one world are never listed or pruned by a world whose id is a prefix of it', async () => {
    const other = store.backupWorld('main-2', { n: 2 });
    for (let i = 0; i < 12; i++) { store.backupWorld('main', { n: i }); await new Promise(r => setTimeout(r, 3)); }
    expect(store.listBackups('main')).toHaveLength(10);
    expect(store.listBackups('main-2').map(b => b.file)).toEqual([other]);
    expect(store.listBackups('main').some(b => b.file === other)).toBe(false);
  });
});
