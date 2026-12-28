import { describe, it, expect } from 'vitest';
import './canvas-stub.js';
import { buildNav } from '../src/nav/navmesh.js';
import { buildComplex } from '../src/station/build.js';
import { complexes } from './complexes.js';

describe('posters', () => {
  const [, spec] = complexes.find(([id]) => id === '59-st-columbus-circle-acbd') || complexes[0], cx = buildComplex(spec, buildNav(spec));
  const prints = []; for (const p of cx.parts.rooms.values()) p.group.traverse(o => { if (o.userData.info?.t === 'Advertising poster' || o.userData.info?.t === spec.types.amenity.poster.name) prints.push(o); });
  it('hang in one mesh for each wall they face, which goes with that wall', () => {
    const meshes = prints.filter(o => !prints.includes(o.parent)); expect(meshes.length).toBeGreaterThan(2);
    for (const m of meshes) { expect(cx.panels).toContain(m); expect(Math.hypot(...m.userData.wallN)).toBe(1); }
  });
});
