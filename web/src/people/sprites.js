// Pixel people in the scene: camera-facing sprites always drawn to the scale of the room, so zooming scales them smoothly.
// Texels stay crisp at any scale through sharp-bilinear sampling (nearest inside a texel, a one-pixel blend at its
// edge), and people dissolve pixel by pixel (ordered dither) as they get too small to read, instead of popping.
// Facing comes from heading against the camera; walking swaps stride frames.
import * as THREE from 'three';
import { BAYER } from '../render/dither.js';
import { sheet, W, H, FACINGS, FRAMES, PX_PER_FT, GROUND } from './pixel.js';
import { PEOPLE_LAYER } from '../render/outline.js';

export const TRUE_FT = H / PX_PER_FT; // the sprite's height in feet; a texel is a tenth of a foot
const FADE_PX = [2.6, 4.2];    // device px per ft: gone below the first, fully drawn from the second
const FORE = 1;                // ft a person is drawn nearer the eye than they stand: a step never swallows a foot, and square to the page nothing moves
const STRIDE = 1.2;            // ft walked per walk frame
const people = [], cache = new Map();

function texFor(look) {
  const key = JSON.stringify(look);
  if (cache.has(key)) return cache.get(key);
  const sh = sheet([look]), c = document.createElement('canvas'); c.width = sh.width; c.height = sh.height;
  c.getContext('2d').putImageData(new ImageData(sh.data, sh.width, sh.height), 0, 0);
  const t = new THREE.CanvasTexture(c); t.minFilter = THREE.LinearMipmapLinearFilter; t.colorSpace = THREE.SRGBColorSpace;
  t.repeat.set(1 / sh.cols, 1);
  // the same sheet as a white silhouette: the outline pass draws it in the person's id, so lines behind a person
  // stop at their edge instead of crossing them
  const m = document.createElement('canvas'); m.width = c.width; m.height = c.height;
  const g = m.getContext('2d'); g.drawImage(c, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#fff'; g.fillRect(0, 0, m.width, m.height);
  const sil = new THREE.CanvasTexture(m); sil.minFilter = THREE.LinearMipmapLinearFilter; sil.repeat.copy(t.repeat);
  const out = { t, sil }; cache.set(key, out); return out;
}

// sharp-bilinear sampling plus an ordered-dither fade
const SHARP = /* glsl */`
  vec2 ts = vec2(textureSize(map, 0)), px = vMapUv * ts, seam = floor(px + 0.5);
  if (bayer4(gl_FragCoord.xy) >= uFade) discard;
  diffuseColor *= textureGrad(map, (seam + clamp((px - seam) / fwidth(px), -0.5, 0.5)) / ts, dFdx(vMapUv), dFdy(vMapUv));`;
function pixelMaterial(opts, fade) {
  const m = new THREE.SpriteMaterial({ ...opts, transparent: false });
  m.onBeforeCompile = sh => {
    sh.uniforms.uFade = fade;
    sh.fragmentShader = `uniform float uFade;\n${BAYER}\n` + sh.fragmentShader.replace('#include <map_fragment>', SHARP);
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
  s.center.set(0.5, 1 - GROUND / H); // soles on the floor
  s.userData.cls = 'artistic'; s.userData.pixel = { frame: 0, walked: 0, last: null };
  people.push(s);
  return s;
}

// the light a guest gives off: a soft disc of their gold behind them, `AURA` ft across
const AURA = 13;
export function aura(color) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, a] of [[0, 1], [0.35, 0.95], [0.65, 0.45], [1, 0]]) r.addColorStop(at, `${color}${Math.round(a * 255).toString(16).padStart(2, '0')}`);
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetUnits: -45 })); // drawn a few ft nearer the eye, or the floor would cut it off in a line
  s.scale.set(AURA, AURA, 1); s.position.y = 2.6; s.renderOrder = 1; Object.assign(s.userData, { cls: 'artistic', clipLift: TRUE_FT, aura: true }); return s;
}

