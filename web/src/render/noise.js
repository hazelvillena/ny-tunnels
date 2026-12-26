// value noise for the drawing passes (paper tooth, the hand in the ink line)
import * as THREE from 'three';

export const NOISE = `
  float hash21(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
  }`;

// where a hand-drawn pattern sits: `pin`, the device pixel its origin falls on, so it holds still when you pan, and
// `unit`, the pixels to one step of it. It keeps one size on paper: it grows with zoom and starts over at each doubling
const P = new THREE.Vector3(), pin = new THREE.Vector2();
export function handOf(camera, origin, size, dpr, pxPerFt) {
  P.copy(origin).project(camera);
  const l = Math.log2(pxPerFt);
  return { pin: pin.set((P.x * 0.5 + 0.5) * size.x, (P.y * 0.5 + 0.5) * size.y), unit: 45 * dpr * 2 ** (l - Math.floor(l)) };
}
