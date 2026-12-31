// What a vertical cut slices, as flat geometry in the plane of the cut (x along it, z up): a grid of every edge, each
// cell one thing, so nothing is filled twice and a line falls only where one thing meets another. Roofs are drawn as
// they were built (library/tunnel.json `roof.*`): jack arches between steel beams, one vault, or a flat slab.
import { banks } from './bank.js';
import { ringOf, laid, slice } from '../core/shape.js';
import { tunnelOf } from './tunnels.js';
import { bent } from '../core/bend.js';
import { stairPlan } from './stairs.js';

export const AIR = 0, EARTH = 1, SOLID = 2, OPEN = 3, HOLLOW = 4;
const STEPS = 12, HEADROOM = 8, BED = 1.5; // clear height drawn over a stair; the trackbed's depth, as the pipeline lays it out (pipeline/template.py)
const over = (a, b) => a[0] < b[2] - 0.01 && a[2] > b[0] + 0.01;

// the tracks the cut crosses: where each stands in it, and its dims (library/typology.json track)
export function tracksAt(spec, axis, at) {
  const sp = spec.frame?.bend, dims = Object.values(spec.types?.track || {})[0]?.dims;
  return dims ? spec.tracks.filter(t => t.axis === axis && at > t.range[0] && at < t.range[1]).map(t => ({ t, dims, x: sp ? bent(sp, t.at, at)[0] : t.at, bed: t.rail - dims.rail_h - dims.plate_t, open: /^(elevated|open)$/.test(spec.lines[t.line].structure) })) : [];
}

