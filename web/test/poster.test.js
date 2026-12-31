// The poster's floors part straight up and down, in their true order, and nothing is left behind.
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { tierOf, liftOf, guidesOf, footOf, headOf } from '../src/poster/layout.js';

const read = f => JSON.parse(fs.readFileSync(new URL(f, import.meta.url)));
const poster = read('../src/poster/grand-central.json'), spec = read(`../public/data/complexes/${poster.station}.json`);

it('puts every room on exactly one floor', () => {
  const on = z => poster.floors.filter(f => z >= f.from && z < f.to).length;
  expect(spec.rooms.filter(r => on(footOf(r)) !== 1 || on(headOf(r)) !== 1).map(r => r.id)).toEqual([]);
});
describe.each(poster.arrangements.map(a => [a.id, a]))('arrangement: %s', (_, a) => {
  it('keeps the floors in their true order', () => {
    const at = poster.floors.map(f => a.lift[f.id]);
    expect(at.every(Number.isFinite)).toBe(true); expect(at).toEqual([...at].sort((x, y) => y - x));
  });
  it('ties every stair that parts to where it arrives', () => {
    const parted = spec.rooms.filter(r => r.ramp && tierOf(poster, footOf(r)) !== tierOf(poster, headOf(r)) && liftOf(poster, a, footOf(r)) !== liftOf(poster, a, headOf(r)));
    const g = guidesOf(spec, poster, a);
    expect(g.map(x => x.id).sort()).toEqual(parted.map(r => r.id).sort()); expect(g.filter(x => !(x.z1 > x.z0))).toEqual([]);
  });
  it('says why anything is left out', () => { expect(a.out.filter(o => !o.id || !o.why)).toEqual([]); });
});
