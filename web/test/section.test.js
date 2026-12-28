// The cut (station/profile.js, station/section.js): what the knife meets, once each, at every station's own cut lines.
import './canvas-stub.js';
import { describe, it, expect } from 'vitest';
import { complexes } from './complexes.js';
import { normalizeSpec } from '../src/data/spec.js';
import { buildNav } from '../src/nav/navmesh.js';
import { profile, AIR, EARTH, SOLID, OPEN } from '../src/station/profile.js';
import { WEIGHT, buildSection } from '../src/station/section.js';

const FAR = 2000, BOTTOM = -260;
const cutsOf = s => { const nav = buildNav(s); return s.view.sections.map(c => profile(s, nav, c.axis, c.at, [-FAR, FAR], BOTTOM)); };
const kindAt = (p, x, z) => p.cells.find(c => x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1)?.kind;

it('the heaviest line is where the structure meets the ground', () => expect(WEIGHT.edge > WEIGHT.cut && WEIGHT.cut > 3 * WEIGHT.fine).toBe(true));

describe.each(complexes)('%s: the cut', (id, spec) => {
  const s = normalizeSpec(structuredClone(spec)), cuts = cutsOf(s);
  it('the ground never lies against open space: a wall, floor or roof is between', () => {
    const bad = [];
    for (const p of cuts) for (const o of p.roofs) for (const x of [(o.box[0] + o.box[2]) / 2]) {
      for (const [px, z] of [[x, o.top - 0.05], [x, o.box[1] - 0.05], [o.box[0] - 0.05, o.ceil - 0.05], [o.box[2] + 0.05, o.ceil - 0.05]]) if (z < 0 && kindAt(p, px, z) === EARTH) bad.push([px, z]);
    }
    expect(bad).toEqual([]);
  });
  it('arches repeat at the bay of the roof and stay under its top and the floor over it', () => {
    const bad = [];
    for (const p of cuts) p.vaults.forEach((v, i) => {
      const R = p.roofs[i], lid = p.open.filter(o => o !== R.box && o[0] < R.box[2] && o[2] > R.box[0] && o[1] > R.ceil - 0.6 && o[1] >= R.box[1] + 6);
      for (const [, z0, , z1] of v.line) { const z = Math.max(z0, z1); if (z > R.top || z < R.spring - 0.01 || lid.some(o => z > o[1])) bad.push(['line', z]); }
      const xs = [...new Set(v.steel.map(b => +(((b[0] - R.phase) / R.bay) % 1).toFixed(3)))]; if (xs.some(f => Math.abs(f) > 0.01 && Math.abs(Math.abs(f) - 1) > 0.01)) bad.push(['beam', xs]);
    });
    expect(bad).toEqual([]);
  });
  it('names stand beside the station, in the ground or the air, never over the drawing', () => {
    const nav = buildNav(s), bad = [];
    for (const c of s.view.sections) { const S = buildSection(s, nav, c.axis, c.at); for (const l of S.labels) if (l.userData.over && ![EARTH, AIR].includes(S.kindAt(...l.userData.over))) bad.push(l.userData.over); }
    expect(bad).toEqual([]);
  });
  it('a track cut across lies in its concrete, with the drain open between its rails', () => {
    const bad = [];
    for (const p of cuts) for (const k of p.tracks) if (!k.open) { if (kindAt(p, k.x + 0.01, k.bed - 0.3) !== OPEN) bad.push([k.t.id, 'drain']); if (![SOLID, OPEN].includes(kindAt(p, k.x + k.dims.gauge / 2, k.bed - 0.3))) bad.push([k.t.id, 'bed']); }
    expect(bad).toEqual([]);
  });
});

it('a platform is a slab over a hollow', () => {
  const [, spec] = complexes.find(([, s]) => s.shells.some(x => x.roof?.kind === 'jack')), s = normalizeSpec(structuredClone(spec)), r = s.rooms.find(x => x.kind === 'platform');
  const p = profile(s, buildNav(s), 'v', (r.rect[1] + r.rect[3]) / 2, [-FAR, FAR], BOTTOM), x = r.rect[0] + (r.rect[2] - r.rect[0]) * 0.3;
  expect(kindAt(p, x, r.z - 0.2)).toBe(SOLID); expect([SOLID, OPEN, EARTH]).not.toContain(kindAt(p, x, r.z - 1.5));
});
