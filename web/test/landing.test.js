import { it, expect } from 'vitest';
import { landing, opening } from '../src/core/landing.js';

it.each([['', 'map'], ['#map', 'map'], ['#library', 'map'], ['#trains', 'map'], ['#network', 'map'], ['#no-such-place', 'map'], ['#ride', 'ride'], ['#fulton', 'station'], ['#station', 'station']])(
  'the address %s lands on: %s', (hash, mode) => expect(landing(hash, ['fulton'])).toBe(mode));

it('frames the busiest stations in the free part of the screen, with room round them for their lenses', () => {
  const dots = [[0, 0], [4000, 9000], [-2000, 21000]], w = 390, h = 844, free = [0, 62, 390, 560], pad = 60;
  const { span, at } = opening(dots, { w, h, free, pad }), ft = span / h;
  for (const [r, u] of dots) {
    const x = w / 2 + (r - at[0]) / ft, y = h / 2 - (u - at[1]) / ft;
    expect(x).toBeGreaterThan(free[0] + pad - 1); expect(x).toBeLessThan(free[2] - pad + 1); expect(y).toBeGreaterThan(free[1] + pad - 1); expect(y).toBeLessThan(free[3] - pad + 1);
  }
});
