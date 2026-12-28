// Click-to-move: the shortest walk over the mesh. Points are the doors between rooms and the corners of stair openings;
// two points in a room join when the straight line between them crosses no opening. Every leg lies in one room, so a
// walk that is found always arrives. No three.js.
import { own, runOf, ringOf, inRing, meets, sidesOf, area, crossed, rowAt } from '../core/shape.js';
const CLEAR = [1.2, 0.4];   // ft kept from an opening's corner: the second where the floor is too narrow for the first
const CLIMB = 1.5;          // a foot of stair counts as this many of floor when choosing a way
const GATE = 3;             // ft before and behind a row of turnstiles where a walker lines up with one
const WAIT = 150;           // ft of floor that waiting for an elevator counts as: stairs come first but on a long climb
const DOOR = 10, END = 0.6; // ft: spacing of points along a wide opening between rooms; how near a stair's end is its door
const graphs = new WeakMap();

const dist = (a, b) => Math.hypot(a.u - b.u, a.v - b.v);
// does a segment pass through a rect's inside? (touching its edge is fine, walking along it is not: the lip belongs to the stair)
function crosses(a, b, [u0, v0, u1, v1]) {
  let lo = 0, hi = 1;
  for (const [p, d, x0, x1] of [[a.u, b.u - a.u, u0, u1], [a.v, b.v - a.v, v0, v1]]) {
    if (Math.abs(d) < 1e-9) { if (p < x0 || p > x1) return false; continue; }
    const s = (x0 - p) / d, t = (x1 - p) / d;
    lo = Math.max(lo, Math.min(s, t)); hi = Math.min(hi, Math.max(s, t));
  }
  return hi - lo > 1e-6;
}
const pass = (h, a, b) => (h.ring ? meets(h.ring, [a.u, a.v], [b.u, b.v]) || inRing(h.ring, (a.u + b.u) / 2, (a.v + b.v) / 2) : crosses(a, b, h));
const sees = (room, a, b) => !room.bars.some(([p, q]) => crossed(p, q, [a.u, a.v], [b.u, b.v])) && !room.holes.some(h => pass(h, a, b)) && !(room.poly && (meets(room.poly, [a.u, a.v], [b.u, b.v]) || !inRing(room.poly, (a.u + b.u) / 2, (a.v + b.v) / 2)));
// a point `m` ft off a ring's corner i, out of the ring (or into it, m < 0) along the two sides that meet there
const offCorner = (ring, i, m) => { const S = sidesOf(ring), a = S[(i + ring.length - 1) % ring.length].n, b = S[i].n; return [ring[i][0] + (a[0] + b[0]) * m, ring[i][1] + (a[1] + b[1]) * m]; };

// the fixed points of a mesh: { u, v, room, to } where `to` is the same door's point in the next room
function graphOf(nav) {
  if (graphs.has(nav)) return graphs.get(nav);
  const at = new Map(nav.rooms.map(r => [r.id, []])), seen = new Set();
  const put = (room, u, v) => { const n = { u, v, room, to: null, near: null }; at.get(room).push(n); return n; };
  // a stair is entered at its ends, never over its side
  const atEnd = (r, p) => { if (!r.ramp) return true; const i = r.ramp.axis === 'u' ? 0 : 1, x = own(r, ...p)[i], run = runOf(r); return Math.min(Math.abs(x - run[i]), Math.abs(x - run[i + 2])) <= END; };
  for (const d of nav.doors) {
    const [A, B] = [d.a, d.b].map(id => nav.byId.get(id)), ends = d.pts.filter(p => atEnd(A, p) && atEnd(B, p)), pts = ends.length ? ends : d.pts;
    for (let i = 0; i < pts.length;) {
      let j = i; while (j + 1 < pts.length && Math.hypot(pts[j + 1][0] - pts[j][0], pts[j + 1][1] - pts[j][1]) < 3) j++;
      const len = Math.hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]), n = Math.max(1, Math.round(len / DOOR));
      for (let k = 0; k < n; k++) {
        const [au, av, bu, bv] = pts[i + Math.round((j - i) * (k + 0.5) / n)], key = `${[d.a, d.b].sort()}|${Math.round(au + bu)}|${Math.round(av + bv)}`;
        if (seen.has(key)) continue; seen.add(key);
        const a = put(d.a, au, av), b = put(d.b, bu, bv); a.to = b; b.to = a;
      }
      i = j + 1;
    }
  }
  for (const { a, b, u, v } of nav.lifts) { const p = put(a, u, v), q = put(b, u, v); p.to = q; q.to = p; p.ride = q.ride = WAIT + Math.abs(nav.byId.get(a).z - nav.byId.get(b).z); }
  const free = (r, ring, i, way) => { const c = CLEAR.map(m => offCorner(ring, i, m * way)).find(p => nav.contains(r, ...p)); if (c) put(r.id, ...c); };
  for (const r of nav.rooms) {
    for (const h of r.holes) if (h.ring) h.ring.forEach((_, i) => free(r, h.ring, i, 1));
    for (const f of r.fare || []) if (f.through !== undefined) for (const s of [-GATE, GATE]) { const p = rowAt(f, f.through, s); if (nav.contains(r, ...p)) put(r.id, ...p); }
    // the corners a hall's floor turns round: where its outline bends inward
    if (r.poly) { const w = Math.sign(area(r.poly)), S = sidesOf(r.poly), n = S.length; r.poly.forEach((_, i) => { const a = S[(i + n - 1) % n].d, b = S[i].d; if ((a[0] * b[1] - a[1] * b[0]) * w < -1e-6) free(r, r.poly, i, -1); }); }
  }
  for (const r of nav.rooms) for (const h of r.holes) if (!h.ring) for (const [i, j, su, sv] of [[0, 1, -1, -1], [2, 1, 1, -1], [0, 3, -1, 1], [2, 3, 1, 1]]) {
    const c = CLEAR.map(m => [h[i] + su * m, h[j] + sv * m]).find(p => nav.contains(r, ...p));
    if (c) put(r.id, ...c);
  }
  graphs.set(nav, at); return at;
}

