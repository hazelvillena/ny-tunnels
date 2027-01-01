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
  // busy for a while, then not: `at(t, level)` ms a drawn frame costs at t s; it moves half the time
  const later = (at, seconds) => { const seen = []; let level = 0, now = 0; const pace = createPace({ steps: 4, apply: l => { level = l; seen.push([now / 1000, l]); } }); while (now < seconds * 1000) { const d = pace.due(now, now % 6000 < 3000); now += d ? Math.max(1000 / 60, Math.ceil(at(now / 1000, level) / (1000 / 60)) * 1000 / 60) : 1000 / 60; } return { level, seen }; };
  it('a slow moment does not leave the drawing soft', () => { const r = later(t => (t < 3 ? 33 : 8), 40); expect(Math.max(...r.seen.map(s => s[1]))).toBeGreaterThan(0); expect(r.level).toBe(0); });
  it('a device that cannot carry it is tried again ever more rarely', () => { const r = later((t, l) => [60, 32, 14, 8][l], 600), climbs = r.seen.filter(([, l], i) => i && l < r.seen[i - 1][1]); expect(climbs.length).toBeGreaterThan(1); expect(climbs.length).toBeLessThan(12); });
  it('a flight into a station, however slow, costs no sharpness', () => {
    const levels = [], pace = createPace({ steps: 4, apply: l => levels.push(l) }); let now = 0;
    for (; now < 5000; now += 50) pace.due(now, true, false);
    for (let i = 0; i < 39; i++) pace.due(now += 50, true); // and what it took is not held against what comes next
    expect(levels).toEqual([]);
  });
});