// the same sprite as another person
export function redress(s, look) {
  const { t, sil } = texFor(look); s.userData.look = look;
  for (const [m, x] of [[s.material, t], [s.userData.occluder, sil]]) { const old = m.map; m.map = x.clone(); m.map.offset.copy(old.offset); old.dispose(); }
}
// are people drawn at this zoom at all?
export const peopled = (pxPerFt, dpr) => pxPerFt * dpr > FADE_PX[0];

const fore = new THREE.Vector3(), back = new THREE.Quaternion(), fwd = new THREE.Vector3(), cam = new THREE.Vector3(), right = new THREE.Vector3(), wp = new THREE.Vector3(), q = new THREE.Quaternion();
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// a person faces the camera, but everything upright around them is seen from above and foreshortened: at full height they
// stand taller than the columns say. So they shrink with the view: as columns do in the axon (true isometric, 35.26°), and on to
// PLAN seen from straight above, where a column has no height at all and full-size people would crowd the floor
const PLAN = 0.6;
export const upright = dirY => Math.max(PLAN, Math.sqrt(Math.max(0, 1 - dirY * dirY)));
// per frame: fade, facing, stride frame, visibility
// a cut never leaves half a person: whoever's feet are above it is gone (the clip lets heads through, `lift` ft over the cut)
export const overCut = (feet, planes, lift) => (planes || []).some(p => p.normal.y < -0.9 && feet > p.constant - lift + 0.1);
export function updatePeople(camera, pxPerFt, dpr) {
  const zoomFade = smooth(...FADE_PX, pxPerFt * dpr);
  camera.getWorldDirection(cam); fore.copy(cam).multiplyScalar(-FORE); const k = upright(cam.y); cam.y = 0; cam.normalize(); right.set(-cam.z, 0, cam.x);
  for (const s of people) { // (a guest shows from any height: a glint of gold in the whole station)
    const g = s.parent, part = s.userData.part;
    const fade = g?.visible ? (s.userData.look?.halo ? 1 : zoomFade) * (part ? smooth(0.3, 0.7, part.style.fill) : 1) : 0;
    s.userData.fade.value = fade; s.userData.solid.value = fade >= 1 ? 1 : 0; s.visible = fade > 0;
    if (!s.visible) continue;
    if (overCut(g.getWorldPosition(wp).y, s.material.clippingPlanes, s.userData.clipLift || 0)) { s.visible = false; continue; }
    s.scale.set(k * W / PX_PER_FT, k * TRUE_FT, 1);
    g.getWorldQuaternion(q); s.position.copy(fore).applyQuaternion(back.copy(q).invert()); fwd.set(0, 0, 1).applyQuaternion(q); fwd.y = 0;
    const toViewer = fwd.dot(cam) < 0, toRight = fwd.dot(right) > 0;
    const facing = toViewer ? (toRight ? 'se' : 'sw') : (toRight ? 'ne' : 'nw');
    // stride: frames swap every STRIDE ft walked; idle when still
    const P = s.userData.pixel;
    const d = P.last ? Math.hypot(wp.x - P.last.x, wp.z - P.last.z) : 0; P.last = (P.last || new THREE.Vector3()).copy(wp);
    if (d > 0.005 && !g.userData.still) { P.walked += Math.min(d, STRIDE / 3); P.idle = 0; } else P.idle = (P.idle || 0) + 1;
    const fr = P.idle > 6 ? g.userData.stride || 0 : 1 + Math.floor(P.walked / STRIDE) % (FRAMES.length - 1);
    s.material.map.offset.set((FACINGS.indexOf(facing) * FRAMES.length + fr) / (FACINGS.length * FRAMES.length), 0);
    s.userData.occluder.map.offset.copy(s.material.map.offset); s.userData.occluder.rotation = g.rotation.z;
    s.material.rotation = g.rotation.z; // bump wobble
  }
}
// a station leaves the page: its people go with it
export function forget(gone) { for (let i = people.length - 1; i >= 0; i--) if (gone.has(people[i])) people.splice(i, 1); }
