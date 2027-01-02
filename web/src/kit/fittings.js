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
export const shaftTop = z1 => (Math.abs(z1) > 2 ? z1 + 9 : z1 + 0.5); // a street landing's kiosk is not drawn while the street is
// what fills a shaft seen from above, so one cut by a level reads as cut, not as an empty tube
export const shaftCore = (u, v, z0, z1, { w }) => { const h = w / 2 - 0.25; return solid([[boxGeo(u - h, u + h, v - h, v + h, z0, shaftTop(z1)), '#4d5560']]); };
export function elevator(u, v, z0, z1, { w: s, cab_h, door_w, door_h }, color, doors = null, top = shaftTop(z1)) {
  const h = s / 2, p = [];
  p.push([boxGeo(u - h, u + h, v - h, v + h, z0 - 0.4, z0), '#5b6168']); // pit cap
  for (const [a, b] of [[-h, -h], [h, -h], [h, h], [-h, h]]) p.push([boxGeo(u + a - 0.2, u + a + 0.2, v + b - 0.2, v + b + 0.2, z0, top), '#4d5560']);
  for (const [a0, a1, b0, b1] of [[-h, h, -h, -h + 0.1], [-h, h, h - 0.1, h], [-h, -h + 0.1, -h, h], [h - 0.1, h, -h, h]]) p.push([boxGeo(u + a0, u + a1, v + b0, v + b1, z0, top), color]);
  p.push([boxGeo(u - h - 0.1, u + h + 0.1, v - h - 0.1, v + h + 0.1, top, top + 0.6), '#4d5560']); // machine cap
  p.push([boxGeo(u - h + 0.4, u + h - 0.4, v - h + 0.4, v + h - 0.4, z0, z0 + cab_h), '#8f969c']); // cab
  // at each landing a pair of doors in a dark frame, a lit sign over them
  if (doors) for (const z of new Set(doors.stops)) if (z + door_h < top) {
    const along = doors.side[0] === 'u', out = doors.side[1] === '1' ? 1 : -1;
    const on = (a0, a1, d, h0, h1, c) => { const q = [out * (h - 0.05), out * (h + d)].sort((a, b) => a - b); p.push([along ? boxGeo(u + q[0], u + q[1], v + a0, v + a1, z + h0, z + h1) : boxGeo(u + a0, u + a1, v + q[0], v + q[1], z + h0, z + h1), c]); };
    on(-door_w / 2 - 0.3, door_w / 2 + 0.3, 0.05, 0, door_h + 0.3, '#4d5560');
    for (const [a, b] of [[-door_w / 2, -0.05], [0.05, door_w / 2]]) on(a, b, 0.1, 0.05, door_h, '#dfe3e6');
    if (z + door_h + 1.4 < top) on(-door_w / 2, door_w / 2, 0.15, door_h + 0.5, door_h + 1.2, '#1f4f9c');
  }
  // each panel's joint, and by every landing the access sign on all four sides: which one you come from, no record says
  const face = (s, a0, a1, d, h0, h1, c) => { const u1 = s[0] === 'u', o = s[1] === '1' ? 1 : -1, q = [o * (h - 0.05), o * (h + d)].sort((a, b) => a - b); p.push([u1 ? boxGeo(u + q[0], u + q[1], v + a0, v + a1, h0, h1) : boxGeo(u + a0, u + a1, v + q[0], v + q[1], h0, h1), c]); };
  if (doors) for (const s of ['u0', 'u1', 'v0', 'v1']) {
    for (let z = z0 + SIGN.joint; z < top - 1; z += SIGN.joint) face(s, -h + 0.2, h - 0.2, 0.02, z, z + 0.12, '#8f969c');
    if (s !== doors.side) for (const z of new Set(doors.stops)) if (z + SIGN.at + SIGN.size < top) {
      const k = SIGN.size / (ACCESS.length + 4), a = -SIGN.size / 2; face(s, a, -a, 0.08, z + SIGN.at, z + SIGN.at + SIGN.size, '#1f4f9c');
      const flip = s === 'u0' || s === 'v1' ? 1 : -1; // read from outside
      ACCESS.forEach((row, y) => { for (const m of row.matchAll(/#+/g)) { const e = [m.index + 1, m.index + 1 + m[0].length].map(x => flip * ((x + 1) * k + a)).sort((x, y) => x - y); face(s, ...e, 0.12, z + SIGN.at + (ACCESS.length + 1 - y) * k, z + SIGN.at + (ACCESS.length + 2 - y) * k, '#ffffff'); } });
    }
  }
  return solid(p);
}
const SIGN = { joint: 4.6, at: 4.4, size: 2.7 }; // ft: between a shaft's panel joints; the access sign's foot over the floor, its side
const ACCESS = ['.....##.......', '....####......', '....####......', '.....##.......', '.....##.......', '.....######...', '...#.######...', '..##.##.......', '.##..#######..', '.#...########.',
  '.#........###.', '.##...#...###.', '..##.##....###', '...####....##.']; // a rider in a wheelchair, fourteen by fourteen

// an elevator on a slope (library/typology.json, ramp.inclined_elevator): a bed with two rails, the frame of a glass wall
// down each side (`cut` [ft | null, ft | null]: how low a picture cuts each, where it would stand before a cab), a doorway at both ends, and a cab with a level floor waiting at the foot, or (`up`) at the head
export function inclinedElevator(r, D, C, up = false, cut = null) {
  const { axis, z0, z1 } = r.ramp, u = axis === 'u', [a, b, c0, c1] = u ? [r.rect[0], r.rect[2], r.rect[1], r.rect[3]] : [r.rect[1], r.rect[3], r.rect[0], r.rect[2]];
  const rise = z1 > z0, len = b - a, lo = Math.min(z0, z1), k = Math.abs(z1 - z0) / len, S = s => (rise ? a + s : b - s), Z = s => lo + k * s, mid = (c0 + c1) / 2, p = []; // s: ft from the foot
  const box = (s0, s1, e0, e1, h0, h1, col) => { const [q, w] = [S(s0), S(s1)].sort((x, y) => x - y); p.push([u ? boxGeo(q, w, e0, e1, h0, h1) : boxGeo(e0, e1, q, w, h0, h1), col]); };
  const strip = (s0, s1, e0, e1, h0, h1, col) => { // a bar lying on the slope, h0 to h1 over it
    const sh = new THREE.Shape([[S(s0), Z(s0) + h0], [S(s1), Z(s1) + h0], [S(s1), Z(s1) + h1], [S(s0), Z(s0) + h1]].map(([x, z]) => new THREE.Vector2(x, z))), g = new THREE.ExtrudeGeometry(sh, { depth: e1 - e0, bevelEnabled: false });
    if (u) g.translate(0, 0, -e1); else { g.rotateY(Math.PI / 2); g.translate(e0, 0, 0); } p.push([g, col]); };
  strip(0, len, c0, c1, -D.waist, 0, C.bed);
  for (const e of [-1, 1]) strip(0, len, mid + e * D.gauge / 2 - 0.15, mid + e * D.gauge / 2 + 0.15, 0, 0.35, C.rail);
  const n = Math.max(1, Math.round(len / D.post)), t = D.wall_t;
  for (const [side, e] of [c0, c1 - t].entries()) { strip(0, len, e, e + t, 0, 0.8, C.frame); const H = cut?.[side] ?? D.wall_h; strip(0, len, e + 0.05, e + t - 0.05, H - 0.3, H, C.frame); for (let i = 0; i <= n; i++) { const s = Math.min(len - t, i * len / n); box(s, s + t, e + 0.05, e + t - 0.05, Z(s), Z(s) + H, C.frame); } }
  const doors = (s, out, z) => { const h = D.door_w / 2; box(s, s + out * 0.5, mid - h - 0.4, mid - h, z, z + D.door_h + 0.4, C.frame); box(s, s + out * 0.5, mid + h, mid + h + 0.4, z, z + D.door_h + 0.4, C.frame); box(s, s + out * 0.5, mid - h, mid + h, z + D.door_h, z + D.door_h + 0.4, C.frame);
    for (const [x, y] of [[-h, -0.05], [0.05, h]]) box(s + out * 0.15, s + out * 0.35, mid + x, mid + y, z + 0.05, z + D.door_h, C.steel); };
  doors(0, 1, lo); doors(len, -1, Z(len));
  const s0 = up ? len - D.cab_l - 1 : 1, s1 = s0 + D.cab_l, f = Z(s1) + 0.5, [e0, e1] = [c0 + 0.7, c1 - 0.7]; // its floor clears the bed at the uphill end
  box(s0, s1, e0, e1, f, f + D.cab_h, C.steel); box(s0 - 0.1, s1 + 0.1, e0 - 0.1, e1 + 0.1, f + D.cab_h, f + D.cab_h + 0.4, C.frame);
  for (const s of [s0 + 0.4, s1 - 1]) box(s, s + 0.6, e0 + 0.4, e1 - 0.4, Z(s), f, C.frame); // the frame that holds it level
  for (const [s, d] of [[s0, -1], [s1, 1]]) box(s, s + d * 0.08, mid - D.door_w / 2, mid + D.door_w / 2, f + 0.1, f + D.door_h, C.glass);
  return { mesh: solid(p), body: p[0][0] };
}

// a stone elevator house over the hall `rect` at street level: rough walls, arched openings between piers on its long
// sides, a door on the short ones, and a hipped slate roof
export function lodge([u0, v0, u1, v1], { dims: D, colors: C }) {
  const p = [], T = 1.3, long = u1 - u0 >= v1 - v0, [a0, a1, b0, b1] = [u0 - T, u1 + T, v0 - T, v1 + T], O = D.over, H = D.h, inset = Math.min(a1 - a0, b1 - b0) / 2;
  const box = (...x) => boxGeo(...x), W = D.wall_t;
  p.push([box(a0 - W, a1 + W, b0 - W, b0, 0, H), C.stone], [box(a0 - W, a1 + W, b1, b1 + W, 0, H), C.stone], [box(a0 - W, a0, b0, b1, 0, H), C.stone], [box(a1, a1 + W, b0, b1, 0, H), C.stone]);
  // an opening on the outside of a side: `along` its middle, half width w, to the height its arch reaches
  const arch = (side, along, w, h, col, d) => {
    const s = new THREE.Shape(); s.moveTo(-w, 0); s.lineTo(w, 0); s.lineTo(w, h - w * 0.6); s.absellipse(0, h - w * 0.6, w, w * 0.6, 0, Math.PI, false); s.lineTo(-w, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 10 }), [kind, end] = [side[0], side[1] === '1' ? 1 : -1];
    if (kind === 'v') { if (end > 0) g.rotateY(Math.PI); g.translate(along, 0, end > 0 ? -(b1 + W) : -(b0 - W)); } else { g.rotateY(end * Math.PI / 2); g.translate(end > 0 ? a1 + W : a0 - W, 0, -along); }
    p.push([g, col]);
  };
  const [lo, hi, sides, ends] = long ? [a0, a1, ['v0', 'v1'], ['u0', 'u1']] : [b0, b1, ['u0', 'u1'], ['v0', 'v1']], bay = (hi - lo) / D.bays, pier = D.pier_w / 2;
  for (const s of sides) {
    for (let i = 0; i < D.bays; i++) arch(s, lo + bay * (i + 0.5), bay / 2 - D.pier_w, D.arch_h, C.glass, 0.12);
    for (let i = 0; i <= D.bays; i++) { const c = Math.min(hi - pier, Math.max(lo + pier, lo + bay * i)), out = 0.7, [q0, q1] = s[1] === '0' ? [(long ? b0 : a0) - W - out, (long ? b0 : a0) - W] : [(long ? b1 : a1) + W, (long ? b1 : a1) + W + out]; p.push([long ? box(c - pier, c + pier, q0, q1, 0, H - 0.8) : box(q0, q1, c - pier, c + pier, 0, H - 0.8), C.pier]); }
  }
  for (const s of ends) arch(s, long ? (b0 + b1) / 2 : (a0 + a1) / 2, 3, D.door_h, C.glass, 0.12);
  // the roof: four slopes to a ridge along the long side
  const e = [a0 - W - O, a1 + W + O, b0 - W - O, b1 + W + O], z = H, t = H + D.roof_rise, k = inset + W + O, mid = long ? (e[2] + e[3]) / 2 : (e[0] + e[1]) / 2;
  const R = long ? [[e[0] + k, mid, t], [e[1] - k, mid, t]] : [[mid, e[2] + k, t], [mid, e[3] - k, t]], c = [[e[0], e[2], z], [e[1], e[2], z], [e[1], e[3], z], [e[0], e[3], z]];
  const faces = long ? [[c[0], c[1], R[1], R[0]], [c[1], c[2], R[1]], [c[2], c[3], R[0], R[1]], [c[3], c[0], R[0]]] : [[c[0], c[1], R[0]], [c[1], c[2], R[1], R[0]], [c[2], c[3], R[1]], [c[3], c[0], R[0], R[1]]], pos = [];
  for (const f of faces) for (let i = 2; i < f.length; i++) for (const [u, v, h] of [f[0], f[i - 1], f[i]]) pos.push(u, h, -v);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  p.push([g, C.roof], [box(e[0], e[1], e[2], e[3], z - 0.5, z), C.pier]);
  return solid(p.map(([x, col]) => [x.index ? x.toNonIndexed() : x, col]));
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
