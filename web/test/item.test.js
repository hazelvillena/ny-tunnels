import './canvas-stub.js';
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { faceOf, grow, outmost, pieceOf, piecesOf, thingOf, trim } from '../src/render/item.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { specOf, station } from '../evals/station.js';

const size = ({ min, max }) => min.map((v, i) => max[i] - v), box = (min, max) => ({ min, max });
it('shows a thing whole when it fits, to a 75 ft car', () => { const b = box([0, 0, 0], [10, 12, 75]); expect(pieceOf(b, [5, 5, 70])).toEqual(b); });
it('cuts a square piece of a long one, round the press and never past its ends', () => {
  const wall = box([0, 0, 0], [1.2, 14, 600]);
  expect(size(pieceOf(wall, [1, 5, 300]))).toEqual([1.2, 14, 14]); expect(pieceOf(wall, [1, 5, 300]).min[2]).toBe(293);
  expect(pieceOf(wall, [1, 5, 1]).min[2]).toBe(0); expect(pieceOf(wall, [1, 5, 599]).max[2]).toBe(600);
  expect(size(pieceOf(box([0, 0, 0], [90, 1.5, 600]), [40, 1, 300]))).toEqual([20, 1.5, 20]);
});
it('cuts a track between its ties', () => {
  const ties = Array.from({ length: 300 }, (_, i) => box([0, 0, i * 2], [8, 0.5, i * 2 + 0.7])), { min, max } = pieceOf(box([0, 0, 0], [8, 1, 600]), [4, 1, 300.3], 80, ties);
  for (const t of ties) for (const at of [min[2], max[2]]) expect(at > t.min[2] && at < t.max[2]).toBe(false);
});
it('tells apart the things that share a mesh, and joins the parts that touch', () => {
  const g = mergeGeometries([0, 1.1, 9].map(x => new THREE.BoxGeometry(1, 1, 1).translate(x, 0, 0))), { boxes, of } = piecesOf(g);
  expect(boxes).toHaveLength(3); expect(new Set(of).size).toBe(3); expect(grow(boxes[0], boxes).max[0]).toBeCloseTo(1.6);
});
it('shuts a cut solid with a face as big as the cut, holes and all', () => {
  const area = f => { const p = f.toNonIndexed().attributes.position, t = new THREE.Triangle(); let a = 0; for (let i = 0; i < p.count; i += 3) a += t.setFromAttributeAndIndices(p, i, i + 1, i + 2).getArea(); return a; };
  expect(area(faceOf(new THREE.BoxGeometry(4, 2, 30), new THREE.Matrix4(), 2, 3))).toBeCloseTo(8);
  const ring = new THREE.Shape([[0, 0], [6, 0], [6, 6], [0, 6]].map(p => new THREE.Vector2(...p))); ring.holes.push(new THREE.Path([[2, 2], [4, 2], [4, 4], [2, 4]].map(p => new THREE.Vector2(...p))));
  expect(area(faceOf(new THREE.ExtrudeGeometry(ring, { depth: 9, bevelEnabled: false }), new THREE.Matrix4(), 2, 4))).toBeCloseTo(32);
  const wall = new THREE.BoxGeometry(1, 14, 40).toNonIndexed(), p = wall.attributes.position, open = []; for (let i = 0; i < p.count; i += 3) if (![0, 1, 2].every(j => p.getY(i + j) < 0)) for (let j = 0; j < 9; j++) open.push(p.array[i * 3 + j]);
  expect(area(faceOf(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(open, 3)), new THREE.Matrix4(), 2, 3))).toBeCloseTo(14); // a wall has no underside
  expect(faceOf(new THREE.PlaneGeometry(4, 4), new THREE.Matrix4(), 0, 1)).toBeNull();
});
// under the ground, on an el, on a curve and in the open: whatever you press, only that is in its picture
it.each(['fulton', 'marcy-av-mjz', '14-st-union-sq-456', 'avenue-j-q'])('nothing but the thing you pressed: %s', id => {
  const { cx } = station(specOf(id)); cx.root.updateMatrixWorld(true); const name = o => (o.userData.info || o.userData.part?.info)?.t, seen = new Set();
  const under = (o, m) => { for (let q = m; q; q = q.parent) if (q === o) return true; return false; };
  cx.root.traverse(o => {
    if (!o.isMesh || o.isLineSegments2 || !name(o) || !o.geometry.attributes.position || seen.has(name(o))) return; seen.add(name(o));
    const { box, meshes } = thingOf(o, { faceIndex: 0, instanceId: 0 }); expect(meshes[0]).toBe(o);
    for (const m of meshes) expect(name(m) === name(o) || under(o, m) || !!m.userData.climb, `${name(m)} with ${name(o)}`).toBe(true);
    expect(size(box).every(x => x >= 0 && Number.isFinite(x)), name(o)).toBe(true);
    if (/poster|Map case|Help Point|trash|sign$|clock/i.test(name(o)) && !/Row/.test(name(o))) expect(Math.max(...size(box)), `one ${name(o)}`).toBeLessThan(16);
  });
  expect(seen.size).toBeGreaterThan(12);
});
it('finds what is drawn on the paper, and keeps a blank picture whole', () => {
  const n = 20, d = new Uint8ClampedArray(n * 10 * 4).fill(240); expect(trim(d, n, 10)).toEqual([0, 0, n, 10]);
  for (const [x, y] of [[8, 5], [11, 8]]) d.fill(0, (y * n + x) * 4, (y * n + x) * 4 + 3);
  expect(trim(d, n, 10)).toEqual([8, 5, 4, 4]);
});
it('frames a thing by its corners, however many points it has', () => {
  const all = []; for (let x = 0; x <= 10; x++) for (let y = 0; y <= 4; y++) for (let z = 0; z <= 30; z++) all.push([x, y, z]);
  const few = outmost(all); expect(few.length).toBeLessThanOrEqual(96); for (const c of [[0, 0, 0], [10, 4, 30], [10, 0, 0], [0, 4, 30]]) expect(few).toContainEqual(c);
});
