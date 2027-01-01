// The checks of evals/picture.js: a sound picture passes, and each fault planted in it is seen.
import { describe, it, expect } from 'vitest';
import { pictureFaults } from '../evals/picture.js';

const rooms = [{ id: 'p', kind: 'platform', z: -30, rect: [0, 0, 30, 200], edge: ['u0', 'u1'] },
  { id: 'hall', kind: 'mezzanine', z: -15, rect: [0, 0, 60, 80], fare: [{ axis: 'u', at: 40, from: 10, devices: [['turnstile', 4], ['wide_gate', 2]] }] }];
const ann = { id: 'ann', u: 15, v: 100, z: -30 }, bo = { id: 'bo', u: 12, v: 30, z: -15 }, piece = [-5, 5, 70, 150], see = (...people) => pictureFaults({ rooms, people, piece }).map(f => f[1]);

describe('a composed picture', () => {
  it('passes when everybody stands well', () => expect(see(ann, bo)).toEqual([]));
  it.each([
    ['on one floor twice', ann, { ...ann, v: 60 }],
    ['over the yellow edge', { ...ann, u: 2 }],
    ['in the way to the wide gate', { ...bo, u: 25 }],
    ['sliced by the cut', { ...ann, v: 149.5 }],
  ])('sees somebody %s', (say, ...people) => expect(see(...people)).toEqual([say]));
  it('sees a train cut open, and lets one end at its joint', () => { const open = b => pictureFaults({ rooms, people: [], piece, cars: [{ id: 't1', a: 90, b, edge: 150 }] }).map(f => f[1]); expect(open(165)).toEqual(['a train cut open']); expect(open(146)).toEqual([]); });
  it('lets a rider in a wheelchair go to the wide gate, and a rider of one floor show on another', () => expect(see({ ...bo, u: 25, seated: true }, { ...ann, id: 'bo' })).toEqual([]));
});
