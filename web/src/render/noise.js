// what the drawing passes share: value noise (the hand in the ink line), and the paper
import * as THREE from 'three';

export const NOISE = `
  float hash21(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
  }`;

// the sheet the drawings lie on: a drafting sheet's fine crosses, pinned to the drawing like the earth's hatch (`p`, in
// pattern steps; `unit`, device px to one). As you zoom in they part, and new ones come up between them. Drawn, not an image
export const PAPER = `
  float crosses(vec2 p, float px, float dpr) {
    vec2 q = abs(fract(p + 0.5) - 0.5) * px;
    return step(max(q.x, q.y), 1.5) * (1.0 - smoothstep(0.2, 0.2 + 0.7 / dpr, min(q.x, q.y)));
  }
  vec3 marked(vec3 c, vec2 p, float unit, float dpr, float bare) {
    float px = unit / dpr / 2.5, grow = smoothstep(0.2, 1.0, log2(unit / (45.0 * dpr)));
    return mix(c, vec3(0.12, 0.145, 0.31), 0.15 * bare * max(crosses(p * 2.5, px, dpr), grow * crosses(p * 5.0, px * 0.5, dpr)));
  }`;

// where a hand-drawn pattern sits: `pin`, the device pixel its origin falls on, so it holds still when you pan, and
// `unit`, the pixels to one step of it. It keeps one size on paper: it grows with zoom and starts over at each doubling
const P = new THREE.Vector3(), pin = new THREE.Vector2();
export function handOf(camera, origin, size, dpr, pxPerFt) {
  P.copy(origin).project(camera);
  const l = Math.log2(pxPerFt);
  return { pin: pin.set((P.x * 0.5 + 0.5) * size.x, (P.y * 0.5 + 0.5) * size.y), unit: 45 * dpr * 2 ** (l - Math.floor(l)) };
}
