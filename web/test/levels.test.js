// The lift's levels: every platform is on one, they run top to bottom, and their buttons never overlap.
import { describe, it, expect } from 'vitest';
import { complexes } from './complexes.js';
import { buildNav } from '../src/nav/navmesh.js';
import { levelsOf, spread, openAt } from '../src/nav/levels.js';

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
it('opens a floor under the one close above it', () => {
  expect(openAt(-29.5, [-19.5], 0.25)).toBe(-19.75);
  expect(openAt(-29.5, [-19.5, -20.5], 0.25)).toBe(-20.75);
  expect(openAt(-50, [-19.5], 0.25)).toBe(-39);
  expect(openAt(-40, [], 0.25)).toBe(-29); // nothing over it: the usual height
});
