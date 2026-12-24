import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAuth } from '../server/auth.js';

let data, store;
beforeAll(async () => { data = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-bad-')); process.env.DATA_DIR = data; store = await import('../server/store.js'); });
afterAll(() => { delete process.env.DATA_DIR; fs.rmSync(data, { recursive: true, force: true }); });

describe('damaged data files', () => {
  it('stop loading and are left as they are, instead of being replaced by defaults', () => {
    for (const [name, load] of [['config.json', () => store.loadConfig()], ['accounts.json', () => createAuth(data)], ['worlds/main.meta.json', () => store.loadWorld('main')]]) {
      const f = path.join(data, name); fs.writeFileSync(f, '{"trunc');
      expect(load).toThrow(/Nothing was overwritten/);
      expect(fs.readFileSync(f, 'utf8')).toBe('{"trunc');
      fs.unlinkSync(f);
    }
  });
  it('still start fresh when there is no file at all', () => {
    expect(store.loadWorld('nothing')).toBeNull();
    expect(createAuth(data).count()).toBe(0);
    expect(store.loadConfig().config.worlds).toHaveLength(1);
  });
});
