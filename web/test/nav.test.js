import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildNav } from '../src/nav/navmesh.js';
import { createMover, WALK } from '../src/nav/move.js';
import { findPath, steer } from '../src/nav/path.js';
import { createFog } from '../src/nav/fog.js';
import { validateSpec } from '../src/data/spec.js';
import { createLoop, DT } from '../src/core/loop.js';
import { screenToFrame } from '../src/core/input.js';

const spec = JSON.parse(readFileSync(new URL('../public/data/complexes/fulton.json', import.meta.url)));
const nav = buildNav(spec);
const run = (m, intent, secs) => { for (let t = 0; t < secs; t += DT) m.tick(intent, DT); return m.state; };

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
    for (let i = 0; i < 60 * 120 && p.length; i++) m.tick(steer(p, m.state), DT);
    expect(m.state.room).toBe('ac-p');
  });
  for (const [to, u, v] of [['path-c', -1050, 300], ['wtc1-nb', -888, 0], ['e-p', -476, 700], ['ac2-p', -428, 1200], ['pp-p', -200, 942]]) {
    it(`walks from the 4 5 through the Dey St passage to ${to}`, () => {
      const from = { u: 20, v: 100, room: 'lex-nb' };
      const p = findPath(nav, from, { u, v, room: to });
      expect(p).not.toBeNull();
      const m = createMover(nav, from);
      for (let i = 0; i < 60 * 300 && p.length; i++) m.tick(steer(p, m.state), DT);
      expect(m.state.room).toBe(to);
    });
  }
  it('walks from the street down the Broadway stair to the 4 5', () => {
    const from = { u: -46, v: 262, room: 'street' }, to = { u: -18, v: 150, room: 'lex-sb' };
    const p = findPath(nav, from, to);
    const m = createMover(nav, from);
    for (let i = 0; i < 60 * 60 && p.length; i++) m.tick(steer(p, m.state), DT);
    expect(m.state.room).toBe('lex-sb');
  });
  it('every room is reachable from the street', () => {
    const seen = new Set(['street']), q = ['street'];
    while (q.length) for (const b of nav.portals.get(q.shift()).keys()) if (!seen.has(b)) { seen.add(b); q.push(b); }
    const missing = nav.rooms.map(r => r.id).filter(id => !seen.has(id));
    expect(missing).toEqual(['rw-sb']);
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

describe('input', () => {
  it('maps screen up to the given frame direction', () => {
    const d = screenToFrame({ x: 0, y: 1 }, [1, 0], [0, 1]);
    expect(d).toEqual({ u: 0, v: 1 });
    const diag = screenToFrame({ x: 1, y: 1 }, [1, 0], [0, 1]);
    expect(Math.hypot(diag.u, diag.v)).toBeCloseTo(1);
  });
});

import { stairPlan } from '../src/station/stairs.js';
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
