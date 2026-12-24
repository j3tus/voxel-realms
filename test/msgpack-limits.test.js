import { describe, it, expect } from 'vitest';
import { msgpackDecode, msgpackEncode, decodeClient } from '../shared/binproto.js';

describe('msgpack decoder limits', () => {
  it('refuses a container that claims more items than the frame holds, before allocating it', () => {
    expect(() => msgpackDecode(Uint8Array.of(0xdd, 0xff, 0xff, 0xff, 0xff))).toThrow('bad msgpack container');
    expect(() => msgpackDecode(Uint8Array.from(Array.from({ length: 2000 }, () => [0xdc, 0x27, 0x0f]).flat()))).toThrow('bad msgpack container');
    expect(() => msgpackDecode(Uint8Array.of(0xde, 0x00, 0x10, 0x01))).toThrow('bad msgpack container');
  });
  it('refuses very deep nesting and prototype keys', () => {
    expect(() => msgpackDecode(Uint8Array.of(...new Array(40).fill(0x91), 0))).toThrow('bad msgpack container');
    expect(decodeClient(Uint8Array.of(0x4d, 0x81, 0xa9, ...Buffer.from('__proto__'), 0x80))).toBeNull();
  });
  it('still round-trips real messages, including large and empty containers', () => {
    const m = { t: 'edits', list: Array.from({ length: 5000 }, (_, i) => [i, 1, i ? -i : 0, 3]), last: true, a: [], o: {}, deep: [[[[{ x: [1] }]]]] };
    expect(msgpackDecode(msgpackEncode(m))).toEqual(m);
  });
});
