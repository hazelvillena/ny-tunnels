import { describe, it, expect } from 'vitest';
import { MAP, INSIDE, nextStop, rest } from '../src/core/stops.js';

describe('a zoom comes to rest on a framing', () => {
  const inside = [1150, ...INSIDE];
  it('goes from the whole city to a few stations in three presses, and back in as many', () => {
    const go = (sp, dir, all) => { const seen = []; for (let s = sp; (s = nextStop(all, s, dir)) !== null;) seen.push(s); return seen; };
    expect(go(100000, 1, [100000, ...MAP])).toEqual(MAP);
    expect(go(MAP.at(-1), -1, [100000, ...MAP])).toEqual([16000, 45000, 100000]);
    expect(go(1150, 1, inside)).toEqual(INSIDE);
  });
  it('from between two framings goes on to a clearly closer or farther one', () => {
    expect(nextStop(MAP, 17000, 1)).toBe(6500);
    expect(nextStop(MAP, 30000, 1)).toBe(16000);
  });
  it('never leaves the drawing between the map and a station', () => {
    for (let sp = 1150 * 1.26; sp < 6500; sp *= 1.1) for (const dir of [1, -1]) expect(rest(sp, 1150, dir)).not.toBe(null);
    expect(rest(3000, 1150, 1)).toBe('whole'); expect(rest(3000, 1150, -1)).toBe('map'); expect(rest(700, 1150, -1)).toBe(null);
  });
});
