// A station's ways out, in words (src/data/exits.js).
import { describe, it, expect } from 'vitest';
import { exitsOf } from '../src/data/exits.js';

const spec = (bearing, entrances, streets = []) => ({ frame: { bearing_deg: bearing }, streets, entrances });
const at = (u, v, type = 'Stair') => ({ u, v, type });

describe('ways out', () => {
  it('turns the drawing\'s own axes into compass directions', () => {
    expect(exitsOf(spec(0, [at(0, 100), at(0, -100)])).map(x => x.way).sort()).toEqual(['North, 100 ft', 'South, 100 ft']);
    expect(exitsOf(spec(90, [at(0, 100), at(0, -100)])).map(x => x.way).sort()).toEqual(['East, 100 ft', 'West, 100 ft']);
  });
  it('names the streets an exit stands on, and none when it is on none', () => {
    const s = spec(0, [at(0, 0), at(500, 0)], [{ name: 'Broadway', rect: [-10, -900, 10, 900] }]);
    expect(exitsOf(s).map(x => x.street)).toEqual(['Broadway', '']);
  });
  it('says the MTA\'s types plainly', () => {
    expect(exitsOf(spec(0, [at(0, 0, 'Easement - Street')]))[0].kind).toBe('Door in a building');
    expect(exitsOf(spec(0, []))).toEqual([]);
  });
});
