// Station fittings (detail system, phase 6): hanging signs, fare arrays and art panels. Forms follow the MTA
// standards they come from; where a position isn't published it is placed by reason and marked estimated.
import * as THREE from 'three';
import { canvasTex } from '../ink.js';
import { V, solid, boxGeo, bar } from './geom.js';

const PX = 48; // texture pixels per foot
const BULLET = { '1': '#EE352E', '2': '#EE352E', '3': '#EE352E', '4': '#00933C', '5': '#00933C', A: '#0039A6', C: '#0039A6', E: '#0039A6', J: '#996633', Z: '#996633', R: '#FCCC0A', W: '#FCCC0A' };
const DARK_TEXT = new Set(['R', 'W']);
const flatTex = t => new THREE.MeshBasicMaterial({ map: t, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });

// MTA sign (Graphics Standards Manual, 1970): white Helvetica on black, route bullets in their trunk colours
const signCache = new Map();
function signTex(text, routes, w, h) {
  const key = `${text}|${routes.join('')}|${w}|${h}`;
  if (!signCache.has(key)) signCache.set(key, canvasTex(Math.round(w * PX), Math.round(h * PX), (g, W, H) => {
    g.fillStyle = '#141414'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#f4f4f2'; g.fillRect(0, H * 0.1, W, H * 0.04); // the white rule along the top
    const r = H * 0.27; let x = H * 0.35;
    for (const n of routes) {
      g.fillStyle = BULLET[n] || '#808183'; g.beginPath(); g.arc(x + r, H * 0.58, r, 0, 7); g.fill();
      g.fillStyle = DARK_TEXT.has(n) ? '#141414' : '#ffffff'; g.font = `700 ${r * 1.3}px Helvetica, Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(n, x + r, H * 0.6); x += r * 2.3;
    }
    g.fillStyle = '#ffffff'; g.font = `600 ${H * 0.36}px Helvetica, Arial, sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText(text, x + H * 0.15, H * 0.6, W - x - H * 0.3);
  }));
  return signCache.get(key);
}
// a sign fixed to a column face: `face` 'u' | 'v' is the axis it faces along; two brackets tie it to the column
export function columnSign(u, v, z, face, text, routes = [], w = 6, h = 1.1) {
  const g = face === 'u' ? new THREE.BoxGeometry(0.12, h, w) : new THREE.BoxGeometry(w, h, 0.12);
  const t = signTex(text, routes, w, h), side = new THREE.MeshBasicMaterial({ color: '#141414', transparent: true });
  const mats = face === 'u' ? [flatTex(t), flatTex(t), side, side, side, side] : [side, side, side, side, flatTex(t), flatTex(t)];
  const m = new THREE.Mesh(g, mats); m.position.copy(V(u, v, z + h / 2));
  const group = new THREE.Group(); group.add(m);
  return group;
}

// fare array: turnstiles across a passage at `at` on axis `axis` (the line runs across the flow), from c0 to c1,
// cabinets 3 ft long, lanes about 2 ft wide, one wide gate at the end (estimated layout; forms typical)
export function fareArray(axis, at, c0, c1, z) {
  const p = [], b = (s0, s1, a0, a1, z0, z1, col) => p.push([axis === 'u' ? boxGeo(a0, a1, s0, s1, z + z0, z + z1) : boxGeo(s0, s1, a0, a1, z + z0, z + z1), col]);
  // axis 'u': the line runs along u at v = at; flow is along v
  const S = (x0, x1) => [x0, x1];
  let x = c0 + 1;
  for (; x + 3.6 < c1 - 6; x += 2.9) {
    const [s0, s1] = S(at - 1.5, at + 1.5);
    b(s0, s1, x, x + 0.9, 0, 3.1, '#c2c7cb'); b(s0, s1, x - 0.02, x + 0.92, 3.1, 3.25, '#26282c');
    b(at - 0.25, at + 0.25, x + 0.9, x + 2.0, 2.6, 2.75, '#8f969c'); // arm
  }
  b(at - 1.5, at + 1.5, x, x + 0.9, 0, 3.1, '#c2c7cb');
  b(at - 0.1, at + 0.1, x + 1.2, x + 4.8, 0, 3.6, '#2a4f86'); // wide gate
  return solid(p);
}

// a wall panel (art or mural) on the inside of a wall at `wallAt`, facing `n` (+1 or -1) along `axis`
export function wallPanel(tex, axis, wallAt, n, s0, s1, z0, z1) {
  const g = axis === 'u' ? new THREE.PlaneGeometry(s1 - s0, z1 - z0) : new THREE.PlaneGeometry(s1 - s0, z1 - z0);
  const m = new THREE.Mesh(g, flatTex(tex));
  // axis: the axis normal to the wall
  if (axis === 'v') { m.position.copy(V((s0 + s1) / 2, wallAt + n * 0.05, (z0 + z1) / 2)); m.rotation.y = n > 0 ? Math.PI : 0; }
  else { m.position.copy(V(wallAt + n * 0.05, (s0 + s1) / 2, (z0 + z1) / 2)); m.rotation.y = n > 0 ? Math.PI / 2 : -Math.PI / 2; }
  return m;
}

// Marine Grill murals (Fred Dana Marsh, 1913; terracotta, 8 ft 2 in × 11 ft 7 in, reinstalled at Fulton St
// in the A C mezzanine, 2017). Drawn as an original simplified panel, not a copy of the artwork.
export const MARINE_GRILL = canvasTex(Math.round(11.6 * 32), Math.round(8.2 * 32), (g, W, H) => {
  g.fillStyle = '#c98a5a'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#e8d7b5'; g.fillRect(10, 10, W - 20, H - 20);
  g.fillStyle = '#7fa6b5'; g.fillRect(16, H * 0.55, W - 32, H * 0.45 - 16);
  g.strokeStyle = '#4b6f7e'; g.lineWidth = 2; for (let y = H * 0.6; y < H - 20; y += 12) { g.beginPath(); for (let x = 16; x < W - 16; x += 8) g.lineTo(x, y + Math.sin(x / 9) * 3); g.stroke(); }
  g.fillStyle = '#3e4a5c'; g.beginPath(); g.moveTo(W * 0.25, H * 0.55); g.lineTo(W * 0.7, H * 0.55); g.lineTo(W * 0.64, H * 0.64); g.lineTo(W * 0.3, H * 0.64); g.closePath(); g.fill();
  g.fillStyle = '#efe6d2'; g.beginPath(); g.moveTo(W * 0.45, H * 0.2); g.lineTo(W * 0.45, H * 0.53); g.lineTo(W * 0.62, H * 0.53); g.closePath(); g.fill();
  g.strokeStyle = '#c98a5a'; g.lineWidth = 6; g.strokeRect(10, 10, W - 20, H - 20);
});

// elevator: a glazed shaft on a steel frame from its lowest to its highest landing, the cab parked at the bottom
// (MTA asset inventory gives which levels it links; size typical, 7 × 7 ft)
export function elevator(u, v, z0, z1, s = 7) {
  const h = s / 2, p = [], top = z1 < 0 ? z1 + 9 : z1 + 0.5; // a street landing's kiosk is not drawn while the street is
  p.push([boxGeo(u - h, u + h, v - h, v + h, z0 - 0.4, z0), '#5b6168']); // pit cap
  for (const [a, b] of [[-h, -h], [h, -h], [h, h], [-h, h]]) p.push([boxGeo(u + a - 0.2, u + a + 0.2, v + b - 0.2, v + b + 0.2, z0, top), '#4d5560']);
  for (const [a0, a1, b0, b1] of [[-h, h, -h, -h + 0.1], [-h, h, h - 0.1, h], [-h, -h + 0.1, -h, h], [h - 0.1, h, -h, h]]) p.push([boxGeo(u + a0, u + a1, v + b0, v + b1, z0, top), '#cddbe2']);
  p.push([boxGeo(u - h - 0.1, u + h + 0.1, v - h - 0.1, v + h + 0.1, top, top + 0.6), '#4d5560']); // machine cap
  p.push([boxGeo(u - h + 0.4, u + h - 0.4, v - h + 0.4, v + h - 0.4, z0, z0 + 7.5), '#8f969c']); // cab
  return solid(p);
}
