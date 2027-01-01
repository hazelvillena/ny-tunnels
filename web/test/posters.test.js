import { describe, it, expect } from 'vitest';
import './canvas-stub.js';
import { buildNav } from '../src/nav/navmesh.js';
import { buildComplex } from '../src/station/build.js';
import { complexes } from './complexes.js';

describe('wall art', () => {
  const [, spec] = complexes.find(([id]) => id === '59-st-columbus-circle-acbd') || complexes[0], cx = buildComplex(spec, buildNav(spec));
  const names = new Set(Object.values(spec.types.wall_art).map(t => t.name)), prints = []; for (const p of cx.parts.rooms.values()) p.group.traverse(o => { if (names.has(o.userData.info?.t)) prints.push(o); });
  it('hangs in one mesh for each kind and each way the walls face, which goes with those walls (but for a stair shaft, whose posters go with its own)', () => {
    const meshes = prints.filter(o => !prints.includes(o.parent) && !o.userData.lobby); expect(meshes.length).toBeGreaterThan(2);
    for (const m of meshes) { expect(cx.panels).toContain(m); expect(Math.hypot(...m.userData.wallN)).toBe(1); }
  });
});
