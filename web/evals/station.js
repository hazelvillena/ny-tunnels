// One station built once, with all a check needs: its spec, its floors, its geometry, and what is on record for it.
import { readFileSync, readdirSync } from 'node:fs';
import * as THREE from 'three';
import '../test/canvas-stub.js';
import { normalizeSpec } from '../src/data/spec.js';
import { buildNav } from '../src/nav/navmesh.js';
import { buildComplex } from '../src/station/build.js';
import { approaches } from '../src/station/approach.js';

const read = p => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const { tracks } = read('../public/data/tracks.json'), by = Object.fromEntries(read('../../library/tunnel.json').entries.map(e => [e.id, e]));
const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05, has = (id, stop) => by[id].stops.includes(stop);
const filed = Object.assign({}, ...readdirSync(new URL('../../library/stations/', import.meta.url)).filter(f => f.endsWith('.json')).map(f => read(`../../library/stations/${f}`).stations)); // by MTA station id
const stops = Object.fromEntries(read('../public/data/system.json').stations.map(s => [s.id, s]));
export const facts = {
  // does its article put the turnstiles on the platforms' own level
  levelFare: (spec, line) => filed[spec.lines[line]?.mrn]?.fare === 'platform level',
  // is this platform on record as without columns
  clear(spec, r) {
    const stop = spec.lines[r.line]?.stop, mine = spec.rooms.filter(q => q.kind === 'platform' && q.line === r.line), top = Math.max(...mine.map(q => q.z));
    return has('columns.none', stop) || !!facts.vault(stop) || has('columns.none_north', stop) && r.rect[0] === Math.max(...mine.map(q => q.rect[0])) || has('columns.none_lower', stop) && r.z < top - 6;
  },
  // does the MTA file it in the open, on or below the street, and no article put it under a roof
  open(spec, line) { const s = stops[spec.lines[line]?.stop]; return !!s && /^(Open Cut|At Grade)/.test(s.structure) && spec.lines[line].structure !== 'elevated' && !has('cover.underground', s.id); },
  vault: stop => (has('roof.vault', stop) ? { spans: 1, ...by['vault.size'].v[stop] } : has('roof.vault_twin', stop) ? { spans: 2 } : null),
};
// a wall as built: its two ends, each [inner corner, outer corner] in plan, and the heights it stands between
export function wallOf(m) {
  m.updateMatrix(); const p = m.geometry.attributes.position, v = new THREE.Vector3(), pts = [], { n, H } = m.userData.wall;
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); if (v.y > 0.01) continue; v.applyMatrix4(m.matrix); const q = [v.x, -v.z]; if (!pts.some(o => near(o, q))) pts.push(q); }
  const out = q => q[0] * n[0] + q[1] * n[1], along = q => q[1] * n[0] - q[0] * n[1], mid = pts.reduce((a, q) => a + out(q), 0) / pts.length;
  const side = far => pts.filter(q => out(q) > mid === far).sort((a, b) => along(a) - along(b)), I = side(false), O = side(true); // whole tiles split a wall's inner face: its ends are the outermost points
  return { ends: [[I[0], O[0]], [I.at(-1), O.at(-1)]], z: [m.position.y, m.position.y + H], part: m.userData.part.id, mesh: m };
}
export const wallsOf = cx => cx.walls.map(wallOf);
export const specOf = (id, dir = '../public/data/complexes/') => read(`${dir}${id}.json`);
export function station(raw) {
  const spec = normalizeSpec(raw), nav = buildNav(spec), cx = buildComplex(spec, nav, approaches(spec, tracks).runs);
  return { spec, nav, cx, facts, wallsOf };
}
