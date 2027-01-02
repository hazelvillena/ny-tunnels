// The checks of evals/picture.js: a sound picture passes, and each fault planted in it is seen.
import { describe, it, expect } from 'vitest';
import { pictureFaults } from '../evals/picture.js';
import { wideGate, cabinets, fullest } from '../tools/frame.mjs';
import './canvas-stub.js';
import { fareArray } from '../src/kit/fittings.js';
import { buildNav } from '../src/nav/navmesh.js';
import { buildComplex } from '../src/station/build.js';
import { complexes } from './complexes.js';

const rooms = [{ id: 'p', kind: 'platform', z: -30, rect: [0, 0, 30, 200], edge: ['u0', 'u1'] },
  { id: 'hall', kind: 'mezzanine', z: -15, rect: [0, 0, 60, 80], fare: [{ axis: 'u', at: 40, from: 10, devices: [['turnstile', 4], ['wide_gate', 2]] }] }];
const ann = { id: 'ann', u: 15, v: 100, z: -30 }, bo = { id: 'bo', u: 12, v: 30, z: -15 }, piece = [-5, 5, 70, 150], see = (...people) => pictureFaults({ rooms, people, piece }).map(f => f[1]);

describe('a composed picture', () => {
  it('passes when everybody stands well', () => expect(see(ann, bo)).toEqual([]));
  it.each([
    ['on one floor twice', ann, { ...ann, v: 60 }],
    ['over the yellow edge', { ...ann, u: 2 }],
    ['in the way to the wide gate', { ...bo, u: 25 }, ann],
    ['off every floor', { ...ann, u: 34 }, { ...ann, id: 'cat' }],
    ['sliced by the cut', { ...ann, v: 149.5 }],
  ])('sees somebody %s', (say, ...people) => expect(see(...people)).toEqual([say]));
  it('sees a platform with nobody on it', () => expect(see(bo)).toEqual(['with nobody on it']));
  it("sees a passer-by in a tree's pit, an empty street, and lets the street run past the cut", () => { const on = (...people) => pictureFaults({ rooms, piece, pits: [[20, 200]], people: [{ ...ann, v: 50 }, ...people] }).map(f => f[1]), cy = { ...ann, id: 'cy', z: 0, outside: true }; expect(on({ ...cy, u: 21, v: 199 })).toEqual(["in a tree's pit"]); expect(on()).toEqual(['with nobody on it']); expect(on({ ...cy, u: 30, v: 200 })).toEqual([]); });
  it('sees a row of gates whose wide gate is cut off, and moves it into the picture, out from behind a shaft', () => {
    const cut = [-5, 5, 24, 150], types = { turnstile: { dims: { pitch: 2.9, w: 0.9 } }, emergency_gate: { dims: { w: 4 } } }, hall = { ...rooms[1], fare: [{ axis: 'u', at: 40, from: 0, devices: [['turnstile', 9], ['emergency_gate', 1]] }] }, faults = rs => pictureFaults({ rooms: [rooms[0], ...rs], people: [], piece: cut }).map(f => f[1]), shaft = { kind: 'elevator', u: 27, v: 33, stops: [-15] };
    expect(faults([hall])).toEqual(['a row of gates with no wide gate in sight']);
    const moved = wideGate([hall], [], types, cut, [1, -1]); expect(moved[0].fare[0].devices).toEqual([['turnstile', 6], ['emergency_gate', 1], ['turnstile', 3]]); expect(faults(moved)).toEqual([]);
    expect(wideGate([hall], [shaft], types, cut, [1, -1])[0].fare[0].devices[0]).toEqual(['emergency_gate', 1]); });
  it('knows where each turnstile is built', () => { const T = { dims: { len: 3, w: 0.9, h: 3.1, pitch: 2.9 }, look: 'turnstile' }, G = { dims: { w: 4, h: 3.4 }, look: 'egate' }, rows = [[['turnstile', 3], ['emergency_gate', 1], ['turnstile', 2]], [['emergency_gate', 1], ['turnstile', 2]]];
    for (const devices of rows) { const built = [fareArray('u', 0, 5, devices.flatMap(([id, n]) => Array(n).fill(id === 'turnstile' ? T : G)), 0)].flat(), pos = (built[0].mesh || built[0]).geometry.attributes.position, back = new Set(); for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getZ(i) + 1.5) < 0.001 && pos.getY(i) < 0.01) back.add(+pos.getX(i).toFixed(2));
      expect([...back].sort((a, b) => a - b)).toEqual(cabinets({ from: 5, devices }, { turnstile: T, emergency_gate: G }).flat().map(x => +x.toFixed(2))); } });
  it('slides a row until the cut passes between two turnstiles', () => { const types = { turnstile: { dims: { pitch: 2.9, w: 0.9 } }, emergency_gate: { dims: { w: 4 } } }, at = 42.8, hall = { ...rooms[1], fare: [{ axis: 'u', at: 40, from: -9.5, devices: [['turnstile', 25], ['emergency_gate', 1]] }] }, [{ fare: [f] }] = wideGate([hall], [], types, [-62, 5, at, 150], [1, 1]);
    expect(Math.abs(f.from + 9.5)).toBeLessThan(1); expect(cabinets(f, types).some(([a, b]) => a < at && b > at)).toBe(false); expect(cabinets({ ...f, from: -9.5 }, types).some(([a, b]) => a < at && b > at)).toBe(true); });
  it('sees a train cut open, and lets one end at its joint', () => { const open = b => pictureFaults({ rooms, people: [], piece, cars: [{ id: 't1', a: 90, b, edge: 150 }] }).map(f => f[1]); expect(open(165)).toEqual(['a train cut open']); expect(open(146)).toEqual([]); });
  it.each([
    ['a slice of a car', { cars: [{ id: 't1', a: 144, b: 195, edge: 150, back: 5 }] }], ['a slice of a car', { cars: [{ id: 't1', a: -30, b: 12, edge: 150, back: 5 }] }], ['an elevator with no sidewalk', { lifts: [{ id: 'e1', ground: false }] }], ["before an elevator's doors on the street", { lifts: [{ id: 'e1', ground: true, step: [20, 50, 30, 60] }], people: [ann, { ...ann, id: 'cy', z: 0, outside: true, u: 25, v: 55 }] }],
    ['a train shaved along its side', { cars: [{ id: 't1', a: 20, b: 71, edge: 150, back: 5, side: [61, 70], cut: [-5, 70] }] }],
    ['in a wheelchair where no elevator goes', { people: [{ ...ann, seated: true }], reach: [-15] }], ['a street stair with no handrail', { flights: [{ id: 'e1', rail: false }] }],
    ['a street stair with its top cut off', { rooms: [...rooms, { id: 'e', rect: [-12, 60, 20, 66], ramp: { axis: 'u', z0: 0, z1: -15 } }] }], ['a turnstile cut open', { sliced: ['hall'] }], ['standing off the sidewalk', { astray: ['support at 5,5'] }],
    ['cut off at the sidewalk', { cut: 1 }], ['a face with no floor behind it', { loose: ['battery'] }], ['a doorway with no stair behind it', { open: ['e0'] }], ['a floor edge with no face', { bare: ['mz 2'] }], ['a stair left out of its opening', { left: [{ id: 's', rect: [10, 130, 16, 145], ramp: { z0: -45, z1: -30 } }] }],     ['a stair cut in half', { rooms: [...rooms, { id: 's', rect: [10, 130, 16, 170], ramp: { z0: -45, z1: -30 } }] }], ['filled 70%', { ink: [0.15, 0.2, 0.85, 0.8] }], ['off its middle', { ink: [0.01, 0.1, 0.91, 0.9] }], ['apart from the rest', { shapes: [[40, 0.95, 0.3], [9000, 0.1, 0.1]] }],
  ])('sees %s', (say, fault) => expect(pictureFaults({ rooms, people: [], piece, ...fault }).map(f => f[1])).toEqual([say]));
  it('passes a car whole at the back, an elevator on its sidewalk, a stair whole, a frame well filled', () => expect(pictureFaults({ rooms: [...rooms, { id: 's', rect: [10, 90, 16, 130], ramp: { z0: -45, z1: -30 } }, { id: 'e', rect: [-3, 60, 20, 66], ramp: { axis: 'u', z0: 0, z1: -15 } }], people: [], piece, cars: [{ id: 't1', a: 8, b: 59, edge: 150, back: 5 }], lifts: [{ id: 'e1', ground: true }], ink: [0.04, 0.05, 0.96, 0.95], shapes: [[9000, 0.1, 0.1]] })).toEqual([]));
  it('lets a rider in a wheelchair go to the wide gate, and a rider of one floor show on another', () => expect(see({ ...bo, u: 25, seated: true }, { ...ann, id: 'bo' })).toEqual([]));
});

