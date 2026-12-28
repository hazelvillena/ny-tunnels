import { describe, it, expect } from 'vitest';
import { createPace } from '../src/core/pace.js';

// a screen refreshing every `hz`th of a second on a device that needs cost(level) ms for a drawn frame
function run({ hz = 60, seconds = 20, moving = true, cost = () => 5 }) {
  const levels = [], pace = createPace({ steps: 4, apply: l => levels.push(l) }), tick = 1000 / hz; let now = 0, drawn = 0;
  while (now < seconds * 1000) { const d = pace.due(now, moving); drawn += d; now += d ? Math.max(tick, Math.ceil(cost(pace.level) / tick) * tick) : tick; }
  return { fps: drawn / seconds, level: pace.level, levels };
}
describe('pace', () => {
  it('draws every refresh while you move and every other at rest, on 60 and 120 Hz screens', () => {
    for (const hz of [60, 120]) { expect(run({ hz }).fps, `${hz}`).toBeCloseTo(60, 0); expect(run({ hz, moving: false }).fps, `${hz}`).toBeCloseTo(30, 0); }
  });
  it('a device that keeps up is never made less sharp', () => expect(run({ cost: () => 15 }).levels).toEqual([]));
  it('sharpness gives way only as far as it must', () => expect(run({ cost: l => [60, 32, 14, 8][l] }).level).toBe(2));
  it('and comes back when it was not what was slow', () => expect(run({ cost: () => 48 }).level).toBe(0));
});
