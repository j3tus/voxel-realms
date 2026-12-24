import { describe, it, expect } from 'vitest';
import { cleanServerInfo } from '../src/serverinfo.js';

describe('server list data from untrusted servers', () => {
  it('only lets numbers through where numbers are shown', () => {
    const evil = '<img src=x onerror=alert(1)>';
    const i = cleanServerInfo({ name: { toString: 1 }, motd: 7, lan: 'x', worlds: [null, { id: 'a', name: 'W', players: evil, max: evil }, { players: 3, max: 16 }] });
    expect(i.worlds.map(w => [w.players, w.max])).toEqual([[0, 0], [3, 16]]);
    expect([i.name, i.motd, i.lan]).toEqual(['', '', []]);
    expect(cleanServerInfo('nope')).toBeNull();
  });
  it('keeps a normal reply intact', () => {
    const j = { name: 'Home', motd: 'hi', version: '1.2.3', protocol: 2, maintenance: '', locked: false, lan: ['192.168.1.2:8080'], wt: null, worlds: [{ id: 'main', name: 'World', mode: 'creative', type: 'normal', players: 2, max: 16, economy: true }] };
    expect(cleanServerInfo(j)).toEqual(j);
  });
});
