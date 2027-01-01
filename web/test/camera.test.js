import { it, expect, vi, afterAll } from 'vitest';
import * as THREE from 'three';
import { createRig } from '../src/core/camera.js';

const page = { addEventListener() {}, removeEventListener() {} };
for (const [k, v] of Object.entries({ DOMRect: class {}, window: page, document: page })) vi.stubGlobal(k, v);
afterAll(() => vi.unstubAllGlobals());
const H0 = 150000;
function rigOf() {
  const cam = new THREE.OrthographicCamera(-H0 * 0.7, H0 * 0.7, H0 / 2, -H0 / 2, 1, 1e6), rig = createRig(cam, { ...page, ownerDocument: page, setAttribute() {}, style: {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 600, height: 420 }) }, H0);
  rig.view(new THREE.Vector3(13900, 0, 600), new THREE.Vector3(1, 1, 1), 1200, false); rig.update(0.016); return { cam, rig };
}
const at = (cam, p) => { cam.updateMatrixWorld(); return p.clone().project(cam); };

it('a zoom holds the point under the pointer still', () => {
  const { cam, rig } = rigOf(); cam.updateMatrixWorld(); const p = new THREE.Vector3(0.6, -0.4, 0).unproject(cam);
  rig.zoomAt(4, 0.6, -0.4); for (let i = 0; i < 200; i++) rig.update(0.016);
  const q = at(cam, p); expect(cam.zoom).toBeCloseTo(500, 0); expect(q.x).toBeCloseTo(0.6, 2); expect(q.y).toBeCloseTo(-0.4, 2);
});
it('a zoom while the camera turns and travels stays where it was going', () => {
  const { rig } = rigOf(), goal = new THREE.Vector3(13600, 20, 400);
  rig.view(goal, new THREE.Vector3(-0.6, 1.4, 1), 900); rig.update(0.05);
  for (let i = 0; i < 40; i++) { rig.zoomAt(1.2, 0, 0); rig.update(0.05); }
  for (let i = 0; i < 100; i++) rig.update(0.05);
  expect(rig.over(20).distanceTo(goal)).toBeLessThan(20);
});
it('a look square at a cut ends square, whatever stops it on the way', () => {
  const to = new THREE.Vector3(1, 0, 0);
  for (const stop of [rig => rig.cc.dispatchEvent({ type: 'controlstart' }), rig => rig.view(new THREE.Vector3(13700, 0, 600), rig.dir(), 80), rig => rig.zoomBy(1.5)]) {
    const { rig } = rigOf(); rig.cc.maxPolarAngle = Math.PI / 2; rig.square = to; rig.view(new THREE.Vector3(13900, 0, 600), to, 60); for (let i = 0; i < 10; i++) rig.update(0.03);
    stop(rig); for (let i = 0; i < 300; i++) rig.update(0.03);
    expect(rig.dir().angleTo(to)).toBeLessThan(0.002);
  }
});
it('a wheel over a name or a lens reaches the drawing', () => {
  class Wheel { constructor(type, init) { this.type = type; this.deltaY = init.deltaY; this.clientX = init.clientX; } preventDefault() { this.stopped = true; } }
  const sent = [], heard = {}, cam = new THREE.OrthographicCamera(-1, 1, 1, -1);
  const rig = createRig(cam, { ...page, ownerDocument: page, setAttribute() {}, style: {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 600, height: 420 }), dispatchEvent: e => sent.push(e) }, H0);
  rig.through({ addEventListener: (k, f) => { heard[k] = f; } });
  const e = new Wheel('wheel', { deltaY: -100, clientX: 40 }); heard.wheel(e);
  expect(e.stopped).toBe(true); expect(sent).toHaveLength(1); expect(sent[0]).toMatchObject({ type: 'wheel', deltaY: -100, clientX: 40 });
});
