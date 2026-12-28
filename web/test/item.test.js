import { expect, it } from 'vitest';
import { cubeOf, trim } from '../src/render/item.js';

const at = { x: 10, y: -30, z: 5 };
it('cuts a cube round what was pressed, no smaller than a person and no bigger than a room', () => {
  for (const size of [[0.5, 0.5, 0.5], [2, 9, 2], [600, 12, 0.5], [600, 40, 90]]) {
    const { ft, min, max } = cubeOf(at, size);
    expect(ft).toBeGreaterThanOrEqual(7); expect(ft).toBeLessThanOrEqual(20);
    [at.x, at.y, at.z].forEach((v, i) => { expect(max[i] - min[i]).toBeCloseTo(ft); expect(v).toBeGreaterThan(min[i]); expect(v).toBeLessThan(max[i]); });
  }
});
it('shows what stands on a floor', () => { const { max, ft } = cubeOf(at, [100, 0.5, 20]); expect(max[1] - at.y).toBeCloseTo(ft * 0.8); });
it('trims the paper round the thing, and keeps a blank picture whole', () => {
  const n = 20, d = new Uint8ClampedArray(n * n * 4).fill(240); expect(trim(d, n)).toEqual([0, 0, n, n]);
  for (const [x, y] of [[8, 9], [11, 12]]) d.fill(0, (y * n + x) * 4, (y * n + x) * 4 + 3);
  expect(trim(d, n, 2)).toEqual([6, 7, 8, 8]);
});
