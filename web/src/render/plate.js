// One thing drawn alone, on paper, as the station draws it: the Library and the reference sheet.
import * as THREE from 'three';
import { T } from '../theme.js';
import { ISO } from '../kit/geom.js';
import { lineMats } from '../ink.js';
import { createOutline } from './outline.js';

const PAD = 1.12; // margin round a drawing that fills its picture

export function createPlates(W, H, { dpr = 2, paper = T.bg } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(dpr); renderer.setSize(W, H);
  const outline = createOutline(renderer, { ink: T.ink, accent: T.accent });
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1e4), saved = lineMats.map(m => m.resolution.clone());
  // the paper it stands on, which takes its shadow
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: paper })); ground.layers.enable(1); scene.add(ground);
  // the picture of `obj`, seen as a station is; `span` ft across, for things to be compared, else it fills the frame
  function draw(obj, { span = null, dir = ISO } = {}) {
    for (const m of lineMats) m.resolution.set(W * dpr, H * dpr);
    obj.traverse(o => { if (!o.userData.fine) o.layers.enable(1); });
    scene.add(obj); obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj), c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length();
    cam.position.copy(c).addScaledVector(dir.clone().normalize(), r * 6); cam.lookAt(c); cam.updateMatrixWorld(true);
    const lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate(), p = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(cam.matrixWorldInverse);
      lo.min(p); hi.max(p);
    }
    ground.scale.setScalar(r * 8); ground.position.set(c.x, box.min.y - 0.02, c.z); ground.updateMatrixWorld();
    const cx = (lo.x + hi.x) / 2, cy = (lo.y + hi.y) / 2, half = span ? span / 2 : Math.max((hi.x - lo.x) / 2, (hi.y - lo.y) / 2 * W / H) * PAD;
    Object.assign(cam, { left: cx - half, right: cx + half, top: cy + half * H / W, bottom: cy - half * H / W, near: 0.1, far: r * 12 });
    cam.updateProjectionMatrix();
    renderer.setClearColor(paper, 1); renderer.render(scene, cam);
    for (const _ of outline.passes(scene, cam, { pxPerFt: W / (2 * half), cast: true })); outline.lay();
    const url = renderer.domElement.toDataURL('image/png');
    scene.remove(obj); obj.traverse(o => o.geometry?.dispose());
    lineMats.forEach((m, i) => saved[i] && m.resolution.copy(saved[i]));
    return url;
  }
  return { draw, dispose: () => renderer.dispose() };
}
