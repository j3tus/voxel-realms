import { describe, it, expect } from 'vitest';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../apps/launcher/launcher.js', import.meta.url), 'utf8');

describe('launcher', () => {
  it('navigates to a game server without any account token', () => {
    const play = src.slice(src.indexOf('function play('), src.indexOf('add server'));
    expect(play).toContain("location.href = s.url + '/?app=1'");
    expect(play).not.toMatch(/session\(|access|refresh|vr_hosted|#vr=/);
  });
});