it('a picture that leaves a column out moves no booth or machine into its place', () => {
  const spec = structuredClone(complexes.find(([id]) => id === 'crown-hts-utica-av-34')[1]), [u0, v0, u1, v1] = spec.rooms.find(r => r.kind === 'street').rect;
  const names = new Set(Object.values(spec.types.amenity).filter(t => /booth|vending/.test(t.id)).map(t => t.name));
  const stands = picture => { const at = []; buildComplex({ ...spec, picture }, buildNav(spec)).root.traverse(o => { if (names.has(o.userData.info?.t)) { o.geometry?.computeBoundingBox(); at.push([...o.position.toArray(), ...(o.geometry?.boundingBox.min.toArray() || [])].map(n => +n.toFixed(1)).join()); } }); return at.sort(); };
  const app = stands(); expect(app.length).toBeGreaterThan(0);
  expect(stands({ eye: [1, -1], piece: [u0, v0, u1, v1], ways: spec.rooms.map(r => r.id) })).toEqual(app);
});
it('a street elevator beside a stair shares its sidewalk, with people on it and none before its doors', () => {
  const spec = structuredClone(complexes.find(([id]) => id === 'bowling-green-45')[1]), walks = new Set(), out = [], steps = [];
  buildComplex({ ...spec, picture: { eye: [-1, 1], piece: [-12, -82.5, 186, 39.5], ways: ['sS2', 'sES345'] } }, buildNav(spec)).root.traverse(o => { if (o.userData.ground === 'walk') walks.add(o); if (o.userData.outside) out.push([o.position.x, -o.position.z]); if (o.userData.lift?.step) steps.push(o.userData.lift.step); });
  expect(walks.size).toBe(1); expect(steps).toHaveLength(1); expect(out.length).toBeGreaterThan(1);
  for (const [u, v] of out) for (const [a, b, c, d] of steps) expect(u > a && u < c && v > b && v < d).toBe(false);
});
it('moves a picture to where the station fills it, keeping what it was aimed at in sight', () => {
  const H = 40, W = 56, ink = f => Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => +f(x, y)));
  expect(fullest(ink(() => false))).toEqual([0, 0]); expect(fullest(ink(() => true))).toEqual([0, 0]); // nothing to gain: it stays
  const [dx, dy] = fullest(ink((x, y) => x > 30 && y < 18)); expect(dx).toBeGreaterThan(5); expect(dy).toBeLessThan(-4); // all of it up and to the right
  expect(Math.abs(dx)).toBeLessThan(W / 4); expect(Math.abs(dy)).toBeLessThan(H / 4);
});