export function profile(spec, nav, axis, at, [a0, a1], bottom) {
  // the sizes of the structure (library/typology.json tunnel_box)
  const { w: CLEAR, clear_h: HIGH, wall_t: WALL, floor_t: FLOOR, roof_t: ROOF, roof_cover: COVER, deck_t: DECK, pier_t: PIER, pier_pitch: PIERS, beam_flange: FLANGE } = Object.values(spec.types.tunnel_box)[0].dims;
  const sp = spec.frame?.bend || null, through = r => slice(laid(ringOf(r), sp), axis, at);
  const ground = groundAt(spec, axis, at, [a0, a1]);
  const open = [], solid = ground ? ground.flat.map(([p, q]) => [p, -2, q, 0]) : [[a0, -2, a1, 0]], slabs = [], hollow = [], boxes = [], flights = [], girders = [], stages = [], drains = [];
  const rooms = nav.rooms.filter(r => !r.mate && r.kind !== 'street'), tracks = tracksAt(spec, axis, at);
  for (const { x, bed, dims: d, open: el } of tracks) if (!el) drains.push([x - d.trough_w / 2, bed - d.trough_d, x + d.trough_w / 2, bed]); // the drain between the rails
  open.push(...drains);
  for (const r of rooms) for (const [x0, x1] of through(r)) {
    if (r.shell) { const top = r.z + r.ceil; open.push([x0, r.z, x1, top]); solid.push([x0 - WALL, r.z - ROOF, x1 + WALL, r.z]); boxes.push({ r: [x0, r.z, x1, top], roof: null, room: r }); }
    if (r.ramp && !r.turn && r.ramp.axis !== axis && x1 - x0 > 0.5) flights.push(...shafts(r, x0, x1, ROOF));
    // a flight that crosses the cut is met at one height, in its own shaft
    if (r.ramp && !r.turn && r.ramp.axis === axis) { const k = axis === 'v' ? 1 : 0, f = (at - r.rect[k]) / (r.rect[k + 2] - r.rect[k]), z = r.ramp.z0 + (r.ramp.z1 - r.ramp.z0) * f; if (z < 0) { open.push([x0, z, x1, z + HEADROOM]); solid.push([x0 - WALL, z - DECK, x1 + WALL, Math.min(z + HEADROOM + ROOF, 0)]); } }
  }
  // a line in an open cut: sky down to its tracks, under whatever is built across it
  for (const s of spec.shells) if (spec.lines[s.line].structure === 'open' && s.floor < 0) for (const [x0, x1] of through(s)) {
    const bed = Math.min(...tracks.filter(k => k.t.line === s.line && k.x > x0 && k.x < x1).map(k => k.bed)), z0 = Number.isFinite(bed) ? bed : s.floor - BED;
    const over = rooms.filter(r => !r.ramp && r.z > s.ceil && r.z < 1).flatMap(r => through(r).map(([p, q]) => [Math.max(p, x0), Math.min(q, x1), r.z - BED])).filter(([p, q]) => q > p), at = [...new Set([x0, x1, ...over.flatMap(([p, q]) => [p, q])])].sort((p, q) => p - q);
    for (let i = 1; i < at.length; i++) open.push([at[i - 1], z0, at[i], Math.min(0, ...over.filter(([p, q]) => p < at[i] - 0.01 && q > at[i - 1] + 0.01).map(o => o[2]))]);
    solid.push([x0 - WALL, s.floor - 2 * BED, x1 + WALL, Math.max(s.floor, z0)], [x0 - WALL, s.floor, x0, 0], [x1, s.floor, x1 + WALL, 0]);
  }
  for (const s of spec.shells) if (s.roof || spec.lines[s.line].structure === 'subway' || !spec.lines[s.line].structure) for (const [x0, x1] of through(s)) {
    const bed = Math.min(...tracks.filter(k => k.t.line === s.line && k.t.rail > s.floor && k.t.rail < s.ceil && k.x > x0 && k.x < x1).map(k => k.bed)), z0 = Number.isFinite(bed) ? bed : s.floor - BED; // tracks lie in concrete
    open.push([x0, z0, x1, s.ceil]); solid.push([x0 - WALL, s.floor - 2 * BED, x1 + WALL, Math.max(s.floor, z0)]); boxes.push({ r: [x0, s.floor - BED, x1, s.ceil], roof: s.roof, shell: s });
  }
  // an elevator's shaft
  const lift = Object.values(spec.types.elevator || {})[0]?.dims.w / 2;
  if (lift && !sp) for (const e of spec.equipment || []) if (e.kind === 'elevator') {
    const [x, y] = axis === 'v' ? [e.u, e.v] : [e.v, e.u]; if (Math.abs(at - y) > lift || e.z0 >= 0) continue;
    const top = Math.min(e.z1 + HEADROOM, 0); open.push([x - lift, e.z0, x + lift, top]); solid.push([x - lift - WALL, e.z0 - ROOF, x + lift + WALL, Math.min(top + ROOF, 0)]);
  }
  // running tunnels: one box per line and end, around all its tracks (a curved track leaves the cut)
  const tun = new Map();
  if (!sp) for (const t of spec.tracks) if (t.axis !== axis) {
    const [lo, hi] = tunnelOf(spec, t);
    for (const [k, x0, x1] of [['lo', t.range[0] - lo, t.range[0]], ['hi', t.range[1], t.range[1] + hi]]) {
      if (x1 - x0 < 1) continue;
      const key = t.line + k, b = tun.get(key) || { x0, x1, c0: Infinity, c1: -Infinity, z0: t.rail - BED, z1: t.rail + HIGH, sky: spec.lines[t.line].structure === 'open' };
      b.c0 = Math.min(b.c0, t.at - CLEAR / 2); b.c1 = Math.max(b.c1, t.at + CLEAR / 2); tun.set(key, b);
    }
  }
  for (const b of tun.values()) if (at > b.c0 && at < b.c1 && b.z0 < 0) { const top = b.sky ? 0 : b.z1; open.push([b.x0, b.z0, b.x1, top]); solid.push([b.x0, b.z0 - FLOOR, b.x1, b.sky ? 0 : top + WALL]); }
  // a platform is a slab on piers over a hollow, not a block; over a street, a deck on steel girders
  for (const r of rooms) if (r.kind === 'platform') for (const [x0, x1] of through(r)) {
    const sh = spec.shells.find(s => through(s).length && r.z > s.floor && r.z < s.ceil), z0 = sh ? sh.floor : r.z - 3 * BED, el = spec.lines[r.line]?.structure === 'elevated';
    slabs.push([x0, z0 - BED, x1, r.z]);
    const n = Math.max(1, Math.round((x1 - x0) / PIERS)), w = (x1 - x0 - PIER) / n;
    if (sh) stages.push(...through(sh).filter(([p, q]) => p < x1 && q > x0).map(([p, q]) => [p, sh.floor - BED, q, sh.ceil]));
    if (el && r.z - z0 > 2) { hollow.push([x0, z0, x1, r.z - DECK]); for (let i = 0; i <= n; i++) girders.push([x0 + 0.6 + i * (x1 - x0 - 1.2) / n, z0, r.z - DECK]); }
    else if (r.z - z0 > 2) for (let i = 0; i < n; i++) hollow.push([x0 + PIER + i * w, z0, x0 + (i + 1) * w, r.z - DECK]);
  }
  // roofs: the arch springs where the box ends, or lower where a floor lies close over it
  const main = spec.shells.find(s => s.roof?.kind === 'jack' && through(s).length) || spec.shells.find(s => s.roof?.kind === 'jack'), roofs = [];
  for (const b of boxes) {
    const roof = b.shell ? b.roof || { kind: 'flat' } : main && b.r[3] < -1 ? main.roof : { kind: 'flat' }, ceil = b.r[3], line = (b.shell || main)?.line, tr = spec.tracks.find(t => t.line === line);
    const lid = Math.min(ceil < -2 ? -2 : Infinity, ...open.filter(o => o !== b.r && over(o, b.r) && o[1] > ceil - 0.6 && o[1] >= b.r[1] + 6).map(o => o[1])), rise = roof.rise || 0;
    const crown = Math.min(ceil + rise, lid - COVER), top = crown + ROOF;
    // where the roof is open: a stair up through it
    let runs = [[b.r[0], b.r[2]]];
    for (const o of open) if (o[1] < crown - 0.5 && o[3] > top && over(o, b.r)) runs = runs.flatMap(([x0, x1]) => [[x0, Math.min(x1, o[0])], [Math.max(x0, o[2]), x1]].filter(([p, q]) => q - p > 0.1));
    for (const f of flights) { const [o0, o1] = f.span(ceil, top); if (o1 > o0) runs = runs.flatMap(([x0, x1]) => [[x0, Math.min(x1, o0)], [Math.max(x0, o1), x1]].filter(([p, q]) => q - p > 0.1)); }
    solid.push([b.r[0] - WALL, b.r[1], b.r[2] + WALL, top]);
    roofs.push({ kind: roof.kind, spans: roof.spans || 1, rise, bay: roof.bay, spring: crown - rise, crown, ceil, top, steel: Math.min(top - 0.15, lid - 0.1), runs, box: b.r, along: !tr || tr.axis !== axis, phase: tr ? tr.range[0] + (roof.bay || 0) / 2 : 0, src: roof });
  }
  // a line on an embankment: earth between two walls, from the street to its deck
  const fills = [];
  for (const { u: [u0, u1], top, wall: w, runs } of banks(spec, rooms)) for (const [v0, v1] of runs) {
    for (const [x0, x1] of through({ rect: [u0, v0, u1, v1] })) fills.push([x0, 0, x1, top]);
    for (const [p, q] of [[u0, u0 + w], [u1 - w, u1]]) for (const [x0, x1] of through({ rect: [p, v0, q, v1] })) solid.push([x0, 0, x1, top]);
  }
  // the grid
  const all = [...open, ...solid, ...slabs, ...hollow, ...fills], uniq = a => [...new Set(a.map(x => Math.round(x * 1000) / 1000))].sort((p, q) => p - q);
  const xs = uniq([a0, a1, ...all.flatMap(v => [v[0], v[2]]).filter(x => x > a0 && x < a1)]), zs = uniq([0, bottom, ...roofs.map(R => R.spring), ...all.flatMap(v => [v[1], v[3]])].filter(z => z >= bottom));
  const has = (list, x, z) => list.some(v => x > v[0] && x < v[2] && z > v[1] && z < v[3]);
  const flat = (x, z) => has(hollow, x, z) ? HOLLOW : has(slabs, x, z) ? SOLID : has(open, x, z) ? OPEN : has(solid, x, z) ? SOLID : z < 0 || has(fills, x, z) ? EARTH : AIR;
  const cells = xs.slice(1).map((x1, i) => zs.slice(1).map((z1, j) => ({ x0: xs[i], z0: zs[j], x1, z1, kind: flat((xs[i] + x1) / 2, (zs[j] + z1) / 2) })));
  // roofs in the plane: the solid over each arch, the soffit seen above the box, the steel, and the line of the cut
  const vaults = roofs.map(R => arches(R, FLANGE));
  // the lines: `cut` where structure meets open space, `edge` where it meets the ground. `small` round a part of
  // the track, as fine as the track. An arch draws its own
  const cut = [], edge = [], small = [], inDrain = ([x0, z0, x1, z1]) => has(drains.map(([p, q, r, s]) => [p - 0.01, q - 0.01, r + 0.01, s + 0.01]), (x0 + x1) / 2, (z0 + z1) / 2), isRoof = (x, z) => roofs.some(R => Math.abs(z - R.ceil) < 0.02 && R.kind !== 'flat' && R.runs.some(([p, q]) => x > p && x < q));
  const inArch = ([x, z0, , z1]) => roofs.some(R => R.kind === 'vault' && !R.along && (Math.abs(x - R.box[0]) < 0.02 || Math.abs(x - R.box[2]) < 0.02) && z0 >= R.spring - 0.01 && z1 <= R.crown); // a vault springs from the wall: over that it is all one mass
  const mark = (p, q, seg, x, z) => {
    if (p === q || p === AIR && q === OPEN || p === OPEN && q === AIR) return;
    const o = [p, q], inside = o.includes(OPEN) || o.includes(HOLLOW);
    if (inside && !(o.includes(OPEN) && o.includes(HOLLOW)) && !isRoof(x, z) && !(seg[0] === seg[2] && inArch(seg))) (inDrain(seg) ? small : cut).push(seg); else if (!inside) edge.push(seg);
  };
  cells.forEach((col, i) => col.forEach((c, j) => {
    const r = cells[i + 1]?.[j], u = col[j + 1];
    if (r) mark(c.kind, r.kind, [c.x1, c.z0, c.x1, c.z1], c.x1, NaN);
    if (u) mark(c.kind, u.kind, [c.x0, c.z1, c.x1, c.z1], (c.x0 + c.x1) / 2, c.z1);
    else if (c.kind === SOLID) edge.push([c.x0, c.z1, c.x1, c.z1]);
  }));
  const sloped = flights.length ? carve(cells.flat(), flights, flat, xs, zs, cut, edge) : { cells: cells.flat(), pieces: [], cut, edge };
  if (ground) trim(sloped, ground, flat);
  const kindAt = (x, z) => { const k = flat(x, z); return k === EARTH && ground && z > ground.z(x) ? AIR : flights.some(f => f.inner(x, z)) ? OPEN : k === EARTH && flights.some(f => f.outer(x, z)) ? SOLID : k; };
  return { tracks, small, ...sloped, ground, kindAt, vaults, roofs, open, solid, girders, stages, flights };
}

