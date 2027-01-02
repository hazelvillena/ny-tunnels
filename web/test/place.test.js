import { describe, it, expect } from 'vitest';
import { columnGrid, fareInBay, inBays, clearShift, overlap, hang, doorRun } from '../src/station/place.js';

// the 4 5 downtown platform: 525 ft along v, columns 15 ft apart on its track edge
const lexSb = { rect: [-24, -290, -13, 235], edge: ['u1'], holes: [] };

describe('placement', () => {
  const grid = columnGrid(lexSb, 15);
  it('columns sit mid-bay from the platform end, back from the edge', () => {
    expect(grid.pts[0]).toEqual([-17.5, -282.5]);
    expect(grid.pts.every(([, v]) => (v + 282.5) % 15 === 0)).toBe(true);
  });
  it('a fare line across the platform moves to the nearest bay centre, 7.5 ft from columns', () => {
    const fc = fareInBay({ axis: 'u', at: 200 }, grid);
    expect(fc.at).toBe(205);
    expect(fc.moved).toBe(true);
    expect(Math.min(...grid.pts.map(([, v]) => Math.abs(v - fc.at)))).toBe(7.5);
  });
  it('a fare line along the platform is left alone', () => {
    expect(fareInBay({ axis: 'v', at: -20 }, grid).at).toBe(-20);
  });
  it('bays skip what is already placed', () => {
    const keep = [[-20, 190, -16, 220]];
    expect(inBays(grid, -18.5, 120, 40, keep).some(([u, v]) => overlap([u, v, u, v], keep[0], 2))).toBe(false);
  });
  it('a shaft slides to the nearest clear spot', () => {
    expect(clearShift([0, 0, 7, 7], [[6, 0, 7, 7]], 'u')).toBe(-1);
    expect(clearShift([0, 0, 7, 7], [], 'v')).toBe(0);
  });
});

describe('what hangs on a wall', () => {
  it('keeps clear of a long piece at both its ends', () => {
    const t = (id, w, place) => ({ id, set: id, dims: { w, h: 5, d: 0.2 }, place: { on: ['mezzanine'], share: 5, ...place } }), types = [t('poster', 4.1), t('frieze', 32, { long: 14 })];
    let long = 0;
    for (let seed = 1; seed < 200; seed++) {
      const on = hang({ kind: 'mezzanine', z: 0 }, types, { walls: [{ axis: 'v', n: 1, at: 0, a: 0, b: 60 + seed % 40 }], seed: seed * 7919 }).map(i => [i.at.v - i.at.w / 2, i.at.v + i.at.w / 2]).sort((a, b) => a[0] - b[0]);
      long += on.some(([a, b]) => b - a > 20); for (let i = 1; i < on.length; i++) expect(on[i][0] - on[i - 1][1]).toBeGreaterThan(1.3);
    }
    expect(long).toBeGreaterThan(20);
  });
});
describe("the clear floor before an elevator's doors", () => {
  const spec = span => ({ view: {}, rooms: [{ id: 'h', kind: 'mezzanine', z: -40, rect: [4, -88, 94, -12], fare: [{ axis: 'u', at: -40, from: 20, devices: [], ...(span && { span }) }] }] }), e = { code: 'E', u: 86, v: -27, stops: [-40, 0] };
  it('runs past a row of gates that ends before it', () => { expect(doorRun(spec(), e, 'v0', 3.5)).toBeLessThan(9); expect(doorRun(spec([4, 78]), e, 'v0', 3.5)).toBe(30); });
});
