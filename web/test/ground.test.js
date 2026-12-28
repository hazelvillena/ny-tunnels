import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { points, ribbons, shown, SEEN } from '../src/render/ground.js';
import { lines } from '../src/ui/names.js';

const d = JSON.parse(fs.readFileSync(new URL('../public/data/ground.json', import.meta.url)));
const bits = [...d.wide, ...d.streets].flatMap(l => points(l, d.unit).map((b, i, all) => [all[i - 1], b]).slice(1));
const off = (x, y, [[ax, ay], [bx, by]]) => { const u = bx - ax, v = by - ay, t = Math.min(1, Math.max(0, ((x - ax) * u + (y - ay) * v) / (u * u + v * v || 1))); return Math.hypot(ax + t * u - x, ay + t * v - y); };
const near = (x, y, ft) => bits.some(b => off(x, y, b) < ft);
const system = JSON.parse(fs.readFileSync(new URL('../public/data/system.json', import.meta.url)));

describe('the city over the tunnels', () => {
  it('lies where the subway says it does: a street by every stop', () => {
    const alone = system.stations.filter(s => !near(s.x, s.y, 200)).map(s => s.name);
    expect(alone.length, alone.join()).toBeLessThan(system.stations.length * 0.03);
  });
  it('has streets of a real width, parks and named neighbourhoods', () => {
    for (const l of [...d.wide, ...d.streets]) { expect(l[0]).toBeGreaterThan(3); expect(l[0]).toBeLessThan(400); }
    expect(d.parks.length).toBeGreaterThan(500);
    for (const n of ['Greenpoint', 'Astoria (Central)', 'Central Park']) expect(d.hoods.some(h => h.name === n || h.name === n.split(' (')[0]), n).toBe(true);
  });
  it('turns a street into a band as wide as it is', () => {
    const [t] = ribbons([[60, 0, 0, 25, 0]], 4);
    expect(t.at.length).toBe(8); expect(t.side.filter((_, i) => i % 3 === 2)).toEqual([30, 30, 30, 30]); expect(t.index.length).toBe(6);
  });
  it('comes in slowly, never all at once', () => {
    for (const k of Object.keys(SEEN)) { const [far, by] = SEEN[k]; expect(shown(SEEN[k], far)).toBe(0); expect(shown(SEEN[k], by)).toBe(1); for (let s = far; s > by; s *= 0.95) expect(shown(SEEN[k], s * 0.95) - shown(SEEN[k], s)).toBeLessThan(0.15); }
  });
  it('stands long names on short lines', () => { for (const h of d.hoods) expect(Math.max(...lines(h.name).map(t => t.length)), h.name).toBeLessThan(19); });
});