// the ground where a surveyed hill falls away along the cut (pipeline/hills.py): level at the street, down the hill, and
// level again at its foot. Null where the cut meets no hill
function groundAt(spec, axis, at, [a0, a1]) {
  const h = axis === 'v' && (spec.hills || []).find(h => at > h.across[0] && at < h.across[1]); if (!h) return null;
  const dir = Math.sign(h.to[0] - h.from[0]), hill = h.line.map(([d, z]) => [h.from[0] + dir * d, z]), foot = hill.at(-1)[1];
  const line = dir > 0 ? [[a0, 0], ...hill, [a1, foot]] : [[a0, foot], ...hill.reverse(), [a1, 0]];
  const z = x => { const i = Math.max(1, line.findIndex(p => p[0] >= x)), [p, q] = [line[i - 1], line[i]]; return p[1] + (q[1] - p[1]) * (x - p[0]) / (q[0] - p[0] || 1); };
  return { line, z, flat: [dir > 0 ? [a0, h.from[0]] : [h.from[0], a1]] };
}
// earth stops at the ground, and the ground is drawn wherever it is earth
function trim(out, { line, z, flat: level }, flat) {
  const box = c => [[c.x0, c.z0], [c.x1, c.z0], [c.x1, c.z1], [c.x0, c.z1]], runs = line.slice(1).map((q, i) => [line[i], q]);
  const earth = [...out.cells.filter(c => c.kind === EARTH).map(box), ...out.pieces.filter(p => p.kind === EARTH).map(p => p.poly)];
  out.cells = out.cells.filter(c => c.kind !== EARTH); out.pieces = out.pieces.filter(p => p.kind !== EARTH);
  for (const poly of earth) for (const [p, q] of runs) {
    let part = poly; for (const side of [([x]) => x - p[0], ([x]) => q[0] - x, ([x, y]) => p[1] + (q[1] - p[1]) * (x - p[0]) / (q[0] - p[0] || 1) - y]) part = part && clip(part, side);
    if (part) out.pieces.push({ kind: EARTH, poly: part });
  }
  const paved = x => level.some(([p, q]) => x >= p && x <= q);
  out.edge = out.edge.filter(([x0, z0, x1, z1]) => z0 !== 0 || z1 !== 0 || paved((x0 + x1) / 2));
  for (const [p, q] of runs) {
    if (paved((p[0] + q[0]) / 2)) continue;
    const n = Math.max(1, Math.ceil(q[0] - p[0])), on = t => [p[0] + (q[0] - p[0]) * t / n, p[1] + (q[1] - p[1]) * t / n]; let from = null;
    for (let i = 0; i <= n; i++) {
      const [x, y] = on(i + 0.5), show = i < n && flat(x, y - 0.05) === EARTH;
      if (show && from === null) from = i; if (!show && from !== null) { out.edge.push([...on(from), ...on(i)]); from = null; }
    }
  }
}

