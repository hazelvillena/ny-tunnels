// The cut (station/profile.js, station/section.js): what the knife meets, once each, at every station's own cut lines.
import './canvas-stub.js';
import { describe, it, expect } from 'vitest';
import { complexes } from './complexes.js';
import { normalizeSpec } from '../src/data/spec.js';
import { buildNav } from '../src/nav/navmesh.js';
import { profile, AIR, EARTH, SOLID, OPEN } from '../src/station/profile.js';
import { shown } from '../src/station/build.js';
import { WEIGHT, weightAt, buildSection, carsAt, tickEvery } from '../src/station/section.js';
import { P } from '../src/ink.js';
import { cutFor, mainLevel } from '../src/nav/cut.js';
import { levelsOf } from '../src/nav/levels.js';
import { areaOf, laid, ringOf, slice } from '../src/core/shape.js';
import { stairPlan } from '../src/station/stairs.js';

const FAR = 2000, BOTTOM = -260;
const cutsOf = s => { const nav = buildNav(s); return s.view.sections.map(c => profile(s, nav, c.axis, c.at, [-FAR, FAR], BOTTOM)); };
const kindAt = (p, x, z) => p.kindAt(x, z);

it('the heaviest line is where the structure meets the ground', () => expect(WEIGHT.edge > WEIGHT.cut && WEIGHT.cut > 3 * WEIGHT.fine).toBe(true));

it('a line is thin beside what it draws: small parts never take the weight of the structure, at any zoom', () => {
  const [tie, wall] = [0.5, 1.25]; // ft, library/typology.json
  for (const px of [1, 3, 6, 12, 24, 60]) {
    const w = weightAt(px);
    expect(w.part).toBeLessThanOrEqual(Math.max(0.25, tie * px * 0.12));
    expect(w.part).toBeLessThan(w.cut / 2);
    if (px >= 3) expect(w.cut).toBeLessThan(wall * px / 2);
    expect(w.fine <= w.part && w.cut < w.edge).toBe(true);
  }
});

it('Section cuts every level through its main room and looks at it, along the platforms, wherever you came from', () => {
  for (const [id, c] of complexes) {
    const s = normalizeSpec(c), nav = buildNav(s), sp = s.frame.bend, base = s.view.sections[0], long = ([a, b, c, d]) => (c - a > d - b ? 'v' : 'u');
    const plats = s.rooms.filter(r => r.kind === 'platform' && !r.mate), most = plats.sort((a, b) => areaOf(b) - areaOf(a))[0];
    if (most && !s.streets.length) expect(base.axis, id).toBe(long(plats.sort((a, b) => Math.max(b.rect[2] - b.rect[0], b.rect[3] - b.rect[1]) - Math.max(a.rect[2] - a.rect[0], a.rect[3] - a.rect[1]))[0].rect));
    const levels = levelsOf(s, nav.rooms.filter(r => !r.mate)), main = mainLevel(levels, base, sp);
    if (most) expect(main?.rooms.some(r => r.kind === 'platform'), id).toBe(true);
    if (most && !s.streets.length) expect(cutFor(main, base, sp).axis, id).toBe(base.axis);
    for (const l of levels.filter(l => !l.street)) for (const turned of [false, true]) {
      const from = turned ? { axis: base.axis === 'v' ? 'u' : 'v', at: 0 } : base, cut = cutFor(l, from, sp, turned), r = l.rooms.find(q => q.id === cut.room);
      expect(slice(laid(ringOf(r), sp), cut.axis, cut.at).some(([p, q]) => cut.focus >= p && cut.focus <= q), `${id} ${l.name}`).toBe(true);
      if (turned) expect(cut.axis).toBe(from.axis); else expect(cut.axis, `${id} ${l.name}`).toBe(r.kind === 'platform' ? long(r.rect) : base.axis);
    }
  }
});

