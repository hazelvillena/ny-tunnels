import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildNav } from '../src/nav/navmesh.js';
import { createMover, WALK } from '../src/nav/move.js';
import { findPath, byStair } from '../src/nav/path.js';
import { complexes } from './complexes.js';
import { createFog } from '../src/nav/fog.js';
import { validateSpec } from '../src/data/spec.js';
import { createLoop, DT } from '../src/core/loop.js';
import { screenToFrame } from '../src/core/input.js';

const spec = JSON.parse(readFileSync(new URL('../public/data/complexes/fulton.json', import.meta.url)));
const nav = buildNav(spec);
const run = (m, intent, secs) => { for (let t = 0; t < secs; t += DT) m.tick(intent, DT); return m.state; };
const walk = (m, p, secs = 300) => { for (let t = 0; t < secs && p.length; t += DT) m.along(p, WALK, DT); };

describe('spec', () => {
  it('Fulton spec is valid', () => expect(validateSpec(spec)).toEqual([]));
  it('names a missing room in the error', () => {
    const bad = { ...spec, entrances: [{ id: 'x', room: 'nope' }] };
    expect(validateSpec(bad).join()).toContain('nope');
  });
  it('rejects a room without provenance', () => {
    const bad = { ...spec, rooms: [...spec.rooms, { id: 'q', rect: [0, 0, 1, 1], z: 0 }] };
    expect(validateSpec(bad).join()).toContain('q has no provenance');
  });
});

describe('loop', () => {
  it('runs two 60 Hz ticks for a 30 Hz frame', () => {
    let n = 0, r = 0;
    const l = createLoop({ update: () => n++, render: () => r++ });
    l.step(1 / 30 + 1e-9);
    expect(n).toBe(2); expect(r).toBe(1);
  });
  it('caps catch-up after a long pause', () => {
    let n = 0;
    createLoop({ update: () => n++, render: () => {} }).step(10);
    expect(n).toBe(5);
  });
});

describe('movement', () => {
  it('diagonal is not faster than straight', () => {
    const a = createMover(nav, { u: 400, v: 200, room: 'conc' });
    const b = createMover(nav, { u: 400, v: 200, room: 'conc' });
    run(a, { u: 1, v: 0 }, 1); run(b, { u: 1, v: 1 }, 1);
    const da = Math.hypot(a.state.u - 400, a.state.v - 200), db = Math.hypot(b.state.u - 400, b.state.v - 200);
    expect(Math.abs(da - db)).toBeLessThan(0.05);
    expect(da).toBeLessThanOrEqual(WALK);
  });
  it('slides along the platform edge instead of falling onto the track', () => {
    const m = createMover(nav, { u: 20, v: 0, room: 'lex-nb' });
    run(m, { u: -1, v: 1 }, 2);
    expect(m.state.room).toBe('lex-nb');
    expect(m.state.u).toBeGreaterThanOrEqual(13);
    expect(m.state.v).toBeGreaterThan(5);
    expect(m.state.z).toBe(-16);
  });
  it('a stair takes you down a level', () => {
    const m = createMover(nav, { u: 875, v: 300, room: '23-mn' });
    run(m, { u: 0, v: -1 }, 12);
    expect(m.state.room).toBe('23-p');
    expect(m.state.z).toBe(-37);
  });
  it('cannot step off a stair sideways mid-flight', () => {
    const m = createMover(nav, { u: 875, v: 258, room: '23-sn' });
    run(m, { u: 1, v: 0 }, 2);
    expect(m.state.room).toBe('23-sn');
  });
});

