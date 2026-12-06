// Running tunnels: trains need somewhere to go, but a tunnel never runs through another box or past a bumper.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { tunnelOf } from '../src/station/tunnels.js';

const spec = JSON.parse(readFileSync(new URL('../public/data/complexes/fulton.json', import.meta.url)));

describe('tunnels', () => {
  it('every through line has a tunnel at both ends', () => {
    const bad = spec.tracks.filter(t => !spec.lines[t.line].tunnel).filter(t => tunnelOf(spec, t).some(x => x < 50));
    expect(bad.map(t => t.id)).toEqual([]);
  });
  it('terminals (E, PATH) end at the bumper and open the other way', () => {
    for (const t of spec.tracks.filter(t => ['e', 'path'].includes(t.line))) expect(tunnelOf(spec, t)).toEqual([0, 300]);
  });
  it('no tunnel runs into another box at its depth', () => {
    const bad = [];
    for (const t of spec.tracks) {
      const [lo, hi] = tunnelOf(spec, t), ax = t.axis === 'v' ? [1, 3] : [0, 2], cr = t.axis === 'v' ? [0, 2] : [1, 3];
      for (const [x0, x1] of [[t.range[0] - lo, t.range[0]], [t.range[1], t.range[1] + hi]]) {
        if (x1 - x0 < 1) continue;
        for (const s of spec.shells) {
          if (s.line === t.line || s.ceil < t.rail - 1.5 || s.floor > t.rail + 15) continue;
          if (s.rect[cr[0]] < t.at + 6 && s.rect[cr[1]] > t.at - 6 && s.rect[ax[0]] < x1 - 0.5 && s.rect[ax[1]] > x0 + 0.5) bad.push(`${t.id}→${s.id}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});
