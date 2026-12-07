// Geometry lint on the built station no fitting is drawn through another.
import './canvas-stub.js';
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { buildNav } from '../src/nav/navmesh.js';
import { buildComplex } from '../src/station/build.js';
import { overlap } from '../src/station/place.js';

const spec = JSON.parse(readFileSync(new URL('../public/data/complexes/fulton.json', import.meta.url)));
const nav = buildNav(spec), fx = buildComplex(spec, nav);

// plan footprints [u0, v0, u1, v1] of every typed fitting in a room, one per instance; walls, mounted parts and stairs excluded
function footprints(group) {
  const out = [], M = new THREE.Matrix4(), P = new THREE.Vector3();
  group.traverse(o => {
    const info = o.userData.info;
    if (!o.isMesh || o.isLineSegments2 || !info?.facts || o.userData.wall || o.userData.mounted || /^(Street|Internal) stair/.test(info.t)) return;
    o.geometry.computeBoundingBox(); const g = o.geometry.boundingBox;
    if (o.isInstancedMesh) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); P.setFromMatrixPosition(M); out.push([info.t, [P.x + g.min.x, -P.z - g.max.z, P.x + g.max.x, -P.z - g.min.z]]); }
    else { o.updateMatrix(); const b = g.clone().applyMatrix4(o.matrix); out.push([info.t, [b.min.x, -b.max.z, b.max.x, -b.min.z]]); }
  });
  return out;
}

describe('geometry lint', () => {
  it('no two fittings in a room overlap in plan, and none stands in a stair opening', () => {
    const found = [], n = [...fx.parts.rooms.values()].reduce((k, p) => k + footprints(p.group).length, 0);
    expect(n).toBeGreaterThan(100);
    for (const r of nav.rooms) {
      const part = fx.parts.rooms.get(r.id); if (!part) continue;
      const items = footprints(part.group);
      items.forEach(([t, a], i) => {
        for (const [t2, b] of items.slice(i + 1)) if (overlap(a, b)) found.push(`${r.id}: ${t} × ${t2}`);
        if (r.holes.some(h => overlap(a, h))) found.push(`${r.id}: ${t} in a stair opening`);
      });
    }
    expect(found).toEqual([]);
  });
});
