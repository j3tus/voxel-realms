import { describe, it, expect } from 'vitest';
import { GameWorld } from '../server/world.js';

const hooks = { log() {}, event() {}, motd: () => '', save() {}, worlds: () => [] };
const world = id => new GameWorld({ id, name: id, seed: 3, type: 'flat', mode: 'creative', economy: false, mobs: false, maxPlayers: 8 }, null, hooks);
const sock = () => ({ readyState: 1, bufferedAmount: 0, send() {}, close() {}, terminate() {} });

describe('player ids', () => {
  it('are unique across worlds, so kick and ban by id reach the right person', () => {
    const a = world('a'), b = world('b');
    const ids = [a.join(sock(), { name: 'x', uid: '1' }, 'ip'), b.join(sock(), { name: 'y', uid: '2' }, 'ip'), a.join(sock(), { name: 'z', uid: '3' }, 'ip'), b.join(sock(), { name: 'w', uid: '4' }, 'ip')].map(p => p.id);
    expect(new Set(ids).size).toBe(4);
  });
});