it('a section over a surveyed hill follows it: earth under the ground line, air over it, and the line drawn once', () => {
  const s = complexes.map(([, c]) => normalizeSpec(c)).find(s => s.hills?.length); if (!s) return;
  const h = s.hills[0], nav = buildNav(s), at = h.from[1], [a0, a1] = [-FAR, FAR], p = profile(s, nav, 'v', at, [a0, a1], BOTTOM), dir = Math.sign(h.to[0] - h.from[0]);
  expect(s.view.sections.some(c => c.axis === 'v' && c.at > h.across[0] && c.at < h.across[1])).toBe(true); // and a button opens it
  for (const [d, z] of h.line.slice(1, -2)) {
    const x = h.from[0] + dir * d;
    expect(p.kindAt(x, z + 1)).toBe(AIR); expect(p.kindAt(x, z - 1)).toBe(EARTH);
    expect(p.edge.some(([x0, z0, x1, z1]) => Math.min(x0, x1) <= x && Math.max(x0, x1) >= x && Math.min(z0, z1) - 0.1 <= z && Math.max(z0, z1) + 0.1 >= z)).toBe(true);
  }
  const foot = h.line.at(-1)[1], shapes = [...p.cells.map(c => ({ kind: c.kind, poly: [[c.x0, c.z0], [c.x1, c.z1]] })), ...p.pieces];
  expect(Math.max(...shapes.filter(c => c.kind === EARTH && c.poly.every(([x]) => dir * (x - h.to[0]) > -0.01)).flatMap(c => c.poly.map(q => q[1])))).toBeCloseTo(foot, 1);
  expect(profile(s, nav, 'v', h.across[1] + 50, [a0, a1], BOTTOM).ground).toBe(null); // the survey says nothing of the ground elsewhere
});

it('the depths down the ruler never touch, however far out', () => { for (const px of [0.1, 0.5, 0.9, 1.5, 1.96, 12]) expect(tickEvery(px) * px).toBeGreaterThanOrEqual(17); expect(tickEvery(2)).toBe(10); });

it('soil is warm and rock cool: the hatch tells them apart by it (render/halftone.js)', () => {
  const [soil, rock] = [P.soil, P.rock].map(c => parseInt(c.slice(1, 3), 16) - parseInt(c.slice(5), 16));
  expect(soil > 40 && rock < -20).toBe(true);
});

it('a car met square or side on shows whole, one at a slant is left out, and none is sliced', () => {
  expect(carsAt([])).toEqual({ move: 0, out: [] });
  expect(carsAt([[-20, 31, 1], [32, 80, 1]])).toEqual({ move: 0, out: [true, false] }); // so far forward it would lean over the tunnel wall: the next car shows
  expect(carsAt([[-3, 48, 1], [49, 97, 1]])).toEqual({ move: 3.1, out: [false, false] });
  expect(carsAt([[-70, -21, 1], [-20, 31, 1]])).toEqual({ move: 20.1, out: [false, false] }); // no car beyond: the last one stays
  expect(carsAt([[-4, 5, 0], [-6, -3, 0.05]]).move).toBeCloseTo(6.1);
  expect(carsAt([[-20, 31, 0.97], [30, 80, 0.95]])).toEqual({ move: 0, out: [true, false] });
});

it('what hangs on a wall cut low is not drawn', () => expect(shown({ userData: { off: true } })).toBe(false));

