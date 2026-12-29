// Rooms that are not a box square to the track: halls of any outline, stairs at any angle, stations on a curve.
import { describe, it, expect } from 'vitest';
import { buildNav } from '../src/nav/navmesh.js';
import { createMover, WALK } from '../src/nav/move.js';
import { findPath, onFloor } from '../src/nav/path.js';
import { ringOf, boundsOf, piecesOf, areaOf, inside } from '../src/core/shape.js';
import { bent, unbend } from '../src/core/bend.js';
import { footZ } from '../src/station/stairs.js';
import { DT } from '../src/core/loop.js';

const src = { class: 'estimated', refs: [] };
// an L-shaped hall under the street, a stair turned 30 degrees into its far arm, a platform below its near arm
const ring = [[0, 0], [100, 0], [100, 40], [40, 40], [40, 140], [0, 140]];
const turned = { id: 'st', kind: 'stair', run: [60, 17, 84, 23], turn: 30, ramp: { axis: 'u', z0: -12, z1: -24 }, src };
turned.rect = boundsOf(ringOf(turned));
const spec = { lines: {}, rooms: [
  { id: 'street', kind: 'street', rect: [-200, -200, 300, 300], z: 0, src },
  { id: 'hall', kind: 'mezzanine', rect: [0, 0, 100, 140], poly: ring, z: -12, src },
  { id: 'mate-st', kind: 'stair', rect: [10, 60, 16, 80], ramp: { axis: 'v', z0: -12, z1: -24 }, mate: true, src },
  { id: 'e0', kind: 'stair', rect: [10, 100, 16, 124], ramp: { axis: 'v', z0: -12, z1: 0 }, entrance: 0, src },
  turned, { id: 'p', kind: 'platform', rect: [50, -100, 110, 200], z: -24, src }] };
const nav = buildNav(spec), room = id => nav.byId.get(id);

describe('a hall of any outline', () => {
  it('is walked inside its outline, not its bounding box', () => {
    expect(nav.contains(room('hall'), 20, 50)).toBe(true);
    expect(nav.contains(room('hall'), 80, 100)).toBe(false);
  });
  it('keeps you out of an opening another station cuts in it, and lets you down it', () => { expect(nav.contains(room('hall'), 13, 70)).toBe(false); expect(nav.portals.get('hall').has('mate-st')).toBe(true); });
  it('goes round its inner corner', () => {
    const from = { u: 20, v: 90, room: 'hall' }, p = findPath(nav, from, { u: 95, v: 10, room: 'hall' });
    expect(p.length).toBeGreaterThan(1);
    let q = from;
    for (const c of p) { for (let k = 0; k <= 20; k++) expect(nav.contains(room('hall'), q.u + (c.u - q.u) * k / 20, q.v + (c.v - q.v) * k / 20)).toBe(true); q = c; }
  });
  it('is looked for piece by piece, every piece on its floor and none on the paper beside it', () => {
    const r = room('hall'), ps = piecesOf(r, 10);
    for (const [a, b, c, d] of ps) for (const [u, v] of [[a, b], [c, b], [c, d], [a, d]]) expect(inside(r, (u * 99 + (a + c) / 2) / 100, (v * 99 + (b + d) / 2) / 100)).toBe(true);
    expect(ps.reduce((n, [a, b, c, d]) => n + (c - a) * (d - b), 0)).toBeGreaterThan(0.8 * areaOf(r));
  });
  it('brings a point beside it onto its floor', () => { const p = onFloor(nav, { u: 60, v: 60, room: 'hall' }); expect(nav.contains(room('hall'), p.u, p.v)).toBe(true); });
});

describe('a stair at any angle', () => {
  it('is entered at its ends and walked down to the platform', () => {
    const from = { u: 13, v: 135, room: 'street' }, p = findPath(nav, from, { u: 100, v: 150, room: 'p' });
    expect(p).not.toBeNull();
    expect(p.map(c => c.room)).toContain('st');
    const m = createMover(nav, from); for (let t = 0; t < 120 && p.length; t += DT) m.along(p, WALK, DT);
    expect([m.state.room, m.state.z]).toEqual(['p', -24]);
  });
  it('is not entered over its side', () => {
    const c = Math.cos(Math.PI / 6), s = Math.sin(Math.PI / 6), m = createMover(nav, { u: 72, v: 20, room: 'st' });
    for (let t = 0; t < 2; t += DT) m.tick({ u: -s, v: c }, DT);
    expect(m.state.room).toBe('st');
  });
  it('climbs along its own run', () => {
    const at = d => footZ(turned, 72 + d * Math.cos(Math.PI / 6), 20 + d * Math.sin(Math.PI / 6));
    expect(at(-11.9)).toBeGreaterThan(-13); expect(at(11.9)).toBeLessThan(-22.5);
  });
});

describe('a station on a curve', () => {
  const R = 600, sp = Array.from({ length: 25 }, (_, i) => { const h = (i - 12) * 25 / R; return [(i - 12) * 25, R - R * Math.cos(h), R * Math.sin(h), h]; });
  it('there and back is exact', () => { for (const [u, v] of [[-200, -700], [30, -290], [0, 0], [-30, 155], [200, 640]]) { const [a, b] = unbend(sp, ...bent(sp, u, v)); expect(a).toBeCloseTo(u, 3); expect(b).toBeCloseTo(v, 3); } });
  it('without a bend nothing moves', () => expect([bent(null, 3, 4), unbend(null, 3, 4)]).toEqual([[3, 4, 0], [3, 4]]));
});
