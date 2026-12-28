// Station fittings (detail system, phase 6): hanging signs, fare arrays and art panels. Forms follow the MTA
// standards they come from; where a position isn't published it is placed by reason and marked estimated.
import * as THREE from 'three';
import { canvasTex, P } from '../ink.js';
import { V, solid, boxGeo, bar } from './geom.js';

const PX = 48; // texture pixels per foot
const flatTex = t => new THREE.MeshBasicMaterial({ map: t, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });

// MTA station-name plate (Graphics Standards Manual, 1970): white Helvetica on black under a thin white rule. A plate
// taller than wide sets the name one word per line, as on the IRT columns
const SIGN_BLACK = '#141414';
const signCache = new Map();
function signTex(text, w, h) {
  const key = `${text}|${w}|${h}`;
  if (!signCache.has(key)) signCache.set(key, canvasTex(Math.round(w * PX), Math.round(h * PX), (g, W, H) => {
    g.fillStyle = SIGN_BLACK; g.fillRect(0, 0, W, H);
    g.fillStyle = '#f4f4f2'; g.fillRect(W * 0.06, H * 0.08, W * 0.88, Math.max(1, H * 0.025));
    const rows = h > w ? text.split(/\s+/) : [text], lh = Math.min((H * 0.8) / rows.length, W * 0.42);
    g.fillStyle = '#ffffff'; g.font = `600 ${lh * 0.78}px Helvetica, Arial, sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle';
    rows.forEach((r, i) => g.fillText(r, W * 0.08, H * 0.16 + lh * (i + 0.55), W * 0.84));
  }));
  return signCache.get(key);
}
// name plates on both faces of a column at (u, v), `depth` ft apart (the column's width): `face` 'u' | 'v' is the
// axis they face along. w and h come from the sign type (library/typology.json)
export function columnSign(u, v, z, face, text, { w, h }, depth) {
  const d = depth + 0.12, g = face === 'u' ? new THREE.BoxGeometry(d, h, w) : new THREE.BoxGeometry(w, h, d);
  const t = signTex(text, w, h), side = new THREE.MeshBasicMaterial({ color: SIGN_BLACK, transparent: true });
  const mats = face === 'u' ? [flatTex(t), flatTex(t), side, side, side, side] : [side, side, side, side, flatTex(t), flatTex(t)];
  const m = new THREE.Mesh(g, mats); m.position.copy(V(u, v, z + h / 2));
  const group = new THREE.Group(); group.add(m);
  return group;
}

// fare array across a passage: a line along one axis at `at` (people cross it), starting at c0, made of typed
// devices from library/typology.json, each drawn by its `look` at its own dims. `axis` 'u': the line runs along u.
const STEEL = '#c2c7cb', CAP = '#d5d9dc', TOP = '#26282c', ARM = '#8f969c', GLASS = '#a9bfcb', ALARM = '#c8322b', LIT = '#3fbf6a';
export function fareArray(axis, at, c0, devices, z) {
  // a along the array line, s across it (the way people walk, entry side -s), z up
  const P3 = (a, s, h) => axis === 'u' ? [a, at + s, z + h] : [at + s, a, z + h];
  const p = [], b = (a0, a1, s0, s1, z0, z1, col) => p.push([axis === 'u' ? boxGeo(a0, a1, at + s0, at + s1, z + z0, z + z1) : boxGeo(at + s0, at + s1, a0, a1, z + z0, z + z1), col]);
  const rod = (a0, s0, z0, a1, s1, z1, r, col) => p.push([bar(P3(a0, s0, z0), P3(a1, s1, z1), r), col]);
  const cabinet = (x, d, top = true) => { const L = d.len / 2; b(x, x + d.w, -L, L, 0, d.h, STEEL); if (top) b(x - 0.03, x + d.w + 0.03, -L, L, d.h, d.h + 0.1, CAP); };
  let x = c0, open = false; // open: the last device left an aisle that needs a closing cabinet
  for (const [i, d] of devices.entries()) {
    const D = d.dims, look = d.look;
    if (look === 'turnstile') {
      // stainless cabinet; a raised head at the entry end with the dark light panel facing the rider; the reader on
      // top; a tripod rotor on the aisle side, its axle tilted toward the rider, one arm level across the aisle
      const L = D.len / 2, ax = x + D.w, aisle = D.pitch - D.w;
      const head = x => { cabinet(x, D); b(x, x + D.w, -L, -L + 0.7, D.h, D.h + 1.1, STEEL); b(x + 0.12, x + D.w - 0.12, -L - 0.03, -L, D.h + 0.15, D.h + 0.95, TOP); b(x + 0.1, x + D.w - 0.1, -L + 0.85, -L + 1.35, D.h + 0.1, D.h + 0.3, TOP); };
      head(x);
      // tripod: hub on the cabinet, one arm level across the aisle, one swung down toward the rider (axle at 45°)
      const hz = D.h - 0.45, hub = ax + 0.25, l = aisle * 0.85, k = Math.SQRT1_2;
      rod(ax, 0, hz, hub, 0, hz, 0.12, ARM);
      rod(hub, 0, hz, hub + l, 0, hz, 0.06, ARM);
      rod(hub, 0, hz, hub, -0.6 * l * k, hz - 0.6 * l * k, 0.06, ARM);
      x += D.pitch; open = true;
      if (devices[i + 1]?.look !== 'turnstile') { head(x); x += D.w; open = false; }
    } else if (look === 'autogate') {
      if (!open) { cabinet(x, D); x += D.w; }
      b(x + 0.1, x + D.clear - 0.1, -0.05, 0.05, 0.4, D.h - 0.2, STEEL);     // gate leaf
      b(x + 0.4, x + D.clear - 0.4, -0.07, 0.07, 1.6, D.h - 0.6, GLASS);
      cabinet(x + D.clear, D); b(x + D.clear, x + D.clear + D.w, -0.2, 0.2, D.h - 1.1, D.h - 0.5, '#2a4f86'); // access sign
      // reader post on the entry side: a slim stainless column, its dark reader face tilted toward the rider
      const rx = x + D.clear + D.w / 2, L = D.len / 2;
      b(rx - 0.3, rx + 0.3, -L - 0.9, -L - 0.4, 0, D.reader_h, STEEL); b(rx - 0.25, rx + 0.25, -L - 0.93, -L - 0.9, D.reader_h - 1.1, D.reader_h - 0.2, TOP);
      x += D.clear + D.w; open = false;
    } else if (look === 'heet') {
      // full-height cage: end posts, top beam, centre rotor with barred wings
      const L = D.len / 2, W = D.w;
      for (const px of [x + 0.15, x + W - 0.15]) for (let sv = -L; sv <= L + 0.01; sv += L / 5) rod(px, sv, 0, px, sv, D.h - 0.3, 0.05, STEEL); // barred sides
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
      // stainless cabinets at cabinet_h with a dark reader on the entry end and a lit strip along the aisle face;
      // two glass leaves between them rise to h
      const C = { ...D, h: D.cabinet_h }, L = D.len / 2;
      const cab = x => { cabinet(x, C, false); b(x - 0.02, x + D.w + 0.02, -L, -L + 1.2, D.cabinet_h, D.cabinet_h + 0.12, TOP); b(x - 0.03, x + D.w + 0.03, -L + 0.2, L - 0.2, D.cabinet_h - 0.5, D.cabinet_h - 0.4, LIT); };
      if (!open) { cab(x); x += D.w; }
      b(x + 0.05, x + D.clear / 2 - 0.05, -0.04, 0.04, 1.0, D.h, GLASS); b(x + D.clear / 2 + 0.05, x + D.clear - 0.05, -0.04, 0.04, 1.0, D.h, GLASS);
      cab(x + D.clear); x += D.clear + D.w; open = false;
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

// elevator: a shaft of panels in the type's `color` on a steel frame from its lowest to its highest landing, the cab
// parked at the bottom (MTA asset inventory gives which levels it links; size typical, 7 × 7 ft)
export function elevator(u, v, z0, z1, { w: s, cab_h }, color) {
  const h = s / 2, p = [], top = Math.abs(z1) > 2 ? z1 + 9 : z1 + 0.5; // a street landing's kiosk is not drawn while the street is
  p.push([boxGeo(u - h, u + h, v - h, v + h, z0 - 0.4, z0), '#5b6168']); // pit cap
  for (const [a, b] of [[-h, -h], [h, -h], [h, h], [-h, h]]) p.push([boxGeo(u + a - 0.2, u + a + 0.2, v + b - 0.2, v + b + 0.2, z0, top), '#4d5560']);
  for (const [a0, a1, b0, b1] of [[-h, h, -h, -h + 0.1], [-h, h, h - 0.1, h], [-h, -h + 0.1, -h, h], [h - 0.1, h, -h, h]]) p.push([boxGeo(u + a0, u + a1, v + b0, v + b1, z0, top), color]);
  p.push([boxGeo(u - h - 0.1, u + h + 0.1, v - h - 0.1, v + h + 0.1, top, top + 0.6), '#4d5560']); // machine cap
  p.push([boxGeo(u - h + 0.4, u + h - 0.4, v - h + 0.4, v + h - 0.4, z0, z0 + cab_h), '#8f969c']); // cab
  return solid(p);
}

// entrance markers at street level, from their type: a globe on a post (`pair` draws the two that flank a street
// stair, `gap` apart), or a station house pavilion (glazed box under a thin roof)
const HOUSE_GLASS = '#cfdde4';
export function entranceMarker(t, pair = false) {
  const D = t.dims, p = [];
  if (t.look === 'pavilion') {
    p.push([boxGeo(-D.w / 2, D.w / 2, -D.w / 2, D.w / 2, 0, D.h), HOUSE_GLASS]);
    p.push([boxGeo(-D.roof_w / 2, D.roof_w / 2, -D.roof_w / 2, D.roof_w / 2, D.h, D.h + D.roof_t), P.steel]);
  } else for (const at of pair ? [-D.gap / 2, D.gap / 2] : [0]) {
    p.push([new THREE.CylinderGeometry(D.post_r, D.post_r, D.post_h, 8).translate(at, D.post_h / 2, 0), P.tealDark]);
    // a half-moon globe: coloured top, milky lower half (`color_lower`)
    p.push([new THREE.SphereGeometry(D.r, 14, 5, 0, Math.PI * 2, 0, Math.PI / 2).translate(at, D.h, 0), t.color]);
    p.push([new THREE.SphereGeometry(D.r, 14, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).translate(at, D.h, 0), t.color_lower || t.color]);
  }
  return solid(p);
}
