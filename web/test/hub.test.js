// Hubs: the stations of a transfer complex in one drawing. Every station is there, every passage meets both of its
// stations at a doorway, and no surveyed track is drawn twice.
import './canvas-stub.js';
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { complexes } from './complexes.js';
import { normalizeSpec } from '../src/data/spec.js';
import { approaches, localTo } from '../src/station/approach.js';
import { shareTracks } from '../src/station/hub.js';
import { placesOf } from '../src/data/find.js';

const dir = new URL('../public/data/complexes/', import.meta.url), read = f => JSON.parse(fs.readFileSync(new URL(f, dir)));
const registry = read('index.json').complexes, { tracks } = JSON.parse(fs.readFileSync(new URL('../public/data/tracks.json', import.meta.url)));
const specs = new Map(registry.map(c => [c.id, c]));
const hubs = fs.readdirSync(dir).filter(f => f.startsWith('hub-')).map(read);

describe.each(hubs.map(h => [h.id, h]))('hub: %s', (id, hub) => {
  const mine = hub.stations.map(s => normalizeSpec(read(specs.get(s).file)));
  it('holds exactly the registered stations that name it', () => {
    expect(registry.filter(c => c.hub?.id === id).map(c => c.id).sort()).toEqual([...hub.stations].sort());
  });
  it('joins every station to the others, by passages or by one hall they share', () => {
    const halls = mine.map(x => x.rooms.filter(r => r.shared && !r.ramp).map(r => r.id).sort().join()); if (halls[0] && halls.every(h => h === halls[0])) return;
    const seen = new Set([hub.stations[0]]); let n = 0;
    while (n !== seen.size) { n = seen.size; for (const l of hub.links) if (seen.has(l.a) || seen.has(l.b)) { seen.add(l.a); seen.add(l.b); } }
    expect(hub.stations.filter(s => !seen.has(s))).toEqual([]);
  });
  it('starts and ends each passage at a doorway, at its floor', () => {
    const lost = [];
    for (const l of hub.links) for (const [s, p] of [[l.a, l.pts[0]], [l.b, l.pts.at(-1)]]) {
      const spec = mine[hub.stations.indexOf(s)], [u, v, z] = localTo(spec)(p), m = 3;
      if (!spec.rooms.some(r => r.transfer && Math.abs(r.z - z) < 1 && u > r.rect[0] - m && u < r.rect[2] + m && v > r.rect[1] - m && v < r.rect[3] + m)) lost.push(`${l.a} - ${l.b} at ${s}`);
    }
    expect(lost).toEqual([]);
  });
  it('draws each surveyed track once', () => {
    const ids = shareTracks(mine.map(s => approaches(s, tracks))).map(rs => new Set(rs.map(r => r.id))), all = ids.flatMap(s => [...s]);
    expect(all.length).toBe(new Set(all).size);
  });
});
it('counts a hub as one place', () => { expect(placesOf(registry).length).toBe(registry.filter(c => !c.hub).length + hubs.length); });
