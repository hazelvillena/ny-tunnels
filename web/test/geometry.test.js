// Geometry lint on the built station no fitting is drawn through another.
import './canvas-stub.js';
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { buildNav } from '../src/nav/navmesh.js';
import { buildComplex } from '../src/station/build.js';
import { overlap } from '../src/station/place.js';

import { inRing, cornersOf } from '../src/core/shape.js';
import { complexes } from './complexes.js';

// plan footprints [u0, v0, u1, v1] of every typed fitting in a room, one per instance; walls, mounted parts and stairs excluded
function footprints(group) {
  const out = [], M = new THREE.Matrix4(), P = new THREE.Vector3();
  group.traverse(o => {
    const info = o.userData.info;
    if (!o.isMesh || o.isLineSegments2 || !info?.facts || o.userData.wall || o.userData.mounted || /^(Street|Internal) stair/.test(info.t)) return;
    o.geometry.computeBoundingBox(); const g = o.geometry.boundingBox;
    if (o.isInstancedMesh) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); P.setFromMatrixPosition(M); out.push([info.t, [P.x + g.min.x, -P.z - g.max.z, P.x + g.max.x, -P.z - g.min.z]]); }
    else { o.updateMatrix(); const b = g.clone().applyMatrix4(o.matrix); out.push([info.t, [b.min.x, -b.max.z, b.max.x, -b.min.z], o]); }
  });
  return out;
}

// two things set at an angle, whose square boxes meet, still stand clear when some line passes between them
const planOf = ([, , o]) => { const p = o?.geometry.attributes.position; return p && Array.from({ length: p.count }, (_, i) => [p.getX(i) + o.position.x, -p.getZ(i) - o.position.z]); };
function apart(a, b) {
  const p = planOf(a), q = planOf(b); if (!p || !q) return false;
  for (let d = 0; d < 180; d++) {
    const c = Math.cos(d * Math.PI / 180), s = Math.sin(d * Math.PI / 180), span = ps => ps.reduce(([l, h], [u, v]) => [Math.min(l, u * c + v * s), Math.max(h, u * c + v * s)], [Infinity, -Infinity]);
    const [l, h] = span(p), [m, k] = span(q); if (h <= m + 0.01 || k <= l + 0.01) return true;
  }
  return false;
}

describe.each(complexes)('geometry lint: %s', (id, spec) => {
  it('no two fittings in a room overlap in plan, and none stands in a stair opening', () => {
    const nav = buildNav(spec), fx = buildComplex(spec, nav);
    const found = [], n = [...fx.parts.rooms.values()].reduce((k, p) => k + footprints(p.group).length, 0);
    expect(n).toBeGreaterThan(spec.rooms.length);
    for (const r of nav.rooms) {
      const part = fx.parts.rooms.get(r.id); if (!part) continue;
      const items = footprints(part.group);
      // a turned opening, or a row of gates set at an angle, is less than the box round it
      const stands = ([, a, o], h) => { if (!overlap(a, h) || !h.ring && !r.poly) return overlap(a, h); const p = o?.geometry.attributes.position; return !p || Array.from({ length: p.count }, (_, i) => [p.getX(i) + o.position.x, -p.getZ(i) - o.position.z]).some(q => inRing(h.ring || cornersOf(h), ...q)); };
      items.forEach((it, i) => {
        const [t, a] = it;
        for (const [j, [t2, b]] of items.slice(i + 1).entries()) if (overlap(a, b) && !apart(it, items[i + 1 + j])) found.push(`${r.id}: ${t} × ${t2}`);
        if (r.holes.some(h => stands(it, h))) found.push(`${r.id}: ${t} in a stair opening`);
      });
    }
    expect(found).toEqual([]);
    // a roof is never drawn, so nothing is drawn of one: a loose line at the top of a box floats across its trains
    for (const s of spec.shells) if (!spec.lines[s.line].el) expect([...fx.parts.shells.get(s.id).group.children].filter(o => o.isLineSegments2 && o.material === fx.parts.shells.get(s.id).thin).length, s.id).toBe(0);
  });
});