describe('path + fog', () => {
  it('finds a way from the 4 5 to the A C platform', () => {
    const from = { u: 20, v: 100, room: 'lex-nb' }, to = { u: 400, v: 200, room: 'ac-p' };
    const p = findPath(nav, from, to);
    expect(p).not.toBeNull();
    const m = createMover(nav, from);
    walk(m, p);
    expect(m.state.room).toBe('ac-p');
  });
  for (const [to, u, v] of [['path-c', -1050, 300], ['wtc1-nb', -888, 0], ['e-p', -476, 700], ['ac2-p', -428, 1200], ['pp-p', -200, 942]]) {
    it(`walks from the 4 5 through the Dey St passage to ${to}`, () => {
      const from = { u: 20, v: 100, room: 'lex-nb' };
      const p = findPath(nav, from, { u, v, room: to });
      expect(p).not.toBeNull();
      const m = createMover(nav, from);
      walk(m, p);
      expect(m.state.room).toBe(to);
    });
  }
  it('goes round the lip of a stair opening, not along it', () => {
    const src = { class: 'estimated', refs: [] }, n = buildNav({ rooms: [{ id: 'a', kind: 'mezzanine', rect: [0, 0, 60, 60], z: 0, src }, { id: 'p', kind: 'platform', rect: [0, -40, 60, 60], z: -10, src }, { id: 's', kind: 'stair', rect: [20, 20, 28, 40], ramp: { axis: 'v', z0: -10, z1: 0 }, src }] });
    let q = { u: 10, v: 40, room: 'a' };
    for (const c of findPath(n, q, { u: 50, v: 40, room: 'a' })) { for (let k = 1; k < 8; k++) expect(n.contains(n.byId.get('a'), q.u + (c.u - q.u) * k / 8, q.v + (c.v - q.v) * k / 8)).toBe(true); q = c; }
  });
  it('walks from the street down the Broadway stair to the 4 5', () => {
    const from = { u: -46, v: 262, room: 'street' }, to = { u: -18, v: 150, room: 'lex-sb' };
    const p = findPath(nav, from, to);
    const m = createMover(nav, from);
    walk(m, p);
    expect(m.state.room).toBe('lex-sb');
  });
  it('glimpses rooms next to known ones', () => {
    const mem = new Map(), store = { getItem: k => mem.get(k), setItem: (k, v) => mem.set(k, v) };
    const f = createFog(nav, store);
    f.visit('conc');
    expect(f.state('conc')).toBe('known');
    expect(f.state('ac-st-w')).toBe('glimpsed');
    expect(f.state('ac-p')).toBe('unknown');
    expect(createFog(nav, store).state('conc')).toBe('known');
  });
});

// a click has to get you there: from the street to every platform and back, in every drawing, on the floor all the way.
// (Walks steered through the middle of each opening used to catch on stair openings in 42 of 100.)
describe('every platform can be walked to', () => {
  // platforms their layout gives no stair yet
  const CLOSED = { fulton: ['rw-sb'] };
  it.each(complexes)('%s', (id, s) => {
    const n = buildNav(s), at = r => ({ u: (r.rect[0] + r.rect[2]) / 2, v: (r.rect[1] + r.rect[3]) / 2, room: r.id });
    const platforms = n.rooms.filter(r => r.kind === 'platform' && !r.closed && !CLOSED[id]?.includes(r.id)), street = n.rooms.find(r => r.kind === 'street');
    // a hub's station with no entrance of its own is reached through its neighbours: walk it from its first platform
    const own = platforms.some(r => findPath(n, at(r), { ...s.view.start, room: street.id })), from = own ? { u: s.view.start.u, v: s.view.start.v, room: s.view.start.room } : at(platforms[0]);
    for (const r of platforms) for (const [a, b] of [[from, at(r)], [at(r), from]]) {
      const p = findPath(n, a, b);
      expect(p, `${a.room} to ${b.room}`).not.toBeNull();
      let q = a;
      for (const c of p) {
        const room = n.byId.get(c.room);
        for (let k = 1; k < 8; k++) expect(n.contains(room, q.u + (c.u - q.u) * k / 8, q.v + (c.v - q.v) * k / 8) || q === a || Math.hypot(c.u - q.u, c.v - q.v) < 1.1, `${a.room} to ${b.room}, in ${c.room}`).toBe(true);
        q = c;
      }
    }
  });
});

describe('teleport', () => {
  it('lands at the stair nearest the spot, and takes it', () => {
    const { from, path } = byStair(nav, { u: -18, v: 150, room: 'lex-sb' });
    expect(nav.byId.get(from.room).ramp).toBeUndefined();
    expect(nav.byId.get(path[0].room).ramp).toBeDefined();
    const m = createMover(nav, from); walk(m, path, 60);
    expect(m.state.room).toBe('lex-sb');
  });
});

describe('input', () => {
  it('maps screen up to the given frame direction', () => {
    const d = screenToFrame({ x: 0, y: 1 }, [1, 0], [0, 1]);
    expect(d).toEqual({ u: 0, v: 1 });
    const diag = screenToFrame({ x: 1, y: 1 }, [1, 0], [0, 1]);
    expect(Math.hypot(diag.u, diag.v)).toBeCloseTo(1);
  });
});

