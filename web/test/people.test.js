import './canvas-stub.js';
import { describe, it, expect } from 'vitest';
import { drawFrame, W, H, GROUND, PX_PER_FT, FACINGS, FRAMES } from '../src/people/pixel.js';
import { upright, overCut } from '../src/people/sprites.js';
import { PERSONAS, dress, lookFor } from '../src/people/cast.js';

const alpha = (px, x, y) => px[(y * W + x) * 4 + 3];

describe('people', () => {
  it.each(PERSONAS.map(p => p.id))('%s: drawn whole, on the ground, at their height, in every view', id => {
    const look = dress(id, 1);
    for (const f of FACINGS) for (const fr of FRAMES) {
      const px = drawFrame(look, f, fr); let top = H, bottom = 0, edge = false;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (alpha(px, x, y)) { top = Math.min(top, y); bottom = Math.max(bottom, y); edge ||= x === 0 || x === W - 1 || y === 0; }
      expect(edge, `${f} ${fr} is cut off by the sheet`).toBe(false);
      expect(Math.abs(bottom - GROUND), `${f} ${fr} floats or sinks`).toBeLessThanOrEqual(2);
      if (!look.seated) expect((bottom - top) / PX_PER_FT, `${f} ${fr} height`).toBeGreaterThan(look.h - 0.3);
    }
  });
  it('a crowd is mixed: neighbours differ, and no job goes with one skin tone', () => {
    const crowd = Array.from({ length: 60 }, (_, i) => lookFor(i));
    expect(new Set(crowd.map(l => l.id)).size).toBeGreaterThan(20);
    for (const { id } of PERSONAS) expect(new Set(Array.from({ length: 40 }, (_, i) => dress(id, i).skin)).size, id).toBeGreaterThan(4);
  });
  it('stands to the scale of the room: shortened in the axon as columns are, full height seen level', () => {
    expect(upright(-Math.sin(Math.atan(Math.SQRT1_2)))).toBeCloseTo(Math.sqrt(2 / 3), 5);
    expect(upright(0)).toBe(1);
  });
  it('a cut never leaves half a person: feet above it, gone; below it, whole', () => {
    const cut = 1, lift = 6, planes = [{ normal: { y: -1 }, constant: cut + lift }];
    expect(overCut(0, planes, lift)).toBe(false);
    expect(overCut(3, planes, lift)).toBe(true);
    expect(overCut(99, [], lift)).toBe(false);
  });
});
