// Still pieces joined (render/still.js): every one where it stood, only those asked for, and never one that has moved.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { joinStill, still, show, part } from '../src/render/still.js';

function set() {
  const root = new THREE.Group(), mat = new THREE.MeshBasicMaterial(), cam = new THREE.OrthographicCamera(); root.position.set(50, 0, -20);
  const all = Array.from({ length: 10 }, (_, i) => { const o = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 3), mat); o.position.set(4 * i, 0, i); o.rotation.y = i; if (i === 3) o.scale.x = -1; root.add(o); return o; });
  cam.position.set(9, 9, 9); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(); joinStill(root, { idOf: o => all.indexOf(o) + 1, matFor: () => mat }); return { root, all, cam };
}
// the corners a joined mesh draws, by id, in the world
function drawn(m) { const { index, attributes: { position, aId }, drawRange } = m.geometry, out = new Map(), v = new THREE.Vector3(); for (let i = 0; i < drawRange.count; i++) { const k = index ? index.getX(i) : i, id = aId.getX(k); if (!out.has(id)) out.set(id, new THREE.Box3()); out.get(id).expandByPoint(v.fromBufferAttribute(position, k).applyMatrix4(m.matrixWorld)); } return out; }

describe('still pieces', () => {
  it('are one mesh, each where it stood', () => {
    const { all, cam } = set(), got = show(all.map(still), cam); expect(got).toHaveLength(1);
    const at = drawn(got[0]); expect(at.size).toBe(10);
    all.forEach((o, i) => { const want = new THREE.Box3().setFromObject(o, true); expect(at.get(i + 1).min.distanceTo(want.min)).toBeLessThan(1e-4); expect(at.get(i + 1).max.distanceTo(want.max)).toBeLessThan(1e-4); });
  });
  it('show only when asked for', () => { const { all, cam } = set(); show(all.map(still), cam); expect([...drawn(show([all[2], all[7]].map(still), cam)[0]).keys()].sort()).toEqual([3, 8]); });
  it('and part of them again, for the light', () => { const { all, cam } = set(), full = show(all.map(still), cam)[0]; expect(part(all.map(still))[0]).toBe(full); expect([...drawn(part([all[1], all[4]].map(still))[0]).keys()].sort()).toEqual([2, 5]); expect(drawn(full).size).toBe(10); });
  it('drop out when they move or change shape', () => { const { all } = set(); all[1].position.x += 1; all[1].updateMatrixWorld(true); all[2].geometry = new THREE.BoxGeometry(); expect(still(all[1])).toBe(null); expect(still(all[2])).toBe(null); expect(still(all[0])).toBeTruthy(); });
  it('are the nearest first, as three.js draws them', () => { const { all, cam } = set(), m = show(all.map(still), cam)[0], ids = [...drawn(m).keys()], far = ids.map(i => all[i - 1].position.clone().add(new THREE.Vector3(50, 0, -20)).project(cam).z); expect(far).toEqual([...far].sort((a, b) => a - b)); });
});