// a flight's shafts, one to a run of steps and a level one to each landing between them, as its stair is built (stairs.js)
function shafts({ kind, ramp: { z0, z1 } }, x0, x1, thick) {
  if (kind !== 'stair') return [shaft(x0, z0, x1, z1, thick)];
  const len = x1 - x0, { steps, risers } = stairPlan(z1 - z0, len), low = Math.min(z0, z1), k = Math.abs(z1 - z0) / risers, pts = [[0, low]];
  for (const s of steps) if (s.landing) pts.push([s.a, low + s.k * k], [s.b, low + s.k * k]);
  pts.push([len, Math.max(z0, z1)]);
  const at = z1 > z0 ? pts.map(([s, z]) => [x0 + s, z]) : pts.map(([s, z]) => [x1 - s, z]).reverse();
  return at.slice(1).map(([b, zb], i) => shaft(at[i][0], at[i][1], b, zb, thick));
}

// a stair or escalator cut along its length: a sloping shaft with clear height over the steps, in its own concrete
function shaft(x0, z0, x1, z1, thick) {
  const k = (z1 - z0) / (x1 - x0), f = x => z0 + (x - x0) * k, band = (lo, hi) => ({ x0, x1, lo: x => f(x) + lo, hi: x => f(x) + hi });
  const within = b => (x, z) => x > x0 && x < x1 && z > b.lo(x) && z < b.hi(x), clear = band(0, HEADROOM), whole = band(-thick, HEADROOM + thick);
  // where it passes through a floor or roof between two heights: [from, to] along the cut
  const span = (p, q) => { if (Math.abs(k) < 1e-6) return z0 + HEADROOM > p && z0 < q - 0.1 ? [x0, x1] : [0, -1]; const at = z => x0 + (z - z0) / k, [a, b] = [at(p - HEADROOM), at(q - 0.1)].sort((m, n) => m - n); return [Math.max(x0, a), Math.min(x1, b)]; };
  return { x0, x1, f, clear, whole, inner: within(clear), outer: within(whole), span };
}

