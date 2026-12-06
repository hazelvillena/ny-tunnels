// Pixel people in the scene: camera-facing sprites drawn at whole-pixel scales only (1×, 2×, 3× ...), nearest
// filtered, so every pixel stays crisp. Facing comes from heading against the camera; walking swaps stride frames.
import * as THREE from 'three';
import { sheet, W, H, FACINGS, FRAMES, SAMPLES } from './pixel.js';

const TRUE_FT = 5.6;           // a person's height in feet; the sprite is drawn as close to it as whole pixels allow
const MIN_PX = 24;             // below this true height on screen, people hide (min feature rule)
const STRIDE = 1.1;            // ft walked per walk frame
const people = [], cache = new Map();

function texFor(look) {
  const key = JSON.stringify(look);
  if (cache.has(key)) return cache.get(key);
  const sh = sheet([look]), c = document.createElement('canvas'); c.width = sh.width; c.height = sh.height;
  c.getContext('2d').putImageData(new ImageData(sh.data, sh.width, sh.height), 0, 0);
  const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  t.repeat.set(1 / sh.cols, 1);
  cache.set(key, t); return t;
}

// a palette swap of one of the authored characters, chosen by seed (positions and looks are artistic)
const SKIN = ['#f1d2b4', '#e9c39b', '#c98e62', '#8d5a3b', '#5e3b26'], HAIR = ['#1c1412', '#2a1d17', '#6b4a2e', '#b07a45', '#8a8a8a'];
const TOPS = ['#b08a5a', '#3d5a80', '#2f6f68', '#8e5572', '#4a4e69', '#c44536', '#7a8450', '#2b2d42', '#e0b04a'];
const PANTS = ['#2b2d42', '#3a3f58', '#2f3440', '#4a4e69', '#5a4a3a'];
export function lookFor(seed) {
  const r = k => (Math.imul(Math.imul(seed + 1, 2654435761) ^ (k * 40503), 2246822519) >>> 7) % 997, base = SAMPLES[1 + (r(1) % 2)];
  return { ...base, id: `npc${seed}`, skin: SKIN[r(2) % SKIN.length], hair: HAIR[r(3) % HAIR.length], top: TOPS[r(4) % TOPS.length], pants: PANTS[r(5) % PANTS.length],
    bun: base.bun && r(6) % 2 === 0, scarf: base.scarf && r(7) % 3 ? base.scarf : null };
}
export const YOU = SAMPLES[0];

export function pixelPerson(look) {
  const map = texFor(look).clone(); // shares the image; own frame offset
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, alphaTest: 0.5, transparent: false }));
  s.center.set(0.5, 1 / H); // feet on the floor (bottom row is the outline)
  s.userData.cls = 'artistic'; s.userData.pixel = { frame: 0, walked: 0, last: null };
  people.push(s);
  return s;
}

const fwd = new THREE.Vector3(), cam = new THREE.Vector3(), right = new THREE.Vector3(), wp = new THREE.Vector3(), q = new THREE.Quaternion();
// per frame: whole-pixel scale, facing, stride frame, visibility
export function updatePeople(camera, pxPerFt, dpr) {
  const devPxPerFt = pxPerFt * dpr, k = Math.round(TRUE_FT * devPxPerFt / H), show = TRUE_FT * devPxPerFt >= MIN_PX;
  const hFt = Math.max(1, k) * H / devPxPerFt, wFt = hFt * W / H;
  camera.getWorldDirection(cam); cam.y = 0; cam.normalize(); right.set(-cam.z, 0, cam.x);
  for (const s of people) {
    const g = s.parent, part = s.userData.part;
    s.visible = show && !!g && (!part || part.style.fill > 0.5);
    if (!s.visible) continue;
    s.scale.set(wFt, hFt, 1);
    g.getWorldQuaternion(q); fwd.set(0, 0, 1).applyQuaternion(q); fwd.y = 0;
    const toViewer = fwd.dot(cam) < 0, toRight = fwd.dot(right) > 0;
    const facing = toViewer ? (toRight ? 'se' : 'sw') : (toRight ? 'ne' : 'nw');
    // stride: frames swap every STRIDE ft walked; idle when still
    const P = s.userData.pixel; g.getWorldPosition(wp);
    const d = P.last ? Math.hypot(wp.x - P.last.x, wp.z - P.last.z) : 0; P.last = (P.last || new THREE.Vector3()).copy(wp);
    if (d > 0.005) { P.walked += d; P.idle = 0; } else P.idle = (P.idle || 0) + 1;
    const fr = P.idle > 6 ? 0 : 1 + Math.floor(P.walked / STRIDE) % 2;
    s.material.map.offset.set((FACINGS.indexOf(facing) * FRAMES.length + fr) / (FACINGS.length * FRAMES.length), 0);
    s.material.rotation = g.rotation.z; // bump wobble
  }
}
