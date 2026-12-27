// Zooming in keeps something drawn on screen (src/nav/steer.js).
import { describe, it, expect } from 'vitest';
import { steer } from '../src/nav/steer.js';

const run = (boxes, x, y, n = 80, f = 1.08) => {
  let B = boxes;
  for (let i = 0; i < n; i++) { const [cx, cy] = steer(B, f, x, y); B = B.map(b => [(b[0] - cx) * f + cx, (b[1] - cy) * f + cy, (b[2] - cx) * f + cx, (b[3] - cy) * f + cy]); }
  return B;
};
const seen = B => B.some(b => b[2] > -1 && b[0] < 1 && b[3] > -1 && b[1] < 1);

describe('zoom steering', () => {
  it('zooms about the pointer while it is on something', () => expect(steer([[-0.2, -0.2, 0.2, 0.2]], 1.1, 0.1, 0.1)).toEqual([0.1, 0.1]));
  it('never ends on blank paper, wherever the pointer is', () => {
    for (const x of [-0.9, 0, 0.9]) for (const y of [-0.9, 0.5]) expect(seen(run([[-0.1, -0.05, 0.1, 0.05]], x, y))).toBe(true);
  });
  it('comes back from paper with nothing on screen', () => expect(seen(run([[2.5, 0, 2.6, 0.1]], 0, 0, 30))).toBe(true));
});