// the part of a convex shape where `side` is at least 0
export function clip(poly, side) {
  const out = [];
  poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], a = side(p), b = side(q); if (a >= 0) out.push(p); if (a * b < 0) { const t = a / (a - b); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } });
  return out.length > 2 ? out : null;
}
// a convex shape split by a sloping band: [what lies in it, [what is left]]
function split(poly, { x0, x1, lo, hi }) {
  const rest = []; let p = poly;
  for (const side of [([x]) => x - x0, ([x]) => x1 - x, ([x, z]) => z - lo(x), ([x, z]) => hi(x) - z]) { const out = clip(p, v => -side(v)); if (out) rest.push(out); p = clip(p, side); if (!p) return [null, rest]; }
  return [p, rest];
}
// the shafts taken out of the grid: `pieces` are the cells they cross, as shapes with sloping sides
function carve(cells, flights, flat, xs, zs, cut, edge) {
  const pieces = [], whole = [], open = (x, z) => flights.some(f => f.inner(x, z)), near = (c, f) => c.x0 < f.x1 && c.x1 > f.x0 && c.z0 < Math.max(f.whole.hi(f.x0), f.whole.hi(f.x1)) && c.z1 > Math.min(f.whole.lo(f.x0), f.whole.lo(f.x1));
  for (const c of cells) {
    const by = [SOLID, EARTH, HOLLOW].includes(c.kind) ? flights.filter(f => near(c, f)) : []; if (!by.length) { whole.push(c); continue; }
    let left = [[[c.x0, c.z0], [c.x1, c.z0], [c.x1, c.z1], [c.x0, c.z1]]];
    for (const f of by) left = left.flatMap(p => split(p, f.clear)[1]);
    if (c.kind === EARTH) for (const f of by) left = left.flatMap(p => { const [band, rest] = split(p, f.whole); if (band) pieces.push({ kind: SOLID, poly: band }); return rest; });
    for (const poly of left) pieces.push({ kind: c.kind, poly });
  }
  // the grid's lines stop at the shaft, and its outline is drawn along the slope
  const outside = (list, bands) => bands.reduce((segs, b) => segs.flatMap(([x0, z0, x1, z1]) => {
    let t0 = 0, t1 = 1; const at = t => [x0 + (x1 - x0) * t, z0 + (z1 - z0) * t], ends = [at(0), at(1)];
    for (const side of [([x]) => x - b.x0, ([x]) => b.x1 - x, ([x, z]) => z - b.lo(x), ([x, z]) => b.hi(x) - z]) { const [p, q] = ends.map(side); if (p <= 1e-6 && q <= 1e-6) return [[x0, z0, x1, z1]]; const t = p / (p - q); if (p < 0) t0 = Math.max(t0, t); else if (q < 0) t1 = Math.min(t1, t); }
    return t1 - t0 < 1e-6 ? [[x0, z0, x1, z1]] : [[0, t0], [t1, 1]].filter(([p, q]) => q - p > 1e-6).map(([p, q]) => [...at(p), ...at(q)]);
  }), list);
  const lines = { cut: outside(cut, flights.map(f => f.clear)), edge: outside(edge, flights.map(f => f.whole)) };
  const kind = (x, z) => { const k = flat(x, z); return open(x, z) ? OPEN : k === EARTH && flights.some(f => f.outer(x, z)) ? SOLID : k; };
  const trace = (p, q, [nx, nz], draw) => { // along one side, broken wherever it crosses the grid or another shaft
    const ts = new Set([0, 1]), len = Math.hypot(q[0] - p[0], q[1] - p[1]), put = (g, a, b) => { if (Math.abs(b - a) > 1e-6) for (const v of g) { const t = (v - a) / (b - a); if (t > 0 && t < 1) ts.add(t); } };
    put(xs, p[0], q[0]); put(zs, p[1], q[1]); put(flights.flatMap(f => [f.x0, f.x1]), p[0], q[0]); if (flights.length > 1) for (let i = 1; i < len; i++) ts.add(i / len);
    const s = [...ts].sort((a, b) => a - b), at = t => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    for (let i = 1; i < s.length; i++) { const [x, z] = at((s[i - 1] + s[i]) / 2), e = 0.02; draw(kind(x + nx * e, z + nz * e), kind(x - nx * e, z - nz * e), [...at(s[i - 1]), ...at(s[i])]); }
  };
  for (const f of flights) for (const [b, inner] of [[f.clear, true], [f.whole, false]]) {
    const c = [[f.x0, b.lo(f.x0)], [f.x1, b.lo(f.x1)], [f.x1, b.hi(f.x1)], [f.x0, b.hi(f.x0)]];
    [[0, -1], [1, 0], [0, 1], [-1, 0]].forEach((n, i) => trace(c[i], c[(i + 1) % 4], n, (out, into, seg) => {
      if (inner && [SOLID, EARTH, HOLLOW].includes(out)) lines.cut.push(seg); else if (!inner && out === EARTH && into === SOLID) lines.edge.push(seg);
    }));
  }
  return { cells: whole, pieces, ...lines };
}