import { stairPlan, footZ } from '../src/station/stairs.js';
describe('NYC stairs', () => {
  it('a 22 ft street stair is 38 risers in 3 flights', () => {
    const p = stairPlan(-22, 60);
    expect(p.risers).toBe(38);
    expect(p.flights).toBe(3);
    expect(p.length).toBeCloseTo(38 * 11 / 12 + 2 * 5, 5);
    expect(p.fit).toBe(1);
  });
  it('squeezes to fit a short run and says so', () => expect(stairPlan(-22, 30).fit).toBeLessThan(1));
});
describe('feet', () => {
  const r = { kind: 'stair', rect: [0, 0, 6, 34.8], ramp: { axis: 'v', z0: -22, z1: 0 } };
  it('stand on the stair’s treads, floor to floor', () => {
    expect(footZ(r, 3, 0) + 22).toBeLessThan(0.6); expect(footZ(r, 3, 34.8)).toBeCloseTo(0);
    const zs = [...Array(200)].map((_, i) => footZ(r, 3, i / 199 * 34.8));
    expect(zs.every((z, i) => !i || z >= zs[i - 1])).toBe(true);
    expect(new Set(zs.map(z => z.toFixed(3))).size).toBeGreaterThan(30);
  });
});

describe('an elevator', () => {
  const src = { class: 'estimated', refs: [] }, flat = (id, kind, rect, z) => ({ id, kind, rect, z, src });
  const rooms = [flat('street', 'street', [-50, -50, 90, 90], 0), flat('house', 'mezzanine', [0, 0, 40, 40], 0), flat('low', 'mezzanine', [0, 0, 40, 40], -190)];
  const n = buildNav({ rooms, equipment: [{ code: 'EL1', kind: 'elevator', u: 20, v: 20, z0: -190, z1: 0, stops: [-190, 0] }] });
  const from = { u: -20, v: -20, room: 'street' }, to = { u: 35, v: 35, room: 'low' };
  it('takes a walker from the street to the floor it goes to, and back', () => {
    for (const [a, b] of [[from, to], [to, from]]) { const m = createMover(n, a); walk(m, findPath(n, a, b), 60); expect(m.state.room).toBe(b.room); expect(m.state.z).toBe(n.byId.get(b.room).z); }
  });
  it('is ridden, not jumped, and finishes its ride if you steer away', () => {
    const m = createMover(n, { u: 20, v: 20, room: 'house' }), p = findPath(n, m.state, to), seen = [];
    for (let t = 0; t < 2; t += DT) { m.along(p, WALK, DT); seen.push(m.state.z); }
    for (let i = 1; i < seen.length; i++) expect(Math.abs(seen[i] - seen[i - 1])).toBeLessThan(2);
    expect(m.state.z).toBeGreaterThan(-190);
    run(m, { u: 1, v: 0 }, 30); expect(m.state).toMatchObject({ room: 'low', z: -190 }); expect(m.state.u).toBeGreaterThan(30);
  });
  it('is for a climb too high for a stair beside it', () => {
    const deep = z => buildNav({ rooms: [flat('street', 'street', [-50, -50, 90, 90], 0), flat('low', 'mezzanine', [0, 0, 40, 40 + z * -2], z), { id: 'st', kind: 'stair', rect: [30, 0, 36, z * -2], ramp: { axis: 'v', z0: 0, z1: z }, src }], equipment: [{ kind: 'elevator', u: 5, v: 5, stops: [z, 0] }] });
    const goes = z => findPath(deep(z), { u: 33, v: -10, room: 'street' }, { u: 10, v: 10, room: 'low' }).some(p => p.room === 'st');
    expect([goes(-13), goes(-180)]).toEqual([true, false]);
  });
});

describe('a row of turnstiles', () => {
  const src = { class: 'estimated', refs: [] };
  const hall = { id: 'hall', kind: 'mezzanine', rect: [0, 0, 40, 40], z: 0, src, fare: [{ axis: 'u', at: 20, from: 1, devices: [['turnstile', 3]], rail: [[0, 1], [10.6, 40]], through: 5.8 }] };
  const line = buildNav({ rooms: [hall] });
  it('is walked through at its turnstiles, never through its railing', () => {
    const pts = [{ u: 35, v: 5 }, ...findPath(line, { u: 35, v: 5, room: 'hall' }, { u: 35, v: 35, room: 'hall' })];
    expect(pts.length).toBeGreaterThan(2);
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]]; if ((a.v < 20) === (b.v < 20)) continue;
      const u = a.u + (b.u - a.u) * (20 - a.v) / (b.v - a.v); expect(u).toBeGreaterThan(1); expect(u).toBeLessThan(10.6);
    }
  });
  it('stops a walker at its railing', () => {
    const m = createMover(line, { u: 35, v: 5, room: 'hall' }), n = createMover(line, { u: 5, v: 5, room: 'hall' });
    run(m, { u: 0, v: 1 }, 6); expect(m.state.v).toBeLessThan(20);
    run(n, { u: 0, v: 1 }, 6); expect(n.state.v).toBeGreaterThan(30);
  });
});
