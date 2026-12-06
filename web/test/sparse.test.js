// Stations arrive with very different data: these sparse specs must load, start you somewhere walkable,
// and size their views to their own depth range.
import { describe, it, expect } from 'vitest';
import { normalizeSpec, validateSpec } from '../src/data/spec.js';
import { buildNav } from '../src/nav/navmesh.js';
import { createMover } from '../src/nav/move.js';

const src = { class: 'estimated', refs: [] };
const plat = (id, z, rect = [0, 0, 20, 500]) => ({ id, name: id, kind: 'platform', line: 'x', rect, z, src });
const base = { id: 't', name: 'Test', lines: { x: { name: 'X', routes: ['X'], color: '#888' } } };
const CASES = {
  'nothing but a name': { ...base },
  'one platform, no streets, no street room, no shells': { ...base, rooms: [plat('p', -30)] },
  'entrances only': { ...base, entrances: [{ id: 'e0', u: 10, v: 10, type: 'Stair' }, { id: 'e1', u: 300, v: 80, type: 'Stair' }] },
  'deep (191 St, 180 ft)': { ...base, rooms: [plat('p', -180)], shells: [{ id: 'b', line: 'x', rect: [-10, 0, 30, 500], floor: -185, ceil: -165, src }] },
  'elevated (+30 ft)': { ...base, rooms: [plat('p', 30)], shells: [{ id: 'b', line: 'x', rect: [-10, 0, 30, 500], floor: 26, ceil: 45, src }] },
};

describe('sparse specs', () => {
  for (const [name, raw] of Object.entries(CASES)) {
    it(`${name}: loads, starts on the street, sizes its views`, () => {
      const s = normalizeSpec(raw);
      expect(validateSpec(s)).toEqual([]);
      expect(s.bounds.every(Number.isFinite)).toBe(true);
      expect(s.view.sections.length).toBeGreaterThan(0);
      const nav = buildNav(s);
      const m = createMover(nav, s.view.start);
      expect(m.state.room).toBe('street');
      const zs = (raw.rooms || []).map(r => r.z);
      if (zs.length) { expect(s.view.zRange[0]).toBeLessThanOrEqual(Math.min(0, ...zs)); expect(s.view.zRange[1]).toBeGreaterThanOrEqual(Math.max(0, ...zs)); }
    });
  }
  it('a layout view block overrides the derived defaults', () => {
    const s = normalizeSpec({ ...base, rooms: [plat('p', -30)], view: { start: { u: 5, v: 5, room: 'street' }, spans: { axon: 999 } } });
    expect(s.view.start).toEqual({ u: 5, v: 5, room: 'street' });
    expect(s.view.spans.axon).toBe(999);
    expect(s.view.spans.walk).toBe(130);
  });
});
