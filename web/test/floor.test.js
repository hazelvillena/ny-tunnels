// What each station stands on: a material the drawing knows, in the station's own colour, saying how it is known.
import './canvas-stub.js';
import { describe, it, expect } from 'vitest';
import { complexes } from './complexes.js';
import { FLOOR } from '../src/ink.js';

describe.each(complexes)('floor: %s', (id, spec) => {
  it('lays every platform of a line in one known floor, and says how it is known', () => {
    for (const [k, line] of Object.entries(spec.lines)) {
      const laid = spec.rooms.filter(r => r.kind === 'platform' && r.line === k);
      expect(new Set(laid.map(r => [r.floor, r.floor_color, r.floor_panel].join())).size, k).toBeLessThan(2);
      for (const r of laid) {
        expect(FLOOR, r.id).toHaveProperty(spec.types.floor[r.floor].look);
        expect(r.floor_color ?? spec.types.floor[r.floor].color, r.id).toMatch(/^#[0-9a-f]{6}$/);
      }
      const said = line.paint_src.floor;
      expect(said.note, k).toBeTruthy();
      if (said.class === 'sourced') expect(said.refs.every(r => r.url) && said.refs.length, k).toBeTruthy();
    }
  });
});
