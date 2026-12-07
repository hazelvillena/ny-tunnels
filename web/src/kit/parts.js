// Kit of parts (detail system): each part is built from its real dimensions and declares its source.
// Units: feet. Spec frame (u, v, z); a run axis 'u' or 'v' says which way a linear part runs.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { shaded, solid, solidMat, boxGeo, extrude, bar, SEAT } from './geom.js';
import { stairPlan } from '../station/stairs.js';
import { P } from '../ink.js';

export const K = {
  castIron: '#4f5d57', steel: '#5d6670', railSteel: '#8f969c', railHead: '#c9ced2', tie: '#5b4636', invert: '#77716a',
  cover: '#b39a6e', edge: '#e4b420', rub: '#2f2f31', wood: '#a8733f', stone: '#cfcac0',
  handrail: '#9aa3a8', escalator: '#7f878d',
};

// ---------- columns ----------
// IRT 1904–08: round cast-iron Doric columns, 15 ft apart (LPC LP-1096; Wikipedia). Proportions estimated.
const SHAFT_R = 0.42; // ft, at the foot of the shaft (the band sleeves it)
// how thick a column is where things are fixed to it (a plate both sides, a band)
export const columnDepth = (look, w) => look === 'doric' ? 2 * SHAFT_R : w;
function doricGeo(h, w) {
  const r0 = SHAFT_R, r1 = 0.36, pts = [[0, 0], [0.62, 0], [0.62, 0.35], [0.5, 0.35], [0.48, 0.5], [r0, 0.6], [r1, h - 1.0], [0.4, h - 0.9], [0.55, h - 0.55], [0.58, h - 0.45], [0, h - 0.45]].map(([x, y]) => new THREE.Vector2(x, y));
  const lathe = new THREE.LatheGeometry(pts, 16);
  const abacus = new THREE.BoxGeometry(w, 0.45, w); abacus.translate(0, h - 0.225, 0);
  const plinth = new THREE.BoxGeometry(w, 0.3, w); plinth.translate(0, 0.15, 0);
  return mergeGeometries([lathe.toNonIndexed(), abacus.toNonIndexed(), plinth.toNonIndexed()]);
}
// steel H column, 10 in flanges (typical; estimated)
function hBeamGeo(h, d = 0.85, bf = 0.85, tf = 0.07, tw = 0.05) {
  const s = new THREE.Shape([[-bf / 2, -d / 2], [bf / 2, -d / 2], [bf / 2, -d / 2 + tf], [tw / 2, -d / 2 + tf], [tw / 2, d / 2 - tf], [bf / 2, d / 2 - tf], [bf / 2, d / 2], [-bf / 2, d / 2], [-bf / 2, d / 2 - tf], [-tw / 2, d / 2 - tf], [-tw / 2, -d / 2 + tf], [-bf / 2, -d / 2 + tf]].map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  return g;
}
// a row of columns as one instanced mesh; `type` 'doric' | 'h', `w` its plinth or flange width; `run` axis the flanges
// face along; `band` {z0, z1, color} a painted band over the shaft (heights from the column foot)
export function columns(points, z0, z1, type, w, color, run = 'v', band = null) {
  const h = z1 - z0, parts = [shaded(type === 'doric' ? doricGeo(h, w) : hBeamGeo(h, w, w), color)];
  if (band) parts.push(shaded(type === 'doric' ? new THREE.CylinderGeometry(SHAFT_R + 0.01, SHAFT_R + 0.01, band.z1 - band.z0, 16).translate(0, (band.z0 + band.z1) / 2, 0)
    : new THREE.BoxGeometry(w + 0.04, band.z1 - band.z0, w + 0.04).translate(0, (band.z0 + band.z1) / 2, 0), band.color));
  const geo = mergeGeometries(parts);
  if (type === 'h' && run === 'u') geo.rotateY(Math.PI / 2);
  const m = new THREE.InstancedMesh(geo, solidMat(), points.length), M = new THREE.Matrix4();
  points.forEach(([u, v], i) => m.setMatrixAt(i, M.makeTranslation(u, z0, -v)));
  m.userData.kit = true;
  return m;
}

// ---------- track ----------
// running rails at `gauge`, ties `tie_pitch` apart in a concrete invert, a top-contact third rail `third_rail_off`
// outside the gauge with a wooden cover board, on the side `dir` (estimated per track). Dims: typology track type.
const RAIL = [[-0.23, 0], [0.23, 0], [0.23, 0.07], [0.04, 0.12], [0.04, 0.36], [0.11, 0.4], [0.11, 0.5], [-0.11, 0.5], [-0.11, 0.4], [-0.04, 0.36], [-0.04, 0.12], [-0.23, 0.07]];
export function track(t, { gauge: G, third_rail_off, tie_pitch, tie_len, tie_w, tie_h }) {
  const [a, b] = t.range, len = b - a, gauge = G / 2 + 0.11, top = t.rail; // rail centre: half gauge + half head
  const at = (d) => t.axis === 'v' ? [t.at + d, a] : [a, t.at + d];
  const pieces = [];
  // invert slab between the platform walls, ties, rails
  for (const d of [-gauge, gauge]) { const [u, v] = at(d); pieces.push([extrude(RAIL, len, t.axis, u, v, top - 0.5), K.railSteel]); }
  const s3 = (t.dir > 0 ? 1 : -1) * (gauge + third_rail_off), [u3, v3] = at(s3);
  pieces.push([extrude([[-0.15, 0], [0.15, 0], [0.15, 0.45], [-0.15, 0.45]], len, t.axis, u3, v3, top - 0.25), K.railSteel]);
  const [uc, vc] = at(s3 + (t.dir > 0 ? 0.15 : -0.15));
  pieces.push([extrude([[-0.45, 0], [0.45, 0], [0.45, 0.08], [-0.45, 0.08]], len, t.axis, uc, vc, top + 0.55), K.cover]);
  const rails = solid(pieces);
  const L = tie_len / 2, W = tie_w / 2;
  const tieGeo = shaded(t.axis === 'v' ? boxGeo(-L, L, -W, W, 0, tie_h) : boxGeo(-W, W, -L, L, 0, tie_h), K.tie);
  const n = Math.floor(len / tie_pitch), ties = new THREE.InstancedMesh(tieGeo, solidMat(), n), M = new THREE.Matrix4();
  for (let i = 0; i < n; i++) { const s = a + tie_pitch / 2 + i * tie_pitch; const [u, v] = t.axis === 'v' ? [t.at, s] : [s, t.at]; ties.setMatrixAt(i, M.makeTranslation(u, top - 0.5 - tie_h, -v)); }
  return { rails, ties };
}

// running-tunnel box along a track: a floor slab under the ties and two low side walls (typology tunnel_box)
export function tunnelBox(t, { w, wall_t, floor_t, wall_h }) {
  const [a, b] = t.range, half = w / 2, base = t.rail - 0.9 - floor_t;
  const box = (c0, c1, z0, z1) => t.axis === 'v' ? boxGeo(c0, c1, a, b, z0, z1) : boxGeo(a, b, c0, c1, z0, z1);
  // the walls stand for a closed tunnel cut at its roof line, so their tops are poché like any other cut
  const top = t.rail + wall_h, walls = [[t.at - half - wall_t, t.at - half], [t.at + half, t.at + half + wall_t]];
  return solid([[box(t.at - half, t.at + half, base, t.rail - 0.9), P.trough],
    ...walls.map(([c0, c1]) => [box(c0, c1, base, top), P.concreteDark]), ...walls.map(([c0, c1]) => [box(c0, c1, top, top + SEAT), P.ink])]);
}

// ---------- platform edge ----------
// 24 in yellow detectable warning strip (ADA) and a dark rubbing board on the edge face
export function platformEdge(rect, side, z, { w, rub: rb }) {
  const [u0, v0, u1, v1] = rect, p = [];
  if (side === 'u0') p.push([boxGeo(u0, u0 + w, v0, v1, z, z + 0.05), K.edge], [boxGeo(u0 - 0.08, u0, v0, v1, z - rb, z), K.rub]);
  if (side === 'u1') p.push([boxGeo(u1 - w, u1, v0, v1, z, z + 0.05), K.edge], [boxGeo(u1, u1 + 0.08, v0, v1, z - rb, z), K.rub]);
  if (side === 'v0') p.push([boxGeo(u0, u1, v0, v0 + w, z, z + 0.05), K.edge], [boxGeo(u0, u1, v0 - 0.08, v0, z - rb, z), K.rub]);
  if (side === 'v1') p.push([boxGeo(u0, u1, v1 - w, v1, z, z + 0.05), K.edge], [boxGeo(u0, u1, v1, v1 + 0.08, z - rb, z), K.rub]);
  return solid(p);
}

// ---------- furniture (positions are artistic; forms follow the MTA wood bench and steel can) ----------
export function bench(u, v, z, run, { len: L, seat_h: sh, back_h: bh }) {
  const p = [], box = (s0, s1, c0, c1, z0, z1) => run === 'v' ? boxGeo(u + c0, u + c1, v + s0, v + s1, z + z0, z + z1) : boxGeo(u + s0, u + s1, v + c0, v + c1, z + z0, z + z1);
  for (const s of [-L / 2 + 0.6, L / 2 - 0.6]) p.push([box(s - 0.08, s + 0.08, -0.6, 0.6, 0, sh - 0.05), K.steel]);
  for (let i = 0; i < 4; i++) p.push([box(-L / 2, L / 2, -0.62 + i * 0.32, -0.38 + i * 0.32, sh - 0.05, sh + 0.05), K.wood]);
  const slat = (bh - sh - 0.35) / 3;
  for (let i = 0; i < 3; i++) p.push([box(-L / 2, L / 2, 0.62, 0.7, sh + 0.35 + i * slat, sh + 0.6 + i * slat), K.wood]);
  for (let s = -L / 2 + 2; s < L / 2 - 1; s += 2) p.push([box(s - 0.06, s + 0.06, -0.55, 0.55, sh + 0.05, sh + 0.8), K.wood]); // seat dividers (oak, as in the photo)
  return solid(p);
}
// the MTA platform can: a black drum under a shallow domed lid; `color` from its type
export function bin(u, v, z, { r, h }, color) {
  const c = new THREE.CylinderGeometry(r, r - 0.05, h - 0.25, 14); c.translate(u, z + (h - 0.25) / 2, -v);
  const lid = new THREE.SphereGeometry(r + 0.04, 14, 4, 0, Math.PI * 2, 0, Math.PI / 2); lid.scale(1, 0.25 / (r + 0.04), 1); lid.translate(u, z + h - 0.25, -v);
  return solid([[c, color], [lid, color]]);
}

// ---------- stairs ----------
// one solid per stair: true 7 in risers and 11 in treads from stairPlan, a sloped soffit under it (no slats),
// handrails 3 ft over the nosing line on both sides, extending 1 ft past the ends, posts at most 5 ft apart,
// and a centre rail on stairs wider than 7 ft 4 in (88 in).
export function stair(r, color, { rail_h: RH, post_max, centre_rail_over }) {
  const { axis, z0, z1 } = r.ramp, [u0, v0, u1, v1] = r.rect;
  const len = axis === 'u' ? u1 - u0 : v1 - v0, wid = axis === 'u' ? v1 - v0 : u1 - u0;
  const plan = stairPlan(z1 - z0, len), H = Math.abs(z1 - z0), rise = H / plan.risers, zLow = Math.min(z0, z1), up = z1 > z0;
  const S = s => up ? s : len - s; // run position measured from the low end
  // profile from the low end: (s, z). The flat ends sit SEAT under the floors they meet: the floor owns the walking
  // surface, so no two faces share a plane (coplanar faces z-fight into a scratchy hatch in the outline pass)
  const top = [[0, zLow - SEAT]];
  for (const st of plan.steps) { const zt = zLow + st.k * rise; top.push([st.a, top.at(-1)[1]], [st.a, zt], [st.b, zt]); }
  top.push([len, zLow + H]);
  const T = 0.75, pts = [...top, [len, zLow + H - T], [plan.steps[0].a + 1, zLow - T + 0.2], [0, zLow - T]];
  const shape = new THREE.Shape(pts.map(([s, z]) => new THREE.Vector2(S(s), z)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: wid, bevelEnabled: false });
  if (axis === 'u') g.translate(u0, 0, -v1); else { g.rotateY(Math.PI / 2); g.translate(u0, 0, -v0); }
  const pieces = [[g, color]];
  // tread height at a run position (from the low end)
  const zAt = s => { let z = zLow; for (const st of plan.steps) if (s >= st.a - 1e-6) z = zLow + st.k * rise; return s >= len - 0.01 ? zLow + H : z; };
  // nosing line nodes per flight, landings flat, 1 ft extensions
  const nodes = [], first = plan.steps[0], last = plan.steps.at(-1);
  nodes.push([Math.max(0, first.a - 1), zLow + rise]);
  for (let i = 0; i < plan.steps.length; i++) {
    const st = plan.steps[i], zt = zLow + st.k * rise;
    if (st.landing) { nodes.push([st.a, zt], [st.b, zt + rise]); continue; }
    if (i === 0 || plan.steps[i - 1].landing) nodes.push([st.a, zt]);
    if (i === plan.steps.length - 1 || plan.steps[i + 1].landing) nodes.push([st.a, zt]);
  }
  nodes.push([Math.min(len, last.b + 1), zLow + H]);
  const rails = [0.3, wid - 0.3]; if (wid > centre_rail_over) rails.push(wid / 2);
  for (const c of rails) {
    const P = (s, z) => axis === 'u' ? [u0 + S(s), v1 - c, z] : [u0 + c, v0 + S(s), z];
    for (let i = 0; i < nodes.length - 1; i++) {
      const [sa, za] = nodes[i], [sb, zb] = nodes[i + 1];
      if (sb - sa < 0.01) continue;
      pieces.push([bar(P(sa, za + RH), P(sb, zb + RH), 0.07), K.handrail]);
    }
    // posts at most 5 ft apart, landing on the tread below
    const s0 = nodes[0][0], s1 = nodes.at(-1)[0], n = Math.max(1, Math.ceil((s1 - s0) / post_max));
    for (let k = 0; k <= n; k++) {
      const s = s0 + (s1 - s0) * k / n, zr = railZ(nodes, s) + RH;
      pieces.push([bar(P(s, zAt(s + 0.3)), P(s, zr), 0.045), K.handrail]);
    }
  }
  return { mesh: solid(pieces.slice(0, 1)), rails: solid(pieces.slice(1)), body: g, plan };
}
function railZ(nodes, s) {
  for (let i = 0; i < nodes.length - 1; i++) { const [a, za] = nodes[i], [b, zb] = nodes[i + 1]; if (s <= b + 1e-6) return b - a < 1e-6 ? zb : za + (zb - za) * (s - a) / (b - a); }
  return nodes.at(-1)[1];
}

// escalator: a truss with flat steps at both landings and real steps on the incline (depth, angle, flat count and
// balustrade height from the type), balustrade panels in the type's `color` rising from the steps, black handrails
export function escalator(r, { step_depth: D, angle, flat_steps, balustrade_h: rail }, color) {
  const { axis, z0, z1 } = r.ramp, [u0, v0, u1, v1] = r.rect;
  const len = axis === 'u' ? u1 - u0 : v1 - v0, wid = axis === 'u' ? v1 - v0 : u1 - u0, up = z1 > z0;
  const zl = Math.min(z0, z1), zh = Math.max(z0, z1), flat = Math.min(flat_steps * D, len * 0.2);
  const S = s => up ? s : len - s;
  const ext = (prof, c0, c1, color) => {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(prof.map(([s, z]) => new THREE.Vector2(S(s), z))), { depth: c1 - c0, bevelEnabled: false });
    if (axis === 'u') g.translate(u0, 0, -v1 + c0); else { g.rotateY(Math.PI / 2); g.translate(u0 + c0, 0, -v0); }
    return [g, color];
  };
  const line = (o, d = 0) => [[0, zl + o], [flat, zl + o], [len - flat, zh + o], [len, zh + o]].map(([s, z], i) => [s + (i === 0 ? d : i === 3 ? -d : 0), z]);
  const band = (top, bot) => [...line(top), ...line(bot).reverse()];
  // steps: as many as the rise takes at the type's depth and angle, nosings on the incline line
  const n = Math.max(1, Math.round((zh - zl) / (D * Math.tan(angle * Math.PI / 180)))), d = (len - 2 * flat) / n, h = (zh - zl) / n;
  const steps = [[0, zl + 0.02]];
  for (let i = 1; i <= n; i++) steps.push([flat + i * d, zl + (i - 1) * h + 0.02], [flat + i * d, zl + i * h + 0.02]);
  steps.push([len, zh + 0.02]);
  const B = 0.6;
  const pieces = [
    ext(band(-h - 0.1, -3), 0, wid, K.escalator),                       // truss
    ext([...steps, ...line(-h - 0.1).reverse()], B, wid - B, '#3b3f45'), // steps
  ];
  for (const [c0, c1] of [[0.15, 0.3], [wid - 0.3, wid - 0.15]]) {
    pieces.push(ext(band(rail - 0.15, 0.05), c0, c1, color));         // balustrade
    pieces.push(ext(band(rail, rail - 0.15), c0 - 0.06, c1 + 0.06, K.rub)); // handrail
  }
  const body = pieces[0][0];
  return { mesh: solid(pieces), body };
}

