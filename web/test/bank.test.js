// A line on a bank of earth: filled ground between two retaining walls, open where a station house stands in it.
import './canvas-stub.js';
import { describe, it, expect } from 'vitest';
import { bank } from '../src/station/bank.js';
import { profile, EARTH, SOLID, OPEN } from '../src/station/profile.js';
import { buildNav } from '../src/nav/navmesh.js';
import { buildComplex } from '../src/station/build.js';
import { complexes } from './complexes.js';

const shell = { rect: [-30, -100, 30, 100], floor: 10 }, el = { dims: { wall_t: 2 } };
describe('an embankment', () => {
  it('fills the ground under its deck, end to end', () => expect(bank(shell, [[-400, 400]], el, []))
    .toEqual({ u: [-30, 30], top: 8.5, wall: 2, runs: [[-400, 400]] }));
  it('opens round a room under the tracks', () => {
    expect(bank(shell, [[-400, 400]], el, [{ kind: 'mezzanine', rect: [-20, -10, 20, 10], z: 0 }]).runs).toEqual([[-400, -12], [12, 400]]);
    expect(bank(shell, [[-400, 400]], el, [{ kind: 'mezzanine', rect: [40, -10, 60, 10], z: 0 }]).runs).toEqual([[-400, 400]]); // beside it
  });
  const on = complexes.filter(([, spec]) => Object.values(spec.lines).some(l => l.el === 'embankment'));
  it('is what the Brighton stops stand on', () => expect(on.map(([id]) => id)).toEqual(expect.arrayContaining(['avenue-j-q', 'neck-rd-q'])));
  it.each(on)('%s is cut as earth between walls', (_, spec) => {
    const s = spec.shells.find(s => spec.lines[s.line].el === 'embankment'), v = s.rect[3] - 3, p = profile(spec, buildNav(spec), 'v', v, [s.rect[0] - 60, s.rect[2] + 60], -40), z = (s.floor - 1.5) / 2;
    expect(p.kindAt((s.rect[0] + s.rect[2]) / 2 + 0.3, z)).toBe(EARTH);
    expect(p.kindAt(s.rect[0] + 1, z)).toBe(SOLID);
    expect(buildNav(spec).locate((s.rect[0] + s.rect[2]) / 2, v, 0)?.kind).not.toBe('street'); // nobody walks through it
  });
});
const cuts = complexes.filter(([, s]) => Object.values(s.lines).some(l => l.el === 'open_cut'));
it.each(cuts)('%s is cut open to the sky, between walls that reach the street', (_, spec) => {
  const s = spec.shells.find(s => spec.lines[s.line].el === 'open_cut'), over = spec.rooms.filter(r => r.z > s.ceil || r.ramp), n = spec.frame.bend ? null : [0.3, 0.5, 0.7, 0.1, 0.9].map(k => s.rect[1] + k * (s.rect[3] - s.rect[1])).find(v => !over.some(r => v > r.rect[1] - 2 && v < r.rect[3] + 2));
  if (n == null) return; // built over from end to end, or on a curve
  const p = profile(spec, buildNav(spec), 'v', n, [s.rect[0] - 60, s.rect[2] + 60], -40);
  expect(p.kindAt((s.rect[0] + s.rect[2]) / 2 + 0.3, -0.3)).toBe(OPEN);
  expect(p.kindAt(s.rect[0] - 0.5, -0.3)).toBe(SOLID);
});
it.each(complexes.filter(([, s]) => Object.values(s.lines).some(l => l.el)))('%s: no roof columns between tracks in the open', (_, spec) => {
  const { root } = buildComplex(spec, buildNav(spec)), open = spec.shells.filter(s => spec.lines[s.line].el), hits = [];
  root.traverse(o => { if (o.userData.info?.t === 'Track-level steel column') hits.push(o); });
  expect(hits.length).toBeLessThanOrEqual(spec.shells.length - open.length);
});
