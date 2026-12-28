// The lenses on the map stand clear of each other, the controls and the edge (src/ui/pins.js).
import { describe, it, expect } from 'vitest';
import { arrange } from '../src/ui/pins.js';

const over = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
describe('peeks', () => {
  const dots = [...Array(40)].map((_, i) => ({ x: 100 + (i * 197) % 1200, y: 80 + (i * 113) % 700 })), panel = [0, 0, 420, 100];
  const set = arrange(dots, { d: 130, w: 1440, h: 900, max: 8, taken: [panel] });
  it('opens as many as asked when there is room', () => expect(set.length).toBe(8));
  it('finds room for the five busiest though their dots stand in one line down Manhattan', () => {
    const line = [0, 1, 2, 3, 4].map(i => ({ x: 170 + i * 12, y: 230 + i * 45 }));
    expect(arrange(line, { d: 98, w: 390, h: 844, max: 5, taken: [[0, 0, 390, 62], [0, 560, 390, 844]] }).length).toBe(5);
  });
  it('never lets two overlap, nor one cover a control or leave the screen', () => {
    for (const [i, a] of set.entries()) {
      expect(over(a.box, panel)).toBe(false); expect(a.box[0] >= 0 && a.box[1] >= 0 && a.box[2] <= 1440 && a.box[3] <= 900).toBe(true);
      for (const b of set.slice(i + 1)) expect(over(a.box, b.box)).toBe(false);
    }
  });
});
