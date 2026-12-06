// Detail lint (docs/plans/2026-12-06-detail-system.md): the rules a drawing must pass before it ships.
// Spec-level checks run here; geometry checks join as each kit part lands.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { stairPlan } from '../src/station/stairs.js';
import { buildNav } from '../src/nav/navmesh.js';

const spec = JSON.parse(readFileSync(new URL('../public/data/complexes/fulton.json', import.meta.url)));
const inside = (a, b, tol = 0.01) => a[0] >= b[0] - tol && a[1] >= b[1] - tol && a[2] <= b[2] + tol && a[3] <= b[3] + tol;

describe('detail lint: structure', () => {
  it('every platform sits inside a box of its own line, between floor and ceiling', () => {
    const bad = spec.rooms.filter(r => r.kind === 'platform').filter(r => !spec.shells.some(s => s.line === r.line && inside(r.rect, s.rect) && r.z > s.floor && r.z < s.ceil));
    expect(bad.map(r => r.id)).toEqual([]);
  });
  it('every track runs inside a box of its own line where it meets a platform', () => {
    const bad = spec.tracks.filter(t => !spec.shells.some(s => s.line === t.line && t.rail > s.floor - 0.01 && t.rail < s.ceil));
    expect(bad.map(t => t.id)).toEqual([]);
  });
});

describe('detail lint: stair openings', () => {
  // a stair or escalator needs 7 ft of headroom along its run: every floor slab and trackbed it passes is opened
  it('no floor or trackbed blocks a stair or escalator', () => {
    const nav = buildNav(spec), inR = (r, u, v) => u > r[0] && u < r[2] && v > r[1] && v < r[3];
    const shellOf = r => spec.shells.find(s => s.line === r.line && r.z > s.floor && r.z < s.ceil && inside(r.rect, s.rect, 0.1));
    const solids = nav.rooms.filter(r => !r.ramp && r.kind !== 'street').map(r => ({ id: r.id, rect: r.rect, z1: r.z,
      z0: r.kind === 'platform' ? (shellOf(r)?.floor ?? r.z - 4.5) : r.z - 1.5,
      holes: r.holes.filter(h => { const st = nav.rooms.find(x => x.ramp && x.rect === h); return !st || Math.abs(Math.min(st.ramp.z0, st.ramp.z1) - r.z) > 1; }) }));
    // trackbeds: opened by the builder wherever a ramp passes down through them
    for (const s of spec.shells) solids.push({ id: `${s.id} trackbed`, rect: s.rect, z0: s.floor - 1.5, z1: s.floor,
      holes: nav.rooms.filter(r => r.ramp && Math.min(r.ramp.z0, r.ramp.z1) < s.floor - 0.5 && Math.max(r.ramp.z0, r.ramp.z1) > s.floor - 1.5).map(r => r.rect) });
    const bad = new Set();
    for (const st of nav.rooms.filter(r => r.ramp)) {
      const [u0, v0, u1, v1] = st.rect;
      for (let i = 1; i < 20; i++) for (const k of [0.25, 0.5, 0.75]) {
        const t = i / 20, u = st.ramp.axis === 'u' ? u0 + (u1 - u0) * t : u0 + (u1 - u0) * k, v = st.ramp.axis === 'v' ? v0 + (v1 - v0) * t : v0 + (v1 - v0) * k;
        const z = st.ramp.z0 + (st.ramp.z1 - st.ramp.z0) * t;
        for (const s of solids) if (inR(s.rect, u, v) && !s.holes.some(h => inR(h, u, v)) && s.z1 > z + 0.3 && s.z0 < z + 7) bad.add(`${st.id} hits ${s.id}`);
      }
    }
    expect([...bad]).toEqual([]);
  });
});

describe('detail lint: stairs', () => {
  const stairs = spec.rooms.filter(r => r.kind === 'stair' && r.ramp);
  it('every stair changes level', () => expect(stairs.filter(r => r.ramp.z0 === r.ramp.z1).map(r => r.id)).toEqual([]));
  it('every stair fits true 7 in / 11 in steps in its run (no squeezed treads)', () => {
    const run = r => r.ramp.axis === 'u' ? r.rect[2] - r.rect[0] : r.rect[3] - r.rect[1];
    const squeezed = stairs.filter(r => stairPlan(r.ramp.z1 - r.ramp.z0, run(r)).fit < 0.98).map(r => `${r.id} ${stairPlan(r.ramp.z1 - r.ramp.z0, run(r)).fit.toFixed(2)}`);
    expect(squeezed).toEqual([]);
  });
});

describe('detail lint: trains', () => {
  // level boarding: platform = car floor over the rail, by division (library platform.json height.A 3.646, height.B 3.76)
  it('every track has a platform of its line at car-floor height above the rail', () => {
    const plats = spec.rooms.filter(r => r.kind === 'platform');
    const floor = t => spec.lines[t.line].consist?.[0]?.floor ?? 3.76;
    const bad = spec.tracks.filter(t => !plats.some(p => p.line === t.line && Math.abs(p.z - t.rail - floor(t)) < 0.02));
    expect(bad.map(t => t.id)).toEqual([]);
  });
});