// one roof: `fill` the structure over the opening (quads [x0,z0a,z0b,x1,z1] with a sloping underside), `soffit` the
// underside beyond the cut, `steel` the beams, `line` the arch itself, `beyond` the next beam seen past the crown
function arches({ kind, rise, bay, spring, crown, ceil, steel, runs, box, along, phase, spans = 1 }, FLANGE) {
  const out = { ceil, fill: [], soffit: [], steel: [], line: [], beyond: [] };
  if (kind === 'flat' || rise <= 0) return out;
  const w = kind === 'vault' ? (box[2] - box[0]) / spans : bay, x00 = kind === 'vault' ? box[0] : phase;
  const steps = kind === 'vault' ? 6 * STEPS : STEPS, curved = kind === 'vault' ? !along : along;
  const z = x => { if (!curved) return crown; const f = 2 * ((((x - x00) / w) % 1 + 1) % 1) - 1; return spring + rise * (kind === 'vault' ? Math.sqrt(Math.max(0, 1 - f * f)) : 1 - f * f); };
  for (const [a, b] of runs) {
    const xs = [a, b]; if (curved && kind === 'vault') { for (let k = 0; k <= steps * spans; k++) { const x = x00 + w * (Math.floor(k / steps) + (1 - Math.cos(Math.PI * (k % steps) / steps)) / 2); if (x > a + 0.01 && x < b - 0.01) xs.push(x); } } // even steps round the curve
    else if (curved) for (let k = Math.ceil((a - x00) / w * steps); x00 + k * w / steps < b; k++) { const x = x00 + k * w / steps; if (x > a + 0.01) xs.push(x); }
    xs.sort((p, q) => p - q);
    for (let i = 1; i < xs.length; i++) {
      const [p, q] = [xs[i - 1], xs[i]], e = 1e-6, zp = z(p + e), zq = z(q - e);
      out.line.push([p, zp, q, zq]);
      if (curved) out.soffit.push([p, ceil, q, Math.max(ceil, zp), Math.max(ceil, zq)]);
      if (Math.min(zp, zq) < ceil) out.fill.push([p, q, Math.min(zp, ceil), Math.min(zq, ceil), ceil]);
    }
    if (kind === 'jack' && curved) for (let k = Math.ceil((a - x00) / w); x00 + k * w <= b; k++) out.steel.push([x00 + k * w, spring, steel]);
    if (kind === 'jack' && !curved) out.beyond.push(...[[spring, spring + FLANGE], [spring + FLANGE, crown]].flatMap(([p, q]) => [[a, p, b, Math.min(q, ceil)], [a, Math.max(p, ceil), b, q]]).filter(s => s[3] > s[1]));
  }
  return out;
}
