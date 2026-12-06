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

// fare array across a passage: a line along one axis at `at` (people cross it), starting at c0, made of typed
// devices from library/typology.json, each drawn by its `look` at its own dims. `axis` 'u': the line runs along u.
const STEEL = '#c2c7cb', TOP = '#26282c', ARM = '#8f969c', GLASS = '#a9bfcb', ALARM = '#c8322b';
export function fareArray(axis, at, c0, devices, z) {
  const p = [], b = (a0, a1, s0, s1, z0, z1, col) => p.push([axis === 'u' ? boxGeo(a0, a1, at + s0, at + s1, z + z0, z + z1) : boxGeo(at + s0, at + s1, a0, a1, z + z0, z + z1), col]);
  const cabinet = (x, d, top = true) => { const L = d.len / 2; b(x, x + d.w, -L, L, 0, d.h, STEEL); if (top) b(x - 0.02, x + d.w + 0.02, -L, L, d.h, d.h + 0.15, TOP); };
  let x = c0, open = false; // open: the last device left an aisle that needs a closing cabinet
  for (const [i, d] of devices.entries()) {
    const D = d.dims, look = d.look;
    if (look === 'turnstile') {
      cabinet(x, D); const ax = x + D.w, aisle = D.pitch - D.w;
      b(ax, ax + 0.25, -0.2, 0.2, D.h - 0.75, D.h - 0.35, ARM);               // rotor hub
      b(ax + 0.25, ax + aisle * 0.8, -0.06, 0.06, D.h - 0.6, D.h - 0.5, ARM);  // arm across the aisle
      b(ax + 0.1, ax + 0.18, -0.06, 0.06, D.h - 1.5, D.h - 0.75, ARM);         // arm swung down
      x += D.pitch; open = true;
      if (devices[i + 1]?.look !== 'turnstile') { cabinet(x, D); x += D.w; open = false; }
    } else if (look === 'autogate') {
      if (!open) { cabinet(x, D); x += D.w; }
      b(x + 0.1, x + D.clear - 0.1, -0.05, 0.05, 0.4, D.h - 0.2, STEEL);     // gate leaf
      b(x + 0.4, x + D.clear - 0.4, -0.07, 0.07, 1.6, D.h - 0.6, GLASS);
      cabinet(x + D.clear, D); b(x + D.clear, x + D.clear + D.w, -0.2, 0.2, D.h - 1.1, D.h - 0.5, '#2a4f86'); // access sign
      x += D.clear + D.w; open = false;
    } else if (look === 'heet') {
      // full-height cage: end posts, top beam, centre rotor with barred wings
      const L = D.len / 2, W = D.w;
      for (const px of [x, x + W - 0.3]) b(px, px + 0.3, -L, L, 0, D.h, STEEL);
      b(x, x + W, -L, L, D.h - 0.3, D.h, STEEL);
      const c = x + W / 2; b(c - 0.15, c + 0.15, -0.15, 0.15, 0, D.h - 0.3, ARM);
      for (let k = 0; k < 9; k++) { const h = 0.6 + k * 0.7; b(c + 0.15, c + D.aisle, -0.04, 0.04, h, h + 0.08, ARM); b(c - D.aisle, c - 0.15, -0.04, 0.04, h + 0.35, h + 0.43, ARM); }
      x += W; open = false;
    } else if (look === 'egate') {
      const W = D.w;
      if (!open) { b(x, x + 0.3, -0.3, 0.3, 0, D.h, STEEL); x += 0.3; }
      b(x + 0.1, x + W - 0.1, -0.05, 0.05, 0.6, 0.72, STEEL); b(x + 0.1, x + W - 0.1, -0.05, 0.05, D.h - 0.3, D.h - 0.18, STEEL);
      for (let k = 0.4; k < W - 0.3; k += 0.5) b(x + k, x + k + 0.06, -0.04, 0.04, 0.6, D.h - 0.18, STEEL);
      b(x + W, x + W + 0.3, -0.3, 0.3, 0, D.h + 0.4, STEEL); b(x + W - 0.6, x + W + 0.3, -0.32, 0.32, D.h + 0.4, D.h + 0.9, ALARM); // post and alarm sign
      x += W + 0.3; open = false;
    } else if (look === 'paddle') {
      if (!open) { cabinet(x, { ...D, h: 3.3 }); x += D.w; }
      b(x + 0.05, x + D.clear / 2 - 0.05, -0.04, 0.04, 1.0, D.h, GLASS); b(x + D.clear / 2 + 0.05, x + D.clear - 0.05, -0.04, 0.04, 1.0, D.h, GLASS);
      cabinet(x + D.clear, { ...D, h: 3.3 }); x += D.clear + D.w; open = false;
    }
  }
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
