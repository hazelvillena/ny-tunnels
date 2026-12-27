// Detail lint (docs/plans/2026-12-06-detail-system.md): the rules a drawing must pass before it ships.
// Spec-level checks run here; geometry checks join as each kit part lands.
import { describe, it, expect } from 'vitest';
import { stairPlan } from '../src/station/stairs.js';
import { buildNav } from '../src/nav/navmesh.js';
import { complexes } from './complexes.js';
import { normalizeSpec } from '../src/data/spec.js';

// rooms a drawing knows it cannot reach yet (its entrances are not drawn)
const UNREACHED = { fulton: ['rw-sb'] };
const inside = (a, b, tol = 0.01) => a[0] >= b[0] - tol && a[1] >= b[1] - tol && a[2] <= b[2] + tol && a[3] <= b[3] + tol;

describe.each(complexes)('%s', (id, spec) => {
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
    it('no two stairs or escalators share floor space at the same height', () => {
      const span = r => [Math.min(r.ramp.z0, r.ramp.z1), Math.max(r.ramp.z0, r.ramp.z1)];
      const ramps = spec.rooms.filter(r => r.ramp), hit = [];
      ramps.forEach((a, i) => { for (const b of ramps.slice(i + 1)) {
        const [a0, a1] = span(a), [b0, b1] = span(b);
        if (a.rect[0] < b.rect[2] - 0.1 && b.rect[0] < a.rect[2] - 0.1 && a.rect[1] < b.rect[3] - 0.1 && b.rect[1] < a.rect[3] - 0.1 && a0 < b1 - 0.5 && b0 < a1 - 0.5) hit.push(`${a.id} × ${b.id}`);
      } });
      expect(hit).toEqual([]);
    });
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

  describe('detail lint: closed rooms', () => {
    // every side of a walkable room is a wall (its own, or its box's) or opens into a room at its level
    it('no room side opens onto nothing', () => {
      const inR = (r, u, v, m = 0) => u >= r[0] - m && u <= r[2] + m && v >= r[1] - m && v <= r[3] + m;
      const span = r => (r.ramp ? [Math.min(r.ramp.z0, r.ramp.z1), Math.max(r.ramp.z0, r.ramp.z1)] : [r.z, r.z]);
      const open = [];
      for (const r of spec.rooms.filter(r => !r.ramp && r.kind !== 'street')) {
        const [u0, v0, u1, v1] = r.rect, top = r.z + (r.ceil || 10);
        const sides = { u0: [v0, v1, s => [u0 - 0.6, s]], u1: [v0, v1, s => [u1 + 0.6, s]], v0: [u0, u1, s => [s, v0 - 0.6]], v1: [u0, u1, s => [s, v1 + 0.6]] };
        for (const [k, [a, b, at]] of Object.entries(sides)) {
          let ft = 0;
          for (let s = a + 0.5; s < b; s++) {
            const [u, v] = at(s);
            const door = spec.rooms.some(o => o !== r && inR(o.rect, u, v) && span(o)[1] >= r.z - 2 && span(o)[0] <= top - 2);
            const wall = r.shell || spec.shells.some(sh => r.z > sh.floor && r.z < sh.ceil && inR(sh.rect, u, v, 1.2));
            if (!door && !wall) ft++;
          }
          if (ft) open.push(`${r.id} ${k}: ${ft} ft`);
        }
      }
      expect(open).toEqual([]);
    });
  });

  describe('view lint: sections', () => {
    // a cut along a platform shows its trains: a track of that platform's line lies on the side the viewer looks to
    // (section.js: a cut at v looks toward +v, a cut at u toward -u)
    it('every section along a platform looks toward a track', () => {
      const s = normalizeSpec(spec), bad = [];
      for (const c of s.view.sections) {
        const p = s.rooms.find(r => r.kind === 'platform' && r.name === c.name);
        if (!p) continue;
        const front = s.tracks.filter(t => t.line === p.line && t.axis !== c.axis && (c.axis === 'v' ? t.at > c.at : t.at < c.at));
        if (!front.length) bad.push(c.name);
      }
      expect(bad).toEqual([]);
    });
  });

  it('shows no entrance that belongs to another station', () => {
    expect(spec.entrances.filter(e => !e.room && Math.hypot(e.u, e.v) > 2500).map(e => e.id)).toEqual([]);
  });

  describe('detail lint: reach', () => {
    it('every room is reachable from the street', () => {
      // from the street, or through a transfer from the hub's other stations
      const nav = buildNav(spec), q = ['street', ...spec.rooms.filter(r => r.transfer).map(r => r.id)], seen = new Set(q);
      while (q.length) for (const b of nav.portals.get(q.shift())?.keys() || []) if (!seen.has(b)) { seen.add(b); q.push(b); }
      expect(nav.rooms.map(r => r.id).filter(r => !seen.has(r) && !nav.byId.get(r).closed)).toEqual(UNREACHED[id] || []);
    });
  });
});
