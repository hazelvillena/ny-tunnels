// What you pressed, as a thing you could pick up: a cube of the station cut out round it, seen from the same corner as the
// drawing and drawn by the same hand (halftone.js, outline.js). Its size follows the thing: a bin fills it, a wall gives a piece.
import * as THREE from 'three';

const PX = 320, LEAST = 7, MOST = 20; // px a side; ft a side
const AXES = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

// { min, max } of the cube in the station's own axes, round `at`: what is flat lies near its foot, so what stands on it shows
export function cubeOf(at, size) {
  const [w, h, d] = size, ft = Math.min(MOST, Math.max(LEAST, 1.25 * Math.max(Math.min(w, MOST), Math.min(h, MOST), Math.min(d, MOST)))), low = h < 3 ? 0.2 : 0.5;
  return { ft, min: [at.x - ft / 2, at.y - ft * low, at.z - ft / 2], max: [at.x + ft / 2, at.y + ft * (1 - low), at.z + ft / 2] };
}

// [x, y, w, h] of what is drawn in a picture of `n` by `n` pixels: the part that is not the paper of its first pixel
export function trim(data, n, pad = 6) {
  let x0 = n, y0 = n, x1 = -1, y1 = -1;
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i += 4) if (Math.abs(data[i] - data[0]) + Math.abs(data[i + 1] - data[1]) + Math.abs(data[i + 2] - data[2]) > 24) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = y; }
  if (x1 < 0) return [0, 0, n, n];
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); return [x0, y0, Math.min(n, x1 + 1 + pad) - x0, Math.min(n, y1 + 1 + pad) - y0];
}

export function createItem({ renderer, scene, halftone, outline, detail }) {
  const rt = new THREE.WebGLRenderTarget(PX, PX), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 600), px = new Uint8Array(PX * PX * 4);
  const canvas = Object.assign(document.createElement('canvas'), { width: PX, height: PX }), box = new THREE.Box3(), M = new THREE.Matrix4(), v = new THREE.Vector3();
  // the size of what was hit, in the station's axes
  function sizeOf(root, o, instance) {
    if (o.isSprite) return [2, o.userData.look?.halo ? 7 : 6, 2]; // room for a guest's band of gold
    if (!o.geometry) return [MOST, 1, MOST];
    o.geometry.boundingBox || o.geometry.computeBoundingBox(); M.copy(root.matrixWorld).invert().multiply(o.matrixWorld);
    if (o.isInstancedMesh && instance != null) { const I = new THREE.Matrix4(); o.getMatrixAt(instance, I); M.multiply(I); }
    return box.copy(o.geometry.boundingBox).applyMatrix4(M).getSize(v).toArray();
  }
  // `root`: the station; `at`: the spot in its axes; `dir`: where you look from
  return function take(root, at, dir, object = {}, instance = null) {
    const { ft, min, max } = cubeOf(at, sizeOf(root, object, instance)), was = renderer.clippingPlanes, hidden = [];
    renderer.clippingPlanes = AXES.flatMap((n, i) => [new THREE.Plane(v.set(...n).clone(), -min[i]), new THREE.Plane(v.set(...n).clone().negate(), max[i])]).map(p => p.applyMatrix4(root.matrixWorld));
    const hide = o => { if (o.visible) { o.visible = false; hidden.push(o); } }, mid = new THREE.Vector3(...min).add(v.set(...max)).multiplyScalar(0.5);
    for (const o of scene.children) if (o !== root) hide(o);
    root.traverse(o => { if (o.isSprite && o !== object && (o.userData.aura || root.worldToLocal(o.getWorldPosition(v)).distanceTo(mid) > ft * 0.42)) hide(o); });
    const target = root.localToWorld(mid.clone()), half = ft * 0.88; // the corners of the cube, with a little paper round them
    Object.assign(cam, { left: -half, right: half, top: half, bottom: -half }); cam.position.copy(target).addScaledVector(dir, 300); cam.lookAt(target); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const pxPerFt = PX / (2 * half); detail(cam, pxPerFt);
    halftone.scene(scene, cam, { masked: true, origin: target, pxPerFt, to: rt });
    for (const _ of outline.passes(scene, cam, { pxPerFt, target, origin: target, to: rt, cast: true }));
    halftone.sheet(rt); outline.lay(rt);
    renderer.readRenderTargetPixels(rt, 0, 0, PX, PX, px); renderer.setRenderTarget(null);
    renderer.clippingPlanes = was; for (const o of hidden) o.visible = true;
    const g = canvas.getContext('2d'), img = g.createImageData(PX, PX), row = PX * 4; // read from the bottom up
    for (let y = 0; y < PX; y++) img.data.set(px.subarray((PX - 1 - y) * row, (PX - y) * row), y * row);
    for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
    const [x, y, w, h] = trim(img.data, PX); canvas.width = w; canvas.height = h;
    g.putImageData(img, -x, -y); return canvas.toDataURL('image/webp', 0.9);
  };
}
