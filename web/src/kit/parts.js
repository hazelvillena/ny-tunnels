// Kit of parts (detail system): each part is built from its real dimensions and declares its source.
// Units: feet. Spec frame (u, v, z); a run axis 'u' or 'v' says which way a linear part runs.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { shaded, solid, fine, solidMat, boxGeo, extrude, bar, SEAT } from './geom.js';
import { stairPlan, treadAt } from '../station/stairs.js';
import { handrail, railLines } from './handrails.js';
import { P, canvasTex } from '../ink.js';
import { DARK_TEXT } from '../theme.js';

export const K = {
  castIron: '#4f5d57', steel: '#5d6670', railSteel: '#8f969c', railHead: '#c9ced2', tie: '#5b4636', invert: '#77716a',
  cover: '#b39a6e', edge: '#e4b420', rub: '#2f2f31', wood: '#a8733f', stone: '#cfcac0',
  handrail: '#5f6a76', escalator: '#7f878d',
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
export function track(t, { gauge: G, third_rail_off, tie_pitch, tie_len, tie_w, tie_h, rail, rail_h, board_z }) {
  const [a, b] = t.range, len = b - a, gauge = G / 2 + 0.11, top = t.rail; // rail centre: half gauge + half head
  const at = (d) => t.axis === 'v' ? [t.at + d, a] : [a, t.at + d];
  const pieces = [];
  // invert slab between the platform walls, ties, rails
  for (const d of [-gauge, gauge]) { const [u, v] = at(d); pieces.push([extrude(rail, len, t.axis, u, v, top - rail_h), K.railSteel]); }
  const s3 = (t.dir > 0 ? 1 : -1) * (gauge + third_rail_off), [u3, v3] = at(s3);
  pieces.push([extrude([[-0.15, 0], [0.15, 0], [0.15, 0.45], [-0.15, 0.45]], len, t.axis, u3, v3, top - 0.25), K.railSteel]);
  const [uc, vc] = at(s3 + (t.dir > 0 ? 0.15 : -0.15));
  pieces.push([extrude([[-0.45, 0], [0.45, 0], [0.45, 0.08], [-0.45, 0.08]], len, t.axis, uc, vc, top + board_z), K.cover]);
  const rails = fine(pieces);
  const L = tie_len / 2, W = tie_w / 2;
  const tieGeo = shaded(t.axis === 'v' ? boxGeo(-L, L, -W, W, 0, tie_h) : boxGeo(-W, W, -L, L, 0, tie_h), K.tie);
  const n = Math.floor(len / tie_pitch), ties = new THREE.InstancedMesh(tieGeo, solidMat(), n), M = new THREE.Matrix4();
  for (let i = 0; i < n; i++) { const s = a + tie_pitch / 2 + i * tie_pitch; const [u, v] = t.axis === 'v' ? [t.at, s] : [s, t.at]; ties.setMatrixAt(i, M.makeTranslation(u, top - rail_h - tie_h, -v)); }
  return { rails, ties };
}

// running-tunnel box along a track: a floor slab under the ties and low walls on its `sides` (typology tunnel_box)
export function tunnelBox(t, { w, wall_t, floor_t, wall_h }, sides = [-1, 1]) {
  const [a, b] = t.range, half = w / 2, base = t.rail - 0.9 - floor_t;
  const box = (c0, c1, z0, z1) => t.axis === 'v' ? boxGeo(c0, c1, a, b, z0, z1) : boxGeo(a, b, c0, c1, z0, z1);
  // the walls stand for a closed tunnel cut at its roof line, so their tops are poché like any other cut
  const top = t.rail + wall_h, walls = sides.map(s => (s < 0 ? [t.at - half - wall_t, t.at - half] : [t.at + half, t.at + half + wall_t]));
  return solid([[box(t.at - half, t.at + half, base, t.rail - 0.9), P.trough],
    ...walls.map(([c0, c1]) => [box(c0, c1, base, top), P.concreteDark]), ...walls.map(([c0, c1]) => [box(c0, c1, top, top + SEAT), P.cut])]);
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
// one solid per stair: true 7 in risers and 11 in treads from stairPlan, over an underside that follows each flight and
// runs flat under each landing, `waist` ft thick all the way. `rails` are the handrail types it carries (railsOf):
// one up each side, and one between wherever a lane would be wider than `centre_rail_over`. The first and last step
// are painted in the type's `strip`.
export function stair(r, t, rails) {
  const { waist: T, rail_inset, centre_rail_over } = t.dims, color = t.tread;
  const { axis, z0, z1 } = r.ramp, [u0, v0, u1, v1] = r.rect;
  const len = axis === 'u' ? u1 - u0 : v1 - v0, wid = axis === 'u' ? v1 - v0 : u1 - u0;
  const plan = stairPlan(z1 - z0, len), H = Math.abs(z1 - z0), rise = H / plan.risers, zLow = Math.min(z0, z1), up = z1 > z0;
  const S = s => up ? s : len - s; // run position measured from the low end
  // profile from the low end: (s, z). The flat ends sit SEAT under the floors they meet: the floor owns the walking
  // surface, so no two faces share a plane (coplanar faces z-fight into a scratchy hatch in the outline pass)
  const top = [[0, zLow - SEAT]];
  for (const st of plan.steps) { const zt = zLow + st.k * rise; top.push([st.a, top.at(-1)[1]], [st.a, zt], [st.b, zt]); }
  top.push([len, zLow + H]);
  const under = underside(plan, rise, len, T).map(([s, z]) => [s, z + zLow]).reverse();
  const pts = [...top, ...under], shape = new THREE.Shape(pts.map(([s, z]) => new THREE.Vector2(S(s), z)));
  const place = x => { if (axis === 'u') x.translate(u0, 0, -v1); else { x.rotateY(Math.PI / 2); x.translate(u0, 0, -v0); } return x; };
  const prism = (sh, c0 = 0, c1 = wid) => { const g = new THREE.ExtrudeGeometry(sh, { depth: c1 - c0, bevelEnabled: false }); g.translate(0, 0, c0); return place(g); };
  const pieces = [[prism(shape), color]];
  // tread height at a run position (from the low end)
  const zAt = s => zLow + treadAt(plan, H, s, len);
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
  // its shape without the treads: what a ghost of it draws, so a flight above you is a few fine lines, not a hatch
  const plain = [[0, zLow], ...nodes, [len, zLow + H], ...under].filter(([s, z], i, a) => !i || Math.hypot(s - a[i - 1][0], z - a[i - 1][1]) > 0.01);
  const body = prism(new THREE.Shape(plain.map(([s, z]) => new THREE.Vector2(S(s), z))));
  // the walls a stair runs down between, cut low and stepped, so a flight shows its steps from behind too
  if (t.cheek) {
    const { cheek_w: w, cheek_over: o } = t.dims, line = [...top, [len, top.at(-1)[1]]].map(([s, z]) => [s, z + o]);
    const side = new THREE.Shape([...line, ...under].map(([s, z]) => new THREE.Vector2(S(s), z)));
    pieces.push([prism(side, -0.02, w), t.cheek], [prism(side, wid - w, wid + 0.02), t.cheek]);
  }
  // the painted steps: a skin over the riser and the front of the tread
  if (t.strip) for (const st of [first, last]) {
    const z = zLow + st.k * rise, e = 0.03, d = Math.min(t.dims.strip_in / 12, st.b - st.a);
    pieces.push([prism(new THREE.Shape([[st.a - e, z - rise + SEAT], [st.a - e, z + e], [st.a + d, z + e], [st.a + d, z - e], [st.a + e, z - e], [st.a + e, z - rise + SEAT]].map(([s, h]) => new THREE.Vector2(S(s), h))), 0.05, wid - 0.05), t.strip]);
  }
  const lines = railLines(wid, rail_inset, centre_rail_over), bars = side => lines.filter(l => !!l.centre === (side === 'centre')).flatMap(({ c, out }) => handrail(rails[side], {
    nodes, foot: s => zAt(s + 0.3), out, edge: rail_inset, at: (s, dc, z) => axis === 'u' ? [u0 + S(s), v1 - c - dc, z] : [u0 + c + dc, v0 + S(s), z] }));
  return { mesh: solid(pieces), rails: Object.fromEntries(['side', 'centre'].map(k => [k, bars(k)]).filter(([, p]) => p.length).map(([k, p]) => [k, fine(p)])), body, plan };
}
// the underside of a stair from its low end, `T` ft square off the line the steps' inner corners lie on: [[s, z], ...]
// with z over the foot of the stair. It turns where a flight meets a landing, so each stretch keeps its thickness
export function underside(plan, rise, len, T) {
  const first = plan.steps.find(s => !s.landing), m = rise / (first.b - first.a), e = T * (Math.hypot(1, m) - 1) / m, out = [[0, -T]];
  plan.steps.forEach((st, i) => {
    if (st.landing) return;
    if (!i || plan.steps[i - 1].landing) out.push([st.a + e, (st.k - 1) * rise - T]);
    if (!plan.steps[i + 1] || plan.steps[i + 1].landing) out.push([st.b + e, st.k * rise - T]);
  });
  const end = out.at(-1), z = plan.risers * rise - T;
  if (end[0] > len) { end[1] -= (end[0] - len) * m; end[0] = len; } else out.push([len, z]);
  return out;
}

// escalators: as many units side by side as the opening holds (`unit_w` each), on one truss. In each, the steps (their
// depth, angle and flat count from the type) fill the space between two skirts; over each skirt a solid balustrade in
// the type's `color` with a rounded end and a black handrail round its edge; decks close the rest, so nothing gapes
export function escalator(r, { step_depth: D, step_w, unit_w, angle, flat_steps, balustrade_h: rail, balustrade_t: bt, step_line: L }, color, lines) {
  const { axis, z0, z1 } = r.ramp, [u0, v0, u1, v1] = r.rect;
  const len = axis === 'u' ? u1 - u0 : v1 - v0, wid = axis === 'u' ? v1 - v0 : u1 - u0, up = z1 > z0;
  const zl = Math.min(z0, z1), zh = Math.max(z0, z1), flat = Math.min(flat_steps * D, len * 0.2);
  const S = s => up ? s : len - s;
  const ext = (prof, c0, c1, color, hole) => {
    const v2 = ([s, z]) => new THREE.Vector2(S(s), z), sh = new THREE.Shape(prof.map(v2)); if (hole) sh.holes.push(new THREE.Path(hole.map(v2)));
    const g = new THREE.ExtrudeGeometry(sh, { depth: c1 - c0, bevelEnabled: false });
    if (axis === 'u') g.translate(u0, 0, -v1 + c0); else { g.rotateY(Math.PI / 2); g.translate(u0 + c0, 0, -v0); }
    return [g, color];
  };
  const line = (o, d = 0) => [[d, zl + o], [flat, zl + o], [len - flat, zh + o], [len - d, zh + o]];
  const band = (top, bot) => [...line(top), ...line(bot).reverse()];
  // a balustrade's outline, its ends half round
  const rounded = (hi, lo, d) => { const R = (hi - lo) / 2, arc = (s, z, from) => Array.from({ length: 9 }, (_, i) => { const a = from - Math.PI * i / 8; return [s + R * Math.cos(a), z + lo + R + R * Math.sin(a)]; });
    return [...arc(d + R, zl, 1.5 * Math.PI), [flat, zl + hi], [len - flat, zh + hi], ...arc(len - d - R, zh, Math.PI / 2), [len - flat, zh + lo], [flat, zl + lo]]; };
  // steps: as many as the rise takes at the type's depth and angle, nosings on the incline line
  const n = Math.max(1, Math.round((zh - zl) / (D * Math.tan(angle * Math.PI / 180)))), d = (len - 2 * flat) / n, h = (zh - zl) / n;
  const steps = [[0, zl + 0.02]];
  for (let i = 1; i <= n; i++) steps.push([flat + i * d, zl + (i - 1) * h + 0.02], [flat + i * d, zl + i * h + (i < n ? 0.02 : 0)]);
  steps.push([len, zh]);
  const units = Math.max(1, Math.floor(wid / unit_w + 1e-6)), W = wid / units, skirt = 0.3, HR = 0.14;
  const pieces = [ext(band(-h - 0.1, -3), 0, wid, K.escalator)];                       // truss
  for (let k = 0; k < units; k++) {
    const a = k * W, B = Math.max(bt, (W - step_w) / 2);
    pieces.push(ext([...steps, ...line(-h - 0.1).reverse()], a + B, a + W - B, '#4a4f56')); // steps
    // the lines the code asks for: along both sides of the steps, and across the back of each
    if (L) { const over = [...steps.map(([s, z]) => [s, z + 0.02]), ...line(-h - 0.05).reverse()];
      for (const c of [a + B, a + W - B - L]) pieces.push(ext(over, c, c + L, lines));
      for (let i = 1; i <= n; i++) { const s = flat + i * d, z = zl + (i - 1) * h + 0.02; pieces.push(ext([[s - L, z], [s, z], [s, z + 0.03], [s - L, z + 0.03]], a + B + L, a + W - B - L, lines)); } }
    for (const [c0, c1, d0, d1] of [[a + B - bt, a + B, a, a + B], [a + W - B, a + W - B + bt, a + W - B, a + W]]) {
      pieces.push(ext(band(skirt, -h - 0.1), d0, d1, color));                             // skirt and deck, to the unit's edge
      pieces.push(ext(rounded(rail - HR, skirt - 0.05, HR + 0.3), c0, c1, color));       // balustrade
      pieces.push(ext(rounded(rail, skirt - 0.05 - HR, 0.3), c0 - 0.05, c1 + 0.05, K.rub, rounded(rail - HR, skirt - 0.05, HR + 0.3).reverse())); // handrail
    }
  }
  return { mesh: solid(pieces), body: pieces[0][0], units };
}

// a ramp: one sloping floor between two low walls
export function ramp(r, { waist, wall_t: t, wall_h: h }, color) {
  const { axis, z0, z1 } = r.ramp, [u0, v0, u1, v1] = r.rect, [a, b, c0, c1] = axis === 'u' ? [u0, u1, v0, v1] : [v0, v1, u0, u1];
  const strip = (p, q, lo, hi) => { const m = (p + q) / 2, flip = axis === 'u' ? 1 : -1, sh = new THREE.Shape([[a, z0 + lo], [b, z1 + lo], [b, z1 + hi], [a, z0 + hi]].map(([s, z]) => new THREE.Vector2(s * flip, z))), g = new THREE.ExtrudeGeometry(sh, { depth: q - p, bevelEnabled: false }); if (axis === 'u') g.translate(0, 0, -m - (q - p) / 2); else { g.rotateY(Math.PI / 2); g.translate(p, 0, 0); } return g; };
  const floor = strip(c0, c1, -waist, 0);
  return { mesh: solid([[floor, color], [strip(c0 - t, c0, -waist, h), P.concrete], [strip(c1, c1 + t, -waist, h), P.concrete]]), body: floor };
}

// guard rail around an opening at height H (from the stair type), mid rail, posts at most 4 ft apart.
// `sides` [[a, b], ...] in (u, v).
export function guard(sides, z, H, color = K.handrail, picket = 0) {
  // `picket` > 0: the NYC street-stair enclosure, close pickets under a second top rail (the band), else a mid rail
  const p = [], mid = picket ? H - 0.45 : H / 2, stood = new Set(); // two sides that meet share their corner post
  for (const [[a0, b0], [a1, b1]] of sides) {
    const L = Math.hypot(a1 - a0, b1 - b0), at = t => [a0 + (a1 - a0) * t, b0 + (b1 - b0) * t];
    p.push([bar([a0, b0, z + H], [a1, b1, z + H], 0.07), color], [bar([a0, b0, z + mid], [a1, b1, z + mid], 0.04), color]);
    const n = Math.max(1, Math.ceil(L / 4));
    for (let i = 0; i <= n; i++) { const [a, b] = at(i / n), k = `${a.toFixed(2)},${b.toFixed(2)}`; if (!stood.has(k)) p.push([bar([a, b, z], [a, b, z + H], picket ? 0.09 : 0.05, 4), color]); stood.add(k); }
    if (picket) {
      p.push([bar([a0, b0, z + 0.3], [a1, b1, z + 0.3], 0.04), color]);
      const m = Math.round(L / picket);
      for (let i = 1; i < m; i++) { const [a, b] = at(i / m); p.push([bar([a, b, z + 0.3], [a, b, z + H], 0.025, 4), color]); }
    }
  }
  return fine(p);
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
// Body from its class (library/cars.json): published length, width and height, floor at the platform's, door pairs evenly
// spaced with one window between, two trucks, roof air units lying flush. What tells the classes apart is read off a photo
// of each: its front, the lines pressed in its side, and the kind of route sign.
export const LIVERY = {
  steel: '#dde3e8', rib: '#c3cad3', band: '#2c3036', door: '#ced5dc', truck: '#2a2b2e', wheel: '#5d626c', roof: '#c6cdd4', lit: '#f7e3ae', rider: '#4b4f75', lamp: '#fff6d8', tail: '#d8392c',
  sign: '#141414', print: '#f4f4f2', amber: '#f2b233', inside: '#d9b98a', pole: '#8f969c', blue: '#2a4fa3', gold: '#d7a52a', maroon: '#8e2136', mask: '#1f2226', white: '#eef0f2',
};
const SHELL = { sill: 3.0, win: [6.7, 9.3], head: 10.1, pane: 4.6 }; // ft over the rail; the widest a window is drawn
const LETTERS = { roll: LIVERY.print, colour: LIVERY.print, led: LIVERY.amber, lcd: LIVERY.amber }; // the destination beside the bullet
// The line's bullet, once a side on every car and at both ends of the train, big enough to read (r, ft: about half as big
// again as the real sign). The owner asked for the coloured circle on every class; the real ones show it only where `sign`
// is roll or colour (docs/detail-system.md, Trains).
const BULLET = { side: 0.8, front: 0.72, top: 0.55, roof: 3.6 }; // roof: on the map symbol a train is from far off
const bullets = new Map();
// a route's bullet painted on a sign: its own colour (`colors`, the MTA's, by route), else the line's
export function dot(g, q, { colors = {}, color }, x, y, r) {
  g.fillStyle = colors[q] || color; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  g.fillStyle = DARK_TEXT.has(q) ? '#141414' : '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${r * 1.45}px Helvetica, Arial, sans-serif`; g.fillText(q, x, y + r * 0.08);
}
export function bulletTex(label, color, rim = false) {
  const key = `${label}|${color}|${rim}`;
  if (!bullets.has(key)) bullets.set(key, canvasTex(128, 128, (g, w) => {
    g.fillStyle = rim ? LIVERY.print : color; g.fillRect(0, 0, w, w); // the disc's own edge is the mesh's
    if (rim) { g.fillStyle = color; g.beginPath(); g.arc(w / 2, w / 2, w * 0.43, 0, 7); g.fill(); }
    g.fillStyle = DARK_TEXT.has(label) ? '#141414' : '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `700 ${w * (label.length > 1 ? 0.42 : 0.78) * (rim ? 0.86 : 1)}px Helvetica, Arial, sans-serif`; g.fillText(label, w / 2, w * 0.54);
  }));
  return bullets.get(key);
}
// flat things printed on a car: seen, but too thin to take the pen
const print = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.userData.fine = m.userData.flat = true; return m; };

export function cars({ n, len, w, h, doors, doorW = 50 / 24, look = {}, gangway = false, route = '#808183', label = '' }, t) {
  const gap = 1.5, { front = 'silver', sign = 'led', ribs = [] } = look, out = []; let p = [], discs = [];
  const at = (s, c) => t.axis === 'v' ? [t.at + c, s] : [s, t.at + c];
  const box = (s0, s1, c0, c1, z0, z1, col) => { const [u0, v0] = at(s0, c0), [u1, v1] = at(s1, c1); p.push([boxGeo(Math.min(u0, u1), Math.max(u0, u1), Math.min(v0, v1), Math.max(v0, v1), t.rail + z0, t.rail + z1), col]); };
  // a disc on a side (axle across the car) or on an end (axle along it)
  const disc = (s, c, z, r, d, col, end = false) => { const [u, v] = at(s, c), g = new THREE.CylinderGeometry(r, r, d, 14); (end === (t.axis === 'v')) ? g.rotateX(Math.PI / 2) : g.rotateZ(Math.PI / 2); g.translate(u, t.rail + z, -v); p.push([g, col]); };
  // a flat shape on a side (`side` -1 | 1) or an end (`f` -1 | 1), the right way round for whoever looks at it
  const flatOn = (g, s, c, z, way, end) => { const [u, v] = at(s, c); g.rotateY((t.axis === 'v') !== end ? way * Math.PI / 2 : way > 0 ? Math.PI : 0); g.translate(u, t.rail + z, -v); return g; };
  // which way along the track is to the right of someone looking at a side, and which way across it for someone facing an end
  const right = side => (t.axis === 'v' ? side : -side), rightEnd = f => (t.axis === 'v' ? -f : f);
  const k = w / 10, sec = [[-4.8, SHELL.sill], [4.8, SHELL.sill], [5, SHELL.sill + 0.4], [5, h - 1.7], [4.75, h - 0.9], [4.1, h - 0.3], [3.2, h], [-3.2, h], [-4.1, h - 0.3], [-4.75, h - 0.9], [-5, h - 1.7], [-5, SHELL.sill + 0.4]].map(([x, y]) => [x * k, y]);
  const L = n * (len + gap) - gap, dw = doorW, rnd = i => ((Math.imul(i + 1, 2654435761) >>> 8) % 1000) / 1000;

  // the end between two cars: a dark frame round the storm door, its window and handle, a corner post each side, the folding
  // gates that keep riders out of the gap, a step under the door and the drawbar. Sizes by eye: estimated
  const storm = e => {
    const W = w / 2, both = (d0, d1, a, b, z0, z1, col) => { e(d0, d1, a, b, z0, z1, col); e(d0, d1, -b, -a, z0, z1, col); };
    both(0, 0.14, 1.3, 1.5, 3.5, 10.1, LIVERY.band); e(0, 0.14, -1.5, 1.5, 9.9, 10.1, LIVERY.band);
    e(0, 0.05, -1.3, 1.3, 3.7, 9.9, LIVERY.door); e(0.05, 0.09, -0.85, 0.85, 6.7, 9.2, LIVERY.band); e(0.09, 0.12, -0.7, 0.7, 6.85, 9.05, LIVERY.lit); e(0.05, 0.16, 0.95, 1.1, 5.9, 6.4, LIVERY.band);
    both(0, 0.22, W * 0.8, W * 0.86, 3.5, 9.2, LIVERY.roof);
    for (const z of [4.4, 5.6, 6.8]) both(0.1, 0.2, 1.75, W * 0.8, z, z + 0.14, LIVERY.wheel);
    for (const x of [0.3, 0.7]) both(0.2, 0.28, 1.75 + (W * 0.8 - 1.75) * x - 0.06, 1.75 + (W * 0.8 - 1.75) * x + 0.06, 4.4, 6.94, LIVERY.wheel);
    e(0, 0.7, -W * 0.8, W * 0.8, 2.9, 3.35, LIVERY.truck); e(0, gap / 2, -0.4, 0.4, 1.8, 2.6, LIVERY.truck);
  };

  // one end of a car: a cab at the train's two ends, else a storm door between cars, or an open gangway. `f`: which way it faces
  const face = (s, f, cab) => {
    const e = (d0, d1, ...r) => box(f > 0 ? s + d0 : s - d1, f > 0 ? s + d1 : s - d0, ...r);
    if (!cab) { if (gangway) e(0, gap / 2, -w * 0.36, w * 0.36, 3.5, 10.4, LIVERY.mask); else storm(e); return; }
    const R = rightEnd(f), lead = f === t.dir, lamp = lead ? LIVERY.lamp : LIVERY.tail, across = (d0, d1, a, b, z0, z1, col) => e(d0, d1, Math.min(a * R, b * R), Math.max(a * R, b * R), z0, z1, col); // a, b: ft to the right as you face it
    const pair = (d0, d1, a, b, z0, z1, col) => { across(d0, d1, a, b, z0, z1, col); across(d0, d1, -b, -a, z0, z1, col); };
    const light = (c, z, r = 0.27, col = lamp) => { for (const x of [-c, c]) disc(s + f * 0.2, x, z, r, 0.14, col, true); };
    // the shell's own outline above `z0`, as a plate over the end
    const plate = (z0, col) => { const m = 0.96, top = sec.slice(3, 11).map(([x, y]) => [x * m, y - 0.12]), W = 5 * k * m, [u, v] = at(f > 0 ? s : s - 0.1, 0); p.push([extrude([[-W, z0], [W, z0], ...top], 0.1, t.axis, u, v, t.rail), col]); };
    const bullet = (c, z, r, d) => discs.push(flatOn(new THREE.CircleGeometry(r, 24), s + f * d, c * R, z, f, true));
    const edge = w * (front === 'blue' ? 0.37 : 0.42), win = [6.6, 9.5], bonnet = { silver: LIVERY.roof, red: LIVERY.mask, black: LIVERY.mask, blue: LIVERY.white }[front];
    plate(front === 'red' ? 6.2 : front === 'silver' ? 3.4 : 4.4, bonnet);
    if (front === 'red') { pair(0, 0.1, w * 0.2, w * 0.45, 3.5, 6.2, LIVERY.maroon); light(w * 0.33, 5.5, 0.24, LIVERY.roof); light(w * 0.33, 4.7); }
    if (front === 'black') { light(w * 0.24, 5.2); light(w * 0.36, 5.4, 0.24, LIVERY.roof); }
    if (front === 'silver') { light(w * 0.28, 5.8, 0.24, lead ? LIVERY.band : LIVERY.tail); light(w * 0.28, 4.9, 0.27, lead ? LIVERY.lamp : LIVERY.band); }
    if (front === 'blue') { across(0.1, 0.13, -w * 0.4, w * 0.4, 5.6, 10.6, LIVERY.blue); across(0.1, 0.13, -w * 0.27, w * 0.27, 3.6, 5.6, LIVERY.blue); pair(0.13, 0.17, w * 0.17, w * 0.385, 6.1, 10.2, LIVERY.mask); for (let i = 0; i < 3; i++) pair(0.13, 0.2, w * (0.285 + 0.035 * i), w * (0.315 + 0.035 * i), 4.5 + 0.4 * i, 4.85 + 0.4 * i, lamp); }
    // the door in the middle, the driver's window to the left, and to the right the bullet, a passenger's window or a blank panel
    across(0.1, 0.18, -1.3, 1.3, 3.6, 9.8, front === 'blue' ? LIVERY.blue : LIVERY.door); across(0.18, 0.22, -0.8, 0.8, 6.9, 9.0, LIVERY.lit);
    across(0.13, 0.19, -edge, -1.6, ...win, LIVERY.band); across(0.19, 0.22, -edge + 0.2, -1.8, win[0] + 0.2, win[1] - 0.2, LIVERY.lit);
    // the door's dark seam, its handle and gate, a grab rail each side and the driver's wiper: what gives a flat end its depth
    const inset = front === 'blue' ? LIVERY.gold : LIVERY.wheel; pair(0.1, 0.2, 1.3, 1.38, 3.6, 9.88, inset); across(0.1, 0.2, -1.38, 1.38, 9.8, 9.88, inset); across(0.18, 0.24, 0.95, 1.1, 5.9, 6.35, LIVERY.band);
    pair(0.1, 0.3, 1.55, 1.65, 3.7, 6.3, LIVERY.roof); across(0.22, 0.25, -(edge + 1.6) / 2 - 0.04, -(edge + 1.6) / 2 + 0.04, win[0] + 0.1, win[0] + 1.7, LIVERY.mask);
    if (front === 'red') { across(0.13, 0.19, 1.6, edge, ...win, LIVERY.band); across(0.19, 0.22, 1.8, edge - 0.2, win[0] + 0.2, win[1] - 0.2, LIVERY.lit); }
    if (front === 'silver') across(0.13, 0.19, 1.6, edge, ...win, LIVERY.sign);
    if (front === 'silver' || front === 'blue') bullet((1.6 + edge) / 2, 8.1, Math.min(front === 'blue' ? BULLET.side : BULLET.front, (edge - 1.7) / 2), 0.23);
    else { across(0.1, 0.16, -0.8, 0.8, h - 1.75, h - 0.45, LIVERY.sign); bullet(0, h - 1.1, BULLET.top, 0.2); }
    if (front === 'blue') across(0.18, 0.21, -1.2, 1.2, 9.9, 10.5, LIVERY.sign);
    e(0, 0.7, -w * 0.42, w * 0.42, 2.7, 3.3, LIVERY.truck); e(0.7, 1.6, -0.5, 0.5, 1.8, 2.7, LIVERY.truck); // anticlimber, coupler
  };

  for (let i = 0; i < n; i++) {
    const a = i * (len + gap), b = a + len; p = []; discs = [];
    const [u, v] = at(a, 0); p.push([extrude(sec, len, t.axis, u, v, t.rail), LIVERY.steel]);
    // trucks with their wheels, and the boxes slung between them
    for (const c of [a + 8.75, b - 8.75]) { box(c - 4, c + 4, -3.4, 3.4, 1.5, 2.6, LIVERY.truck); for (const e of [-3.4, 3.4]) for (const q of [-3, 3]) disc(c + q, e, 1.4, 1.35, 0.5, LIVERY.wheel); }
    for (const [q0, q1, d] of [[0.27, 0.42, 1.4], [0.45, 0.58, 1.9], [0.61, 0.73, 1.6]]) box(a + len * q0, a + len * q1, -3.7, 3.7, 3 - d, 3.0, LIVERY.truck);
    // roof: two air units with their fans, level with the roof: the published height is over everything
    for (const c of [a + len * 0.22, b - len * 0.22]) { box(c - 4, c + 4, -w * 0.26, w * 0.26, h - 0.05, h + 0.1, LIVERY.roof); for (const q of [-2, 2]) { const [fu, fv] = at(c + q, 0), g = new THREE.CylinderGeometry(1.3, 1.3, 0.08, 16); g.translate(fu, t.rail + h + 0.12, -fv); p.push([g, '#7f858f']); } }
    const door = Array.from({ length: doors }, (_, d) => a + len * (d + 0.5) / doors), open = {};
    for (const side of [-1, 1]) {
      const c0 = side * w / 2, r = right(side), on = (s0, s1, d0, d1, z0, z1, col) => box(s0, s1, c0 + side * d0, c0 + side * d1, z0, z1, col);
      // printed on the side: one face looking out, so colour with no edge of its own
      const flat = (g, s, z, d) => flatOn(g, s, c0 + side * d, z, side, false), rect = (s0, s1, d, z0, z1) => flat(new THREE.PlaneGeometry(Math.abs(s1 - s0), z1 - z0), (s0 + s1) / 2, (z0 + z1) / 2, d);
      const ink = (s0, s1, d, z0, z1, col) => p.push([rect(s0, s1, d, z0, z1), col]), dot = (s, d, z, q, col) => p.push([flat(new THREE.CircleGeometry(q, 14), s, z, d), col]);
      for (const z of ribs) ink(a + 0.4, b - 0.4, 0.02, z, z + 0.14, LIVERY.rib);
      // the R211's blue block round the first door from the cab, behind a gold line
      if (front === 'blue') for (const [x, f, cab] of [[door[0], -1, i === 0], [door.at(-1), 1, i === n - 1]]) if (cab) { const z = [SHELL.sill + 0.4, h - 1.7], g = x + f * (dw + 0.35), q = x - f * (dw + 1.1); ink(q, g, 0.025, ...z, LIVERY.blue); ink(g, g + f * 0.25, 0.03, ...z, LIVERY.gold); }
      // one lit window between doors, a narrow one at each end, riders behind some; the middle one carries the route sign
      const edges = [a + 0.9, ...door.flatMap(x => [x - dw - 0.5, x + dw + 0.5]), b - 0.9], signed = 2 * Math.floor(doors / 2);
      for (let q = 0; q < edges.length; q += 2) {
        const span = edges[q + 1] - edges[q] - 0.6, m = (edges[q] + edges[q + 1]) / 2, half = Math.min(SHELL.pane, span) / 2, [z0, z1] = SHELL.win; if (half < 0.5) continue;
        ink(m - half, m + half, 0.03, z0, z1, LIVERY.band); ink(m - half + 0.18, m + half - 0.18, 0.06, z0 + 0.18, z1 - 0.18, LIVERY.lit);
        const seed = i * 97 + q * 13 + (side > 0 ? 3 : 0);
        if (q === signed) {
          const zs = z1 - 0.95; ink(m - half + 0.1, m + half - 0.1, 0.09, zs - 0.95, z1 - 0.05, LIVERY.sign);
          if (label) discs.push(flat(new THREE.CircleGeometry(BULLET.side, 24), m - r * (half - 1.05), zs, 0.12));
          for (const [z, l] of [[zs + 0.2, 1], [zs - 0.4, 0.75]]) { const x0 = m - r * (half - 2.1); ink(...[x0, x0 + r * (2 * half - 2.6) * l].sort((x, y) => x - y), 0.12, z, z + 0.24, LETTERS[sign]); }
        } else for (const j of half > 1.5 ? [-1, 1] : [0]) if (rnd(seed + j + 1) < 0.45) { const x = m + j * half * 0.5; ink(x - 0.5, x + 0.5, 0.09, z0 + 0.18, z0 + 0.95, LIVERY.rider); dot(x, 0.09, z0 + 1.3, 0.36, LIVERY.rider); }
      }
      const gape = [];
      for (const x of door) {
        const f = dw / 2, half = Math.min(0.6, f - 0.35);
        on(x - dw, x + dw, 0, 0.05, 3.76, SHELL.head, LIVERY.band); // the pocket's dark edge
        for (const e of [-1, 1]) { on(x + e * f - f + 0.08, x + e * f + f - 0.05, 0.05, 0.12, 3.8, SHELL.head - 0.1, LIVERY.door); ink(x + e * f - half - 0.12, x + e * f + half + 0.12, 0.15, 6.1, 9.4, LIVERY.band); ink(x + e * f - half, x + e * f + half, 0.18, 6.25, 9.25, LIVERY.lit); }
        // the same door standing open: the lit car, its floor, a pole and the door's frame
        for (const [s0, s1, d, z0, z1, col] of [[x - dw + 0.1, x + dw - 0.1, 0.22, 3.8, SHELL.head - 0.1, LIVERY.lit], [x - dw + 0.1, x + dw - 0.1, 0.24, 3.8, 5, LIVERY.inside], [x - 0.08, x + 0.08, 0.26, 4.4, SHELL.head - 0.1, LIVERY.pole],
          ...[-1, 1].map(e => [x + e * dw - 0.1, x + e * dw + 0.1, 0.27, 3.8, SHELL.head, LIVERY.band]), [x - dw - 0.1, x + dw + 0.1, 0.27, SHELL.head - 0.2, SHELL.head, LIVERY.band]]) gape.push([rect(s0, s1, d, z0, z1), col]);
      }
      const m = solid(gape); m.userData.fine = m.userData.flat = true; open[side] = m;
    }
    face(a, -1, i === 0); face(b, 1, i === n - 1);
    const bulletMat = rim => new THREE.MeshBasicMaterial({ map: bulletTex(label, route, rim), transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    // far: the body alone in the route colour (a map symbol), its bullet on the roof, reading along the train
    const top = new THREE.CircleGeometry(BULLET.roof, 24).rotateX(-Math.PI / 2), [ru, rv] = at((a + b) / 2, 0); if (t.axis === 'v') top.rotateY(Math.PI / 2); top.translate(ru, t.rail + h + 0.15, -rv);
    out.push({ a, b, door, mesh: solid(p), open, badge: label ? print(mergeGeometries(discs), bulletMat(false)) : null, roof: label ? print(top, bulletMat(true)) : null,
      far: solid([[extrude(sec, len, t.axis, u, v, t.rail), route]]) });
  }
  return { cars: out, L };
}