// guard rail around an opening at height H (from the stair type), mid rail, posts at most 4 ft apart.
// `sides` [[a, b], ...] in (u, v).
export function guard(sides, z, H, color = K.handrail, picket = 0) {
  // `picket` > 0: the NYC street-stair enclosure, close pickets under a second top rail (the band), else a mid rail
  const p = [], mid = picket ? H - 0.45 : H / 2;
  for (const [[a0, b0], [a1, b1]] of sides) {
    const L = Math.hypot(a1 - a0, b1 - b0), at = t => [a0 + (a1 - a0) * t, b0 + (b1 - b0) * t];
    p.push([bar([a0, b0, z + H], [a1, b1, z + H], 0.07), color], [bar([a0, b0, z + mid], [a1, b1, z + mid], 0.04), color]);
    const n = Math.max(1, Math.ceil(L / 4));
    for (let i = 0; i <= n; i++) { const [a, b] = at(i / n); p.push([bar([a, b, z], [a, b, z + H], picket ? 0.09 : 0.05, 4), color]); }
    if (picket) {
      p.push([bar([a0, b0, z + 0.3], [a1, b1, z + 0.3], 0.04), color]);
      const m = Math.round(L / picket);
      for (let i = 1; i < m; i++) { const [a, b] = at(i / m); p.push([bar([a, b, z + 0.3], [a, b, z + H], 0.025, 4), color]); }
    }
  }
  return solid(p);
}
// the three closed sides of a stair or hole rect, leaving open the end at `open` ('u0' | 'u1' | 'v0' | 'v1')
export function threeSides([u0, v0, u1, v1], open) {
  const s = { u0: [[u0, v0], [u0, v1]], u1: [[u1, v0], [u1, v1]], v0: [[u0, v0], [u1, v0]], v1: [[u0, v1], [u1, v1]] };
  return Object.entries(s).filter(([k]) => k !== open).map(([, e]) => e);
}