// a point on the room's floor: one that falls in a stair opening moves to its nearest edge
export function onFloor(nav, { u, v, room }) {
  const r = nav.byId.get(room), p = { u, v, room };
  if (nav.contains(r, u, v)) return p;
  // onto a slanted side: the nearest point of it, a step to the floor's side
  const beside = (ring, way) => sidesOf(ring).map(({ a, d, len, n }) => { const t = Math.min(len - 0.5, Math.max(0.5, (u - a[0]) * d[0] + (v - a[1]) * d[1])); return [a[0] + d[0] * t + n[0] * way * CLEAR[1], a[1] + d[1] * t + n[1] * way * CLEAR[1]]; });
  const slants = [...r.holes.filter(h => h.ring).flatMap(h => beside(h.ring, 1)), ...(r.poly || r.turn ? beside(ringOf(r), -1) : [])];
  const m = CLEAR[1], all = slants.concat(r.holes.flatMap(h => [[h[0] - m, v], [h[2] + m, v], [u, h[1] - m], [u, h[3] + m]]), [[Math.min(r.rect[2], Math.max(r.rect[0], u)), Math.min(r.rect[3], Math.max(r.rect[1], v))]]);
  const best = all.filter(q => nav.contains(r, ...q)).sort((a, b) => Math.hypot(a[0] - u, a[1] - v) - Math.hypot(b[0] - u, b[1] - v))[0];
  return best ? { u: best[0], v: best[1], room } : p;
}

// [{ u, v, room }] to walk through, each leg inside its point's room; null when no way joins them
export function findPath(nav, from, to) {
  const at = graphOf(nav), start = onFloor(nav, from), goal = onFloor(nav, to), room = id => nav.byId.get(id);
  const cost = (a, b) => dist(a, b) * (room(a.room).ramp ? CLIMB : 1);
  const best = new Map([[start, 0]]), prev = new Map(), open = [[dist(start, goal), start]], done = new Set();
  while (open.length) {
    let k = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[k][0]) k = i;
    const n = open.splice(k, 1)[0][1];
    if (n === goal) break;
    if (done.has(n)) continue; done.add(n);
    const r = room(n.room), near = n.near || at.get(n.room).filter(m => m !== n && sees(r, n, m));
    if (n !== start) n.near = near;
    const next = n.to ? [...near, n.to] : near;
    for (const m of n.room === goal.room && sees(r, n, goal) ? [...next, goal] : next) {
      const c = best.get(n) + (m === n.to && n.ride || cost(n, m));
      if (c < (best.get(m) ?? Infinity)) { best.set(m, c); prev.set(m, n); open.push([c + dist(m, goal), m]); }
    }
  }
  if (!best.has(goal)) return null;
  const out = [];
  for (let n = goal; n !== start; n = prev.get(n)) out.unshift({ u: n.u, v: n.v, room: n.room });
  if (out.length > 1 && out[0].room === start.room && dist(out[0], start) < 1e-6) out.shift(); // it starts in a doorway
  return out;
}

// ft along a walk; a foot of stair counts `stair` times, as it is walked that much slower
export function lengthOf(nav, path, from, stair = 1) {
  let s = 0, a = from;
  for (const p of path) { s += dist(a, p) * (nav.byId.get(p.room).ramp ? stair : 1); a = p; }
  return s;
}

// the nearest stair onto the floor of `to`, taken from its far end: { from, path }; null when no stair meets that floor
export function byStair(nav, to) {
  let best = null, len = Infinity;
  for (const r of nav.portals.get(to.room).keys()) if (nav.byId.get(r).ramp) for (const { to: out } of graphOf(nav).get(r)) {
    if (!out || out.room === to.room || nav.byId.get(out.room).ramp) continue;
    const path = findPath(nav, out, to), d = path?.[0].room === r ? lengthOf(nav, path, out) : Infinity;
    if (d < len) { len = d; best = { from: { u: out.u, v: out.v, room: out.room }, path }; }
  }
  return best;
}
