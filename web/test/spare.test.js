// Faces that look away are left out (render/spare.js): the right ones, only while a render runs, and never from another wall.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { spareFaces } from '../src/render/spare.js';

const mats = () => Array.from({ length: 6 }, () => new THREE.MeshBasicMaterial());
function set(turn = 0) {
  const scene = new THREE.Scene(), root = new THREE.Group(), box = new THREE.Mesh(new THREE.BoxGeometry(2, 3, 4), mats()); box.rotation.y = turn; root.add(box); scene.add(root); scene.updateMatrixWorld(true);
  const cam = new THREE.OrthographicCamera(); cam.position.set(5, 6, 7); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(); return { scene, root, box, cam };
}
describe('spare faces', () => {
  it('leaves out the three faces of a box you cannot see, and puts them back', () => {
    const { scene, root, box, cam } = set(), all = box.material, let_go = spareFaces(scene, root);
    scene.onBeforeRender(null, scene, cam); expect(box.material.map(m => !!m)).toEqual([true, false, true, false, true, false]); // +x, -x, +y, -y, +z, -z
    scene.onAfterRender(); expect(box.material).toBe(all); let_go(); scene.onBeforeRender(null, scene, cam); expect(box.material).toBe(all);
  });
  it('goes by where the wall is turned to', () => { const { scene, root, box, cam } = set(Math.PI), done = spareFaces(scene, root); scene.onBeforeRender(null, scene, cam); expect(box.material.map(m => !!m)).toEqual([false, true, true, false, false, true]); scene.onAfterRender(); done(); });
  it('keeps a face with two sides', () => { const { scene, root, box, cam } = set(); box.material[1].side = THREE.DoubleSide; const done = spareFaces(scene, root); scene.onBeforeRender(null, scene, cam); expect(box.material[1]).toBeTruthy(); scene.onAfterRender(); done(); });
});
