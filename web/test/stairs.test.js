// The kit's stairs, escalators, railings and street entrances, one check for each fault once drawn.
import './canvas-stub.js';
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import typology from '../../library/typology.json';
import { inclinedElevator } from '../src/kit/fittings.js';
import { stair, escalator, guard, threeSides } from '../src/kit/parts.js';
import { railLines } from '../src/kit/handrails.js';
import { entrance, openingOf } from '../src/kit/entrance.js';
import { ISO } from '../src/kit/geom.js';
import { railsOf, cutShort } from '../src/station/stairs.js';
import { complexes } from './complexes.js';

const types = complexes[0][1].types, spec = { types };
// every height a plumb line at (u, v) crosses a solid
const cuts = (mesh, u, v) => { mesh.updateMatrixWorld(true); for (const o of [mesh, ...mesh.children]) o.material.side = THREE.DoubleSide; return new THREE.Raycaster(new THREE.Vector3(u, 90, -v), new THREE.Vector3(0, -1, 0)).intersectObject(mesh, true).map(h => h.point.y); };

describe('stairs', () => {
  it('have the same thickness all along, flights and landings', () => {
    const t = types.stair.internal_stair, { mesh, plan } = stair({ rect: [0, 0, 60, 6], ramp: { axis: 'u', z0: -27, z1: 0 } }, t, railsOf(spec, t));
    expect(plan.steps.some(s => s.landing)).toBe(true);
    const rise = 27 / plan.risers;
    for (const s of plan.steps) for (const k of [0.3, 0.7]) {
      const z = cuts(mesh, s.a + (s.b - s.a) * k, 3), thick = z[0] - z.at(-1);
      expect(thick).toBeGreaterThan(t.dims.waist - 0.05); expect(thick).toBeLessThan(t.dims.waist * 1.25 + rise + 0.05);
    }
    for (const s of plan.steps.filter(s => s.landing)) { const m = (s.a + s.b) / 2, [a, b] = [m - 0.5, m + 0.5].map(u => cuts(mesh, u, 3).at(-1)); expect(a).toBeCloseTo(b, 3); }
  });
  it('have a rail within reach of everyone: none wider than the type allows between two', () => {
    const { rail_inset: i, centre_rail_over: over } = types.stair.wide_stair.dims;
    for (let w = 4; w < 40; w += 0.5) { const at = [0, ...railLines(w, i, over).filter(l => l.centre).map(l => l.c), w]; for (let k = 1; k < at.length; k++) expect(at[k] - at[k - 1]).toBeLessThanOrEqual(over + 1e-6); }
    expect(railLines(6, i, over).length).toBe(2); expect(railLines(9, i, over).length).toBe(3);
  });
});

describe('a stair cut by a level', () => {
  it('keeps its rails as far as its treads and no further', () => {
    const t = types.stair.internal_stair, { plan } = stair({ rect: [0, 0, 60, 6], ramp: { axis: 'u', z0: -27, z1: 0 } }, t, railsOf(spec, t)), rise = 27 / plan.risers;
    expect(cutShort(plan, 27, 60, 28)).toBe(1); expect(cutShort(plan, 27, 60, -1)).toBe(0);
    for (const h of [3, 9.5, 20]) { const s = cutShort(plan, 27, 60, h) * 60; for (const st of plan.steps) expect(st.a < s - 1e-6, `tread ${st.k} at ${h}`).toBe(st.k * rise <= h + 1e-6); }
  });
});

