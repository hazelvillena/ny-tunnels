// A row of turnstiles as drawn is as long as the pipeline measures it (pipeline/fare.py), so its railing meets it.
import './canvas-stub.js';
import { it, expect } from 'vitest';
import { fareArray } from '../src/kit/fittings.js';
import { complexes } from './complexes.js';

it.each(complexes)('the railing meets the gates: %s', (id, spec) => {
  const T = spec.types.fare_control;
  for (const f of spec.rooms.flatMap(r => (r.mate ? [] : r.fare || [])).filter(f => f.devices.length)) {
    const m = fareArray('u', 0, f.line ? 0 : f.from, f.devices.flatMap(([t, n]) => Array(n).fill(T[t])), 0); m.geometry.computeBoundingBox();
    const { min, max } = m.geometry.boundingBox;
    for (const [a, b] of f.rail) expect(b <= min.x + 0.1 || a >= max.x - 0.1, `${a} to ${b} beside ${min.x} to ${max.x}`).toBe(true);
  }
});
