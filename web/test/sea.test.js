import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { shoreField } from '../src/render/sea.js';

const data = JSON.parse(fs.readFileSync(new URL('../public/data/system.json', import.meta.url)));
const f = shoreField(data.land, data.neighbors);
const at = (x, y) => f.data[Math.floor((y - f.oy) / f.size * f.n) * f.n + Math.floor((x - f.ox) / f.size * f.n)];

describe('the water carries the dots, the ground does not', () => {
  it('knows water: the Hudson, the Upper Bay, the Harlem River', () => {
    expect(at(-3300, 8000)).toBeGreaterThan(0);
    expect(at(-9000, -14000)).toBeGreaterThan(0);
    // the 3 at 145 St to the 2 at 149 St, bank to bank
    const stop = (name, r) => data.stations.find(t => t.name === name && t.routes.includes(r)), a = stop('145 St', '3'), b = stop('149 St-Hostos', '2');
    const across = Array.from({ length: 200 }, (_, i) => at(a.x + (b.x - a.x) * i / 199, a.y + (b.y - a.y) * i / 199));
    expect(Math.max(...across)).toBeGreaterThan(0);
  });
  it('knows ground across the water: Jersey City, Hoboken inland, Yonkers', () => {
    for (const [x, y] of [[-18000, 4000], [-15000, 15000], [32000, 85000]]) expect(at(x, y)).toBe(0);
  });
  it('thins out from shore', () => expect(at(-10000, -75000)).toBeGreaterThan(at(-3300, 8000)));
  it('puts no stop out at sea', () => {
    const wet = data.stations.filter(s => at(s.x, s.y) > 55).map(s => s.name);
    expect(wet).toEqual([]);
  });
});
