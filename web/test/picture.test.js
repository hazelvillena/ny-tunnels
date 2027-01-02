// The checks of evals/picture.js: a sound picture passes, and each fault planted in it is seen.
import { describe, it, expect } from 'vitest';
import { pictureFaults } from '../evals/picture.js';
import { wideGate } from '../tools/frame.mjs';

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
  it('sees a train cut open, and lets one end at its joint', () => { const open = b => pictureFaults({ rooms, people: [], piece, cars: [{ id: 't1', a: 90, b, edge: 150 }] }).map(f => f[1]); expect(open(165)).toEqual(['a train cut open']); expect(open(146)).toEqual([]); });
  it.each([
    ['a slice of a car', { cars: [{ id: 't1', a: 144, b: 195, edge: 150, back: 5 }] }], ['a slice of a car', { cars: [{ id: 't1', a: -30, b: 12, edge: 150, back: 5 }] }], ['an elevator with no sidewalk', { lifts: [{ id: 'e1', ground: false }] }],
    ['a train shaved along its side', { cars: [{ id: 't1', a: 20, b: 71, edge: 150, back: 5, side: [61, 70], cut: [-5, 70] }] }],
    ['in a wheelchair where no elevator goes', { people: [{ ...ann, seated: true }], reach: [-15] }], ['a street stair with no handrail', { flights: [{ id: 'e1', rail: false }] }],
    ['a street stair with its top cut off', { rooms: [...rooms, { id: 'e', rect: [-12, 60, 20, 66], ramp: { axis: 'u', z0: 0, z1: -15 } }] }], ['standing off the sidewalk', { astray: ['support at 5,5'] }],
    ['a doorway with no stair behind it', { open: ['e0'] }], ['a floor edge with no face', { bare: ['mz 2'] }], ['a stair left out of its opening', { left: [{ id: 's', rect: [10, 130, 16, 145], ramp: { z0: -45, z1: -30 } }] }],     ['a stair cut in half', { rooms: [...rooms, { id: 's', rect: [10, 130, 16, 170], ramp: { z0: -45, z1: -30 } }] }], ['filled 70%', { ink: [0.15, 0.2, 0.85, 0.8] }], ['off its middle', { ink: [0.01, 0.1, 0.91, 0.9] }], ['apart from the rest', { shapes: [[40, 0.95, 0.3], [9000, 0.1, 0.1]] }],
  ])('sees %s', (say, fault) => expect(pictureFaults({ rooms, people: [], piece, ...fault }).map(f => f[1])).toEqual([say]));
  it('passes a car whole at the back, an elevator on its sidewalk, a stair whole, a frame well filled', () => expect(pictureFaults({ rooms: [...rooms, { id: 's', rect: [10, 90, 16, 130], ramp: { z0: -45, z1: -30 } }, { id: 'e', rect: [-3, 60, 20, 66], ramp: { axis: 'u', z0: 0, z1: -15 } }], people: [], piece, cars: [{ id: 't1', a: 8, b: 59, edge: 150, back: 5 }], lifts: [{ id: 'e1', ground: true }], ink: [0.04, 0.05, 0.96, 0.95], shapes: [[9000, 0.1, 0.1]] })).toEqual([]));
  it('lets a rider in a wheelchair go to the wide gate, and a rider of one floor show on another', () => expect(see({ ...bo, u: 25, seated: true }, { ...ann, id: 'bo' })).toEqual([]));
});