it('an elevated platform is a deck on steel, an underground one a slab on piers', () => {
  for (const [, c] of complexes.slice(0, 200)) { const s = normalizeSpec(structuredClone(c)), r = s.rooms.find(x => x.kind === 'platform'), p = profile(s, buildNav(s), 'v', (r.rect[1] + r.rect[3]) / 2, [-FAR, FAR], BOTTOM); if (p.girders.length) expect(Object.values(s.lines).some(l => l.structure === 'elevated')).toBe(true); }
});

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
  it('the drain between the rails is drawn as finely as the track, not as a wall', () => {
    const bad = [];
    for (const p of cuts) for (const { x, bed, dims: d, open } of p.tracks) if (!open) for (const [x0, z0, x1, z1] of p.cut) if (Math.min(z0, z1) < bed - 0.05 && Math.max(z0, z1) > bed - d.trough_d - 0.05 && Math.abs((x0 + x1) / 2 - x) < d.trough_w / 2 + 0.05) bad.push([x0, z0, x1, z1]);
    expect(bad).toEqual([]);
  });
  it('a stair cut lengthwise is a sloping shaft: under it and over it the ground is whole', () => {
    const bad = [];
    for (const p of cuts) for (const f of p.flights) for (const k of [0.1, 0.5, 0.9]) {
      const x = f.x0 + (f.x1 - f.x0) * k, z = f.f(x); if (kindAt(p, x, z + 4) !== OPEN) bad.push([x, 'shut']);
      const room = q => p.open.some(o => x > o[0] - 2 && x < o[2] + 2 && q > o[1] - 2 && q < o[3] + 2) || p.flights.some(g => g !== f && g.outer(x, q));
      for (const q of [z - 3, z + 12]) if (q < -2 && !room(q) && kindAt(p, x, q) === OPEN) bad.push([x, q, 'hole']);
    }
    expect(bad).toEqual([]);
  });
  it('the picture covers the cut once: no hole in the ground but the station itself', () => {
    const bad = [];
    for (const p of cuts) if (p.flights.length) {
      const inPoly = (poly, x, z) => poly.every((a, i) => { const b = poly[(i + 1) % poly.length]; return (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]) >= 0; });
      for (const f of p.flights) for (let i = 1; i < 12; i++) for (const d of [-9.13, -1.07, 3.31, 8.77, 15.21]) {
        const X = f.x0 + (f.x1 - f.x0) * i / 12.03, z = f.f(X) + d; if (z > -0.1) continue;
        const once = x => { const k = kindAt(p, x, z), n = p.cells.filter(c => ![AIR, OPEN].includes(c.kind) && x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1).length + p.pieces.filter(q => q.kind === k && inPoly(q.poly, x, z)).length; return n === ([AIR, OPEN].includes(k) ? 0 : 1); };
        if (!once(X) && !once(X + 0.01)) bad.push([X, z]); // (a sample may fall on the seam between two cells)
      }
    }
    expect(bad).toEqual([]);
  });
  it('a cut through the platforms opens on the platforms, not on a hall over them', () => {
    const nav = buildNav(s), r = s.rooms.find(q => q.kind === 'platform'), bad = [];
    for (const [axis, k] of [['v', 1], ['u', 0]]) { const S = buildSection(s, nav, axis, (r.rect[k] + r.rect[k + 2]) / 2), f = S.frame((r.rect[1 - k] + r.rect[3 - k]) / 2); if (!s.frame?.bend && !r.poly && (!f || r.z < f.z - f.h / 2 - 2 || r.z > f.z + f.h / 2)) bad.push([axis, f, r.z]); }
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

it('the shaft over a stair is level where its landings are', () => {
  const src = { class: 'estimated', refs: [] }, base = structuredClone(complexes.find(([, c]) => !c.frame?.bend)[1]), s = normalizeSpec(base);
  Object.assign(s, { shells: [], tracks: [], equipment: [], rooms: [{ id: 'street', kind: 'street', rect: [-99, -99, 99, 99], z: 0, src }, { id: 'st', kind: 'stair', rect: [0, 0, 6, 60], ramp: { axis: 'v', z0: -26, z1: 0 }, src }] });
  const p = profile(s, buildNav(s), 'u', 3, [-FAR, FAR], BOTTOM), plan = stairPlan(26, 60), low = v => { let z = -30; while (p.kindAt(v, z) !== OPEN && z < 5) z += 0.05; return z; };
  const x = p.kindAt(5, -20) === OPEN ? v => v : v => -v; // the cut may run against v
  expect(plan.steps.filter(t => t.landing).length).toBe(3);
  for (const t of plan.steps.filter(t => t.landing)) for (const k of [0.1, 0.5, 0.9]) expect(Math.abs(low(x(t.a + (t.b - t.a) * k)) - (-26 + t.k * 26 / plan.risers))).toBeLessThan(0.1);
});
