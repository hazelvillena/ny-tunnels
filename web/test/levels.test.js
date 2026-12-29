// The lift's levels: every platform is on one, they run top to bottom, and their buttons never overlap.
import { describe, it, expect } from 'vitest';
import { complexes } from './complexes.js';
import { buildNav } from '../src/nav/navmesh.js';
import { column, levelsOf, spread, openAt, spotOn } from '../src/nav/levels.js';

describe.each(complexes)('levels: %s', (id, spec) => {
  const nav = { rooms: buildNav(spec).rooms.filter(r => !r.mate) }, L = levelsOf(spec, nav.rooms);
  it('has the street once and every platform once', () => {
    expect(L.filter(l => l.street)).toHaveLength(1);
    const on = L.flatMap(l => l.rooms.filter(r => r.kind === 'platform').map(r => r.id)), all = nav.rooms.filter(r => r.kind === 'platform').map(r => r.id);
    expect(on.sort()).toEqual(all.sort());
  });
  it('runs top to bottom and names every level', () => {
    expect(L.map(l => l.z)).toEqual(L.map(l => l.z).sort((a, b) => b - a));
    expect(L.filter(l => !l.name)).toEqual([]);
  });
});
it('spreads buttons apart inside the ruler', () => {
  const y = spread([10, 12, 13, 200, 201], 26, 210);
  expect(y.every((v, i) => !i || v - y[i - 1] >= 26 - 1e-9)).toBe(true); expect(y.at(-1)).toBeLessThanOrEqual(210);
});
it('the knife and the cut agree, at every height, up and down', () => {
  for (const zs of [[0, -17, -30, -60], [30, 14, 0], [28, 0, -22]]) {
    const L = zs.map(z => ({ z })), c = column(L, 12, 44); let last = Infinity;
    expect(c.cut(0)).toBe(null); expect(c.edge(null)).toBe(0);
    for (let y = 1; y <= 44 * (L.length - 1); y++) { const z = c.cut(y); expect(z).toBeLessThan(last); last = z; expect(c.edge(z)).toBeCloseTo(y, 6); }
    L.forEach((l, i) => { if (i) expect(c.edge(l.z + 6)).toBeCloseTo(i * 44, 6); expect(c.at(l.z)).toBeCloseTo((i + 0.5) * 44, 6); });
  }
});
it('opens a floor under the one close above it', () => {
  expect(openAt(-29.5, [-19.5], 0.25)).toBe(-19.75);
  expect(openAt(-29.5, [-19.5, -20.5], 0.25)).toBe(-20.75);
  expect(openAt(-50, [-19.5], 0.25)).toBe(-39);
  expect(openAt(-40, [], 0.25)).toBe(-29); // nothing over it: the usual height
});
it('the knife stops at the lowest floor: under a viaduct it never cuts down to the bare street', () => {
  const c = column([{ z: 28 }, { z: 14 }, { z: 0, street: true }], 40, 44);
  expect(c.cut(88)).toBe(20); expect(c.cut(500)).toBe(20);
  expect(column([{ z: 0, street: true }, { z: -17 }, { z: -30 }], 12, 44).cut(500)).toBe(-24);
});
it('finds the nearest floor of a level, in from its edge', () => {
  const rooms = [{ rect: [0, 0, 600, 20] }, { rect: [0, 100, 60, 160] }];
  expect(spotOn(rooms, 900, 5)).toEqual([585, 10]); expect(spotOn(rooms, 20, 400)).toEqual([20, 145]); expect(spotOn(rooms, 300, 12)).toEqual([300, 10]);
});