describe('an inclined elevator', () => {
  const t = typology.families.ramp.types.find(x => x.id === 'inclined_elevator');
  it('runs the slope from floor to floor, its cab level and inside its own width', () => {
    for (const ramp of [{ axis: 'u', z0: 0, z1: 40 }, { axis: 'u', z0: 40, z1: 0 }, { axis: 'v', z0: 0, z1: 40 }, { axis: 'v', z0: 40, z1: 0 }]) for (const up of [false, true]) {
      const rect = ramp.axis === 'u' ? [0, 0, 78, 7] : [0, 0, 7, 78], g = inclinedElevator({ rect, ramp }, t.dims, { ...t.colors, bed: t.color }, up).mesh.geometry; g.computeBoundingBox();
      const { min, max } = g.boundingBox;
      expect([min.x, max.x, -max.z, -min.z].map(x => Math.round(x) + 0)).toEqual([rect[0], rect[2], rect[1], rect[3]]);
      expect(min.y).toBeCloseTo(-t.dims.waist, 1); expect(max.y).toBeLessThan(40 + 14);
    }
  });
});
describe('a glass canopy', () => {
  const t = typology.families.entrance.types.find(x => x.id === 'glass_canopy');
  it('covers the whole bank at its published height and area', () => {
    const k = entrance(t, [0, 0, 20, 34], 'u0', { station: 'X', routes: ['7'], color: '#a0a', colors: {} }), box = new THREE.Box3().setFromObject(k.fine), { min, max } = box;
    expect(max.y).toBeCloseTo(t.dims.top, 0);
    expect(min.x).toBeLessThan(0); expect(max.x).toBeGreaterThan(20); expect(-max.z).toBeLessThan(0); expect(-min.z).toBeGreaterThan(34);
    expect(Math.abs((max.x - min.x) * (max.z - min.z) * 0.9 / t.dims.area - 1)).toBeLessThan(0.1);
  });
});
describe('escalators', () => {
  const t = types.escalator.escalator;
  it.each([5, 7, 13, 22])('%s ft wide: solid from side to side, and level with both floors', w => {
    const { mesh } = escalator({ rect: [0, 0, 60, w], ramp: { axis: 'u', z0: 0, z1: 20 } }, t.dims, t.color);
    for (let v = 0.05; v < w; v += 0.1) expect(cuts(mesh, 30, v)[0], `at ${v.toFixed(2)}`).toBeGreaterThan(8);
    const units = Math.max(1, Math.floor(w / t.dims.unit_w + 1e-6)), mid = w / units / 2; // over the first unit's steps
    expect(cuts(mesh, 59.9, mid)[0]).toBeCloseTo(20, 1); expect(cuts(mesh, 0.1, mid)[0]).toBeCloseTo(0, 1);
  });
});

describe('guard railings', () => {
  it('stand one post at a corner', () => {
    const p = guard(threeSides([0, 0, 20, 6], 'u1'), 0, 3.5).geometry.toNonIndexed().attributes.position, seen = new Set(); let twice = 0;
    for (let i = 0; i < p.count; i += 3) { const k = [0, 1, 2].map(j => [p.getX(i + j), p.getY(i + j), p.getZ(i + j)].map(x => x.toFixed(3)).join()).sort().join('|'); if (seen.has(k)) twice++; seen.add(k); }
    expect(twice).toBe(0);
  });
});

describe('street entrances', () => {
  const run = [0, 0, 6, 40], ramp = { axis: 'v', z0: 0, z1: -17 };
  it.each(Object.values(types.entrance).map(t => [t.id, t]))('%s: a clear way in, and a solid panel across the far end', (_, t) => {
    const open = openingOf(run, ramp, t.dims), L = open[3]; expect(L).toBeLessThan(40); expect(L).toBeGreaterThan(8);
    const { solid } = entrance(t, open, 'v0', { station: 'Test St', routes: ['1'], color: '#c00', globe: t.globe && types.entrance_globe[t.globe] });
    for (let u = 0.3; u < 6; u += 0.3) for (let v = -2; v < L - 0.2; v += 0.4) for (const z of cuts(solid, u, v)) expect(z, `something at ${u.toFixed(1)}, ${v.toFixed(1)}`).toBeGreaterThan(7);
    const look = new THREE.Raycaster(new THREE.Vector3(3, 2, -1), new THREE.Vector3(0, 0, -1)).intersectObject(solid, true); expect(look[0]?.distance).toBeGreaterThan(L - 2);
  });
  it.each(['u0', 'u1', 'v0', 'v1'])('open at %s: the globes stand on the side away from the viewer, clear of the walker', end => {
    const t = types.entrance.green_railing, along = end[0] === 'u', open = along ? [0, 0, 14, 6] : [0, 0, 6, 14];
    const { solid } = entrance(t, open, end, { station: 'Test St', routes: ['1'], color: '#c00', globe: types.entrance_globe.green });
    const p = solid.geometry.attributes.position, c = along ? 'getZ' : 'getX', toward = along ? ISO.z : ISO.x, mid = along ? -3 : 3;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 7.8) expect((p[c](i) - mid) * toward).toBeLessThan(0);
  });
});

describe.each(complexes)('stairs of %s', (id, s) => {
  it('have an entrance round them only where they go down from the street, and a middle rail where they are wide', () => {
    const wrong = [];
    for (const r of s.rooms) if (r.type?.[0] === 'stair') {
      const hi = Math.max(r.ramp.z0, r.ramp.z1), lo = Math.min(r.ramp.z0, r.ramp.z1), t = s.types.stair[r.type[1]];
      if (!!r.around !== (Math.abs(hi) < 1 && lo < -1)) wrong.push(r.id);
      const [u0, v0, u1, v1] = r.run || r.rect, w = r.ramp.axis === 'u' ? v1 - v0 : u1 - u0;
      if (!r.turn && w > t.dims.centre_rail_over && !t.rails.centre) wrong.push(`${r.id}: ${w} ft and no middle rail`);
    }
    expect(wrong).toEqual([]);
  });
});