// ---------- track bed ----------
// concrete invert between the trough floor and the ties
export function invert(t, floor) {
  const [a, b] = t.range, z1 = t.rail - 0.95;
  if (z1 - floor < 0.05) return null;
  return solid([[t.axis === 'v' ? boxGeo(t.at - 4, t.at + 4, a, b, floor, z1) : boxGeo(a, b, t.at - 4, t.at + 4, floor, z1), K.invert]]);
}

// ---------- subway cars ----------
// Body from its class: length, width and height (Wikipedia rolling stock; R211 spec sheet), floor 3.76 ft over the
// rail (level boarding), door pairs evenly spaced, two trucks, roof air units seated on the roof. Liveries are the
// real ones: plain stainless with a black window band, except the R211's blue stripe with gold (MTA).
export const LIVERY = {
  steel: '#c5cace', band: '#2c3036', door: '#b4babf', glass: '#3a4250', truck: '#2a2b2e', roof: '#aab0b6', cab: '#2c3036',
  R211: { stripe: '#2a5aa8', trim: '#d7a52a' },
};
export function cars({ n, len, w, h, doors, doorW = 50 / 12, id, route = '#808183' }, t) {
  const gap = 1.5, liv = LIVERY[id?.slice(0, 4)] || null; let p = [];
  const out = [];
  const at = (s, c) => t.axis === 'v' ? [t.at + c, s] : [s, t.at + c];
  const box = (s0, s1, c0, c1, z0, z1, col) => { const [u0, v0] = at(s0, c0), [u1, v1] = at(s1, c1); p.push([boxGeo(Math.min(u0, u1), Math.max(u0, u1), Math.min(v0, v1), Math.max(v0, v1), t.rail + z0, t.rail + z1), col]); };
  const k = w / 10, sec = [[-5, 3.0], [5, 3.0], [5, h - 1.5], [4.6, h - 0.6], [3.8, h], [-3.8, h], [-4.6, h - 0.6], [-5, h - 1.5]].map(([x, y]) => [x * k, y]);
  const L = n * (len + gap) - gap;
  for (let i = 0; i < n; i++) {
    const a = i * (len + gap), b = a + len; p = [];
    const [u, v] = at(a, 0); p.push([extrude(sec, len, t.axis, u, v, t.rail), LIVERY.steel]);
    // trucks and under-car boxes
    for (const c of [a + 8.75, b - 8.75]) box(c - 4, c + 4, -3.2, 3.2, 0.2, 2.8, LIVERY.truck);
    box(a + 14, b - 14, -3.6, 3.6, 2.4, 3.0, LIVERY.truck);
    // roof air units
    for (const c of [a + len * 0.22, b - len * 0.22]) box(c - 3, c + 3, -w * 0.22, w * 0.22, h - 0.05, h + 0.8, LIVERY.roof);
    // both sides: window band, doors with windows, the R211 stripe
    for (const side of [-1, 1]) {
      const c0 = side * w / 2, c1 = c0 + side * 0.08, [lo, hi] = side > 0 ? [c0, c1] : [c1, c0];
      box(a + 1, b - 1, lo, hi, 6.6, 9.4, LIVERY.band);
      if (liv) { box(a + 0.5, b - 0.5, lo, hi, 5.4, 6.0, liv.stripe); box(a + 0.5, b - 0.5, lo, hi, 6.0, 6.15, liv.trim); }
      const c2 = c1 + side * 0.08, [lo2, hi2] = side > 0 ? [c1, c2] : [c2, c1];
      // side route signs near each end, lit in the route colour (MTA)
      for (const s of [a + 3, b - 4]) box(s, s + 1, lo2, hi2, 8.2, 9.2, route);
      for (let d = 0; d < doors; d++) {
        const dx = a + len * (d + 0.5) / doors;
        box(dx - doorW, dx + doorW, lo2, hi2, 3.76, 10.1, LIVERY.door);
        for (const e of [-1, 1]) box(dx + e * doorW / 2 - 0.8, dx + e * doorW / 2 + 0.8, side > 0 ? hi2 : lo2 - 0.08, side > 0 ? hi2 + 0.08 : lo2, 6.9, 9.3, LIVERY.glass);
        box(dx - 0.03, dx + 0.03, side > 0 ? hi2 : lo2 - 0.08, side > 0 ? hi2 + 0.08 : lo2, 3.76, 10.1, LIVERY.band);
      }
    }
    // cab window and route sign on the train's two ends
    if (i === 0) { box(-0.08, 0, -w * 0.38, w * 0.38, 6.8, 9.4, LIVERY.cab); box(-0.12, 0.04, w * 0.1, w * 0.3, 9.6, 10.6, route); }
    if (i === n - 1) { box(L, L + 0.08, -w * 0.38, w * 0.38, 6.8, 9.4, LIVERY.cab); box(L - 0.04, L + 0.12, w * 0.1, w * 0.3, 9.6, 10.6, route); }
    // far: the body alone in the route colour (a map symbol)
    out.push({ a, b, mesh: solid(p), far: solid([[extrude(sec, len, t.axis, u, v, t.rail), route]]) });
  }
  return { cars: out, L };
}
