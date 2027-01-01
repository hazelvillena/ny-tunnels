// What cannot show is not sent to the graphics chip: the faces of a wall or a floor that look away from you. Each has a
// material of its own, so each would be an order of its own. Decided before every render, for the camera it is for; the
// picture is the same to the pixel (evals/device/same.mjs).
import * as THREE from 'three';

const live = new Set(), bare = [], dir = new THREE.Vector3(), n = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), rot = new THREE.Matrix3();

// the ways a group of a geometry's triangles faces, without repeats
export function facings(geo, { start, count }) {
  const at = geo.index ? i => geo.index.getX(i) : i => i, P = geo.attributes.position, out = [];
  for (let i = start; i < start + count; i += 3) {
    a.fromBufferAttribute(P, at(i)); b.fromBufferAttribute(P, at(i + 1)).sub(a); c.fromBufferAttribute(P, at(i + 2)).sub(a); b.cross(c);
    if (b.lengthSq() > 1e-12 && !out.some(o => o.dot(b.normalize()) > 1 - 1e-9)) out.push(b.clone().normalize());
  }
  return out;
}
// does everything facing `ways` look away, for a flat camera looking along `dir`? edge on counts as seen
export const away = (ways, matrix, dir) => { rot.getNormalMatrix(matrix); return ways.every(w => n.copy(w).applyMatrix3(rot).normalize().dot(dir) > 1e-4); };

// every wall and floor under `root`, as built; returns how to let go of them. `scene.userData.spare = false` draws everything
export function spareFaces(scene, root) {
  const boxes = [];
  root.traverse(o => { if (o.isMesh && !o.isInstancedMesh && Array.isArray(o.material) && o.geometry.groups.length) boxes.push({ o, ways: o.material.map((_, i) => o.geometry.groups.filter(g => g.materialIndex === i).flatMap(g => facings(o.geometry, g))) }); });
  const mine = { root, boxes }; live.add(mine);
  scene.onBeforeRender = (_, s, camera) => {
    if (!camera.isOrthographicCamera || scene.overrideMaterial || scene.userData.spare === false) return; camera.getWorldDirection(dir);
    // a slot with no material is passed over (the materials themselves are shared between walls)
    for (const { root, boxes } of live) if (root.visible) for (const { o, ways } of boxes) if (o.visible && Array.isArray(o.material)) { const all = o.material; o.material = all.map((m, i) => (m.side === THREE.FrontSide && away(ways[i], o.matrixWorld, dir) ? undefined : m)); bare.push([o, all]); }
  };
  scene.onAfterRender = () => { for (const [o, all] of bare) o.material = all; bare.length = 0; };
  return () => live.delete(mine);
}
