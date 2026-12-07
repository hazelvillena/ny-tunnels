// Pixel people in the scene: camera-facing sprites always drawn at true size, so zooming scales them smoothly.
// Texels stay crisp at any scale through sharp-bilinear sampling (nearest inside a texel, a one-pixel blend at its
// edge), and people dissolve pixel by pixel (ordered dither) as they get too small to read, instead of popping.
// Facing comes from heading against the camera; walking swaps stride frames.
import * as THREE from 'three';
import { sheet, W, H, FACINGS, FRAMES, SAMPLES } from './pixel.js';
import { PEOPLE_LAYER } from '../render/outline.js';

export const TRUE_FT = 5.6;           // a person's height in feet
const FADE_PX = [H / 2, H];    // on-screen height in device px: gone below the first, fully drawn from the second
const STRIDE = 1.1;            // ft walked per walk frame
const people = [], cache = new Map();

function texFor(look) {
  const key = JSON.stringify(look);
  if (cache.has(key)) return cache.get(key);
  const sh = sheet([look]), c = document.createElement('canvas'); c.width = sh.width; c.height = sh.height;
  c.getContext('2d').putImageData(new ImageData(sh.data, sh.width, sh.height), 0, 0);
  const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  t.repeat.set(1 / sh.cols, 1);
  // the same sheet as a white silhouette: the outline pass draws it in the person's id, so lines behind a person
  // stop at their edge instead of crossing them
  const m = document.createElement('canvas'); m.width = c.width; m.height = c.height;
  const g = m.getContext('2d'); g.drawImage(c, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#fff'; g.fillRect(0, 0, m.width, m.height);
  const sil = new THREE.CanvasTexture(m); sil.magFilter = sil.minFilter = THREE.LinearFilter; sil.generateMipmaps = false; sil.repeat.copy(t.repeat);
  const out = { t, sil }; cache.set(key, out); return out;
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

// sharp-bilinear sampling plus an ordered-dither fade
const SHARP = /* glsl */`
  vec2 ts = vec2(textureSize(map, 0)), px = vMapUv * ts, seam = floor(px + 0.5);
  vec2 b = floor(gl_FragCoord.xy), h = floor(b * 0.5); // 4x4 Bayer threshold per screen pixel (fading people are small)
  float bayer = fract(dot(h, vec2(0.5, h.y * 0.75))) * 0.25 + fract(dot(b, vec2(0.5, b.y * 0.75)));
  if (bayer >= uFade) discard;
  diffuseColor *= texture2D(map, (seam + clamp((px - seam) / fwidth(px), -0.5, 0.5)) / ts);`;
function pixelMaterial(opts, fade) {
  const m = new THREE.SpriteMaterial({ ...opts, transparent: false });
  m.onBeforeCompile = sh => {
    sh.uniforms.uFade = fade;
    sh.fragmentShader = 'uniform float uFade;\n' + sh.fragmentShader.replace('#include <map_fragment>', SHARP);
  };
  m.customProgramCacheKey = () => 'pixel-person';
  return m;
}

export function pixelPerson(look) {
  const { t, sil } = texFor(look), fade = { value: 1 }, solid = { value: 1 };
  const s = new THREE.Sprite(pixelMaterial({ map: t.clone(), alphaTest: 0.5 }, fade)); // clone shares the image; own frame offset
  // id-pass stand-in (render/outline.js): opacity carries the camera-facing normal the id shader would write. It only
  // stands in once the person is fully drawn: a dithered id would trace an outline round every hole
  s.userData.occluder = pixelMaterial({ map: sil.clone(), alphaTest: 0.5, opacity: 0.502 }, solid);
  s.userData.fade = fade; s.userData.solid = solid;
  s.layers.enable(PEOPLE_LAYER);
  s.center.set(0.5, 1 / H); // feet on the floor (bottom row is the outline)
  s.userData.cls = 'artistic'; s.userData.pixel = { frame: 0, walked: 0, last: null };
  people.push(s);
  return s;
}

const fwd = new THREE.Vector3(), cam = new THREE.Vector3(), right = new THREE.Vector3(), wp = new THREE.Vector3(), q = new THREE.Quaternion();
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// per frame: fade, facing, stride frame, visibility
export function updatePeople(camera, pxPerFt, dpr) {
  const zoomFade = smooth(...FADE_PX, TRUE_FT * pxPerFt * dpr);
  camera.getWorldDirection(cam); cam.y = 0; cam.normalize(); right.set(-cam.z, 0, cam.x);
  for (const s of people) {
    const g = s.parent, part = s.userData.part;
    const fade = g ? zoomFade * (part ? smooth(0.3, 0.7, part.style.fill) : 1) : 0;
    s.userData.fade.value = fade; s.userData.solid.value = fade >= 1 ? 1 : 0; s.visible = fade > 0;
    if (!s.visible) continue;
    s.scale.set(TRUE_FT * W / H, TRUE_FT, 1);
    g.getWorldQuaternion(q); fwd.set(0, 0, 1).applyQuaternion(q); fwd.y = 0;
    const toViewer = fwd.dot(cam) < 0, toRight = fwd.dot(right) > 0;
    const facing = toViewer ? (toRight ? 'se' : 'sw') : (toRight ? 'ne' : 'nw');
    // stride: frames swap every STRIDE ft walked; idle when still
    const P = s.userData.pixel; g.getWorldPosition(wp);
    const d = P.last ? Math.hypot(wp.x - P.last.x, wp.z - P.last.z) : 0; P.last = (P.last || new THREE.Vector3()).copy(wp);
    if (d > 0.005) { P.walked += d; P.idle = 0; } else P.idle = (P.idle || 0) + 1;
    const fr = P.idle > 6 ? 0 : 1 + Math.floor(P.walked / STRIDE) % 2;
    s.material.map.offset.set((FACINGS.indexOf(facing) * FRAMES.length + fr) / (FACINGS.length * FRAMES.length), 0);
    s.userData.occluder.map.offset.copy(s.material.map.offset); s.userData.occluder.rotation = g.rotation.z;
    s.material.rotation = g.rotation.z; // bump wobble
  }
}
