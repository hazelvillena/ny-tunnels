// No tunnel but a line's own switches cuts through its platforms: where two lines cross, one passes clear of the other.
import './canvas-stub.js';
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { complexes } from './complexes.js';
import { normalizeSpec } from '../src/data/spec.js';
import { approaches } from '../src/station/approach.js';

const { tracks } = JSON.parse(fs.readFileSync(new URL('../public/data/tracks.json', import.meta.url)));
const HALF = 5, UNDER = 1.8, OVER = 12; // ft: half a tunnel's width, its bed below the rail, the headroom a platform or a train needs
describe.each(complexes)('crossing: %s', (id, raw) => {
  it('no tunnel runs through a platform', () => {
    const spec = normalizeSpec(raw), { runs } = approaches(spec, tracks), hit = new Set();
    for (const p of spec.rooms.filter(r => r.kind === 'platform' && !r.mate)) for (const r of runs) for (const [u, v, z] of r.pts)
      if (!(spec.lines[p.line]?.color === r.color && Math.abs(z - p.z) < 10) && u > p.rect[0] + HALF && u < p.rect[2] - HALF && v > p.rect[1] + HALF && v < p.rect[3] - HALF && z - UNDER < p.z + OVER && z + OVER > p.z - 4) hit.add(`${p.id} (${p.z}) by ${r.id} at ${Math.round(z)}`);
    expect([...hit]).toEqual([]);
  });
});
