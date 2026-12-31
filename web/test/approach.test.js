// The tunnels on from every station: each open track end meets the MTA track that carries it on, without a step.
import './canvas-stub.js';
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { complexes } from './complexes.js';
import { normalizeSpec } from '../src/data/spec.js';
import { approaches, tunnelWalls, sinking } from '../src/station/approach.js';
import { tunnelOf } from '../src/station/tunnels.js';

const { tracks } = JSON.parse(fs.readFileSync(new URL('../public/data/tracks.json', import.meta.url)));
describe.each(complexes)('approach: %s', (id, raw) => {
  const spec = normalizeSpec(raw), { runs, joints } = approaches(spec, tracks);
  it('carries on every open track end of a subway line', () => {
    const open = spec.tracks.filter(t => spec.lines[t.line].stop).flatMap(t => tunnelOf(spec, t).map((T, i) => T > 0 && `${t.id}${i ? '>' : '<'}`)).filter(Boolean);
    const met = joints.map(j => `${j.track}${j.out > 0 ? '>' : '<'}`);
    expect(open.filter(e => !met.includes(e))).toEqual([]);
  });
  it('starts each run exactly at the drawn track, with no step after it', () => {
    for (const j of joints) {
      const run = runs.find(r => [r.pts[0], r.pts.at(-1)].some(p => Math.hypot(p[0] - j.E[0], p[1] - j.E[1], p[2] - j.E[2]) < 0.01));
      expect(run, `${j.track} has no run`).toBeTruthy();
    }
    const jumps = runs.flatMap(r => r.pts.slice(1).filter((p, i) => Math.hypot(p[0] - r.pts[i][0], p[1] - r.pts[i][1]) > 130 || Math.abs(p[2] - r.pts[i][2]) > 14).map(p => `${r.id} at ${p.map(Math.round)}`));
    expect(jumps).toEqual([]);
  });
});
describe('a tunnel wall that another track’s bed ends', () => {
  const box = { w: 13.5, wall_t: 1.25 }, runs = [{ id: 'a', pts: [[0, 0, -30], [0, 400, -30]] }, { id: 'b', pts: [[60, 0, -30], [8, 250, -30], [8, 400, -30]] }];
  const walls = tunnelWalls(runs, box), ended = walls.filter(w => w.sinks.some(Boolean));
  it('goes down into it, and every other wall keeps its height', () => {
    expect(ended.length).toBeGreaterThan(0);
    for (const w of walls) { const { pts, k } = sinking(w); expect(k.length).toBe(pts.length); expect([k[0], k.at(-1)]).toEqual(w.sinks.map(s => (s ? 0 : 1))); expect(Math.max(...k)).toBe(1); }
  });
});
