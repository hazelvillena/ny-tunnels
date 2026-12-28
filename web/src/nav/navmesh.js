// Walkable mesh for a station complex. Pure data, no three.js (ADR 0005).
// Rooms are rects in the complex frame (u, v feet), halls of any outline, or stairs turned to any angle (core/shape.js);
// a `mate` room belongs to another station of the hub, which draws it. Flat rooms have z; stairs and escalators have a ramp {axis, z0, z1}: z0 at the low coordinate, z1 at the high one. A stair footprint is cut as a
// hole out of every flat room whose floor it passes through (not one it clears with headroom), so you enter a stair only
// at its ends. A point belongs to a room if it is inside the rect, outside its holes, and the floor height
// there is within STEP of where you are now.
import { plain, own, runOf, ringOf, boundsOf, inRect, inRing, inside, sidesOf, areaOf, turnedOut, rowAt, crossed } from '../core/shape.js';
import { banks } from '../station/bank.js';
export const STEP = 1.6;
const ROUND = 8; // ft

const overlaps = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

const HEAD = 8, overU = s => s.ramp.axis === 'u'; // ft: headroom a long escalator needs to pass a floor without cutting it

export function roomZ(room, u, v) {
  if (!room.ramp) return room.z;
  const { axis, z0, z1 } = room.ramp;
  const run = runOf(room), [a, b] = axis === 'u' ? [run[0], run[2]] : [run[1], run[3]];
  [u, v] = own(room, u, v);
  const t = Math.min(1, Math.max(0, ((axis === 'u' ? u : v) - a) / (b - a)));
  return z0 + (z1 - z0) * t;
}

// the heights at which a stair passes a floor it only partly crosses, sampled over its run
function passing(s, r) {
  const [a, b, c, d] = runOf(s), out = [];
  for (let i = 0; i <= 24; i++) for (const k of [0.02, 0.5, 0.98]) {
    const t = i / 24, p = turnedOut(s, ...(overU(s) ? [a + (c - a) * t, b + (d - b) * k] : [a + (c - a) * k, b + (d - b) * t]));
    if (inside(r, ...p)) out.push(roomZ(s, ...p));
  }
  return out;
}

export function buildNav(spec) {
  // bars: the railing of a fare line, which nobody walks through
  const rooms = spec.rooms.map(r => ({ ...r, holes: [], bars: (r.fare || []).flatMap(f => (f.rail || []).map(e => e.map(s => rowAt(f, s)))) }));
  const byId = new Map(rooms.map(r => [r.id, r]));
  for (const s of rooms) {
    if (!s.ramp) continue;
    if (!plain(s)) s.rect = Object.assign(boundsOf(ringOf(s)), { ring: ringOf(s) });
    const lo = Math.min(s.ramp.z0, s.ramp.z1), hi = Math.max(s.ramp.z0, s.ramp.z1);
    for (const r of rooms) {
      if (r.ramp || r === s) continue;
      if (!(r.z >= lo - 0.01 && r.z <= hi + 0.01 && overlaps(r.rect, s.rect))) continue;
      const square = plain(s) && plain(r), [a, b] = overU(s) ? [0, 2] : [1, 3], z = !square ? passing(s, r) : [Math.max(r.rect[a], s.rect[a]), Math.min(r.rect[b], s.rect[b])].map(x => (overU(s) ? roomZ(s, x, 0) : roomZ(s, 0, x)));
      if (!z.length) continue;
      if (Math.max(...z) > r.z - HEAD && Math.min(...z) < r.z + HEAD) r.holes.push(s.rect); // else it runs clear under or over
    }
  }
  // nobody walks through a bank of earth: the street stops at its walls. The way round is
  // at the ends of the drawing, where the cross streets would pass under
  const street = rooms.find(r => r.kind === 'street');
  if (street && spec.shells) for (const { u, runs } of banks(spec, rooms)) for (const [a, b] of runs) {
    const [p, q] = [Math.max(a, street.rect[1] + ROUND), Math.min(b, street.rect[3] - ROUND)]; if (q > p) street.holes.push([u[0], p, u[1], q]);
  }
  // hole edges belong to the stair, so nobody walks a hole's rim at the upper floor's height
  const contains = (r, u, v) => inside(r, u, v) && !r.holes.some(h => inRect(h, u, v) && (!h.ring || inRing(h.ring, u, v)));

  const barred = (r, a, b) => r.bars.some(([p, q]) => crossed(p, q, a, b));

  // Room that you are in at (u, v) if you were standing at height z; the smaller on ties, so a fare room at street
  // level is not just street.
  const size = areaOf;
  const bySize = rooms.slice().sort((a, b) => size(a) - size(b));
  function locate(u, v, z) {
    let best = null, bd = Infinity;
    for (const r of bySize) {
      if (!contains(r, u, v)) continue;
      const d = Math.abs(roomZ(r, u, v) - z);
      if (d <= STEP && d < bd - 0.05) { bd = d; best = r; }
    }
    return best;
  }

  // Room adjacency, sampled along each room's boundary, for pathfinding and fog of war.
  const links = new Map(rooms.map(r => [r.id, new Map()]));
  for (const a of rooms) {
    const [u0, v0, u1, v1] = a.rect;
    const pts = [];
    const n = (len) => Math.max(2, Math.ceil(len / 2));
    // round a ring: a step out of it and a step in, `way` -1 for a hole, whose inside is the way out
    const round = (ring, way) => { for (const { a: p, len, d, n: o } of sidesOf(ring)) for (let i = 0; i <= n(len); i++) { const u = p[0] + d[0] * len * i / n(len), v = p[1] + d[1] * len * i / n(len), k = 0.5 * way; pts.push([u + o[0] * k, v + o[1] * k, u - o[0] * k, v - o[1] * k]); } };
    if (!plain(a)) round(ringOf(a), 1);
    else {
      for (let i = 0; i <= n(u1 - u0); i++) { const u = u0 + (u1 - u0) * i / n(u1 - u0); pts.push([u, v0 - 0.5, u, v0 + 0.5], [u, v1 + 0.5, u, v1 - 0.5]); }
      for (let i = 0; i <= n(v1 - v0); i++) { const v = v0 + (v1 - v0) * i / n(v1 - v0); pts.push([u0 - 0.5, v, u0 + 0.5, v], [u1 + 0.5, v, u1 - 0.5, v]); }
    }
    for (const h of a.holes) {
      if (h.ring) { round(h.ring, -1); continue; }
      for (let i = 0; i <= n(h[2] - h[0]); i++) { const u = h[0] + (h[2] - h[0]) * i / n(h[2] - h[0]); pts.push([u, h[1] + 0.5, u, h[1] - 0.5], [u, h[3] - 0.5, u, h[3] + 0.5]); }
      for (let i = 0; i <= n(h[3] - h[1]); i++) { const v = h[1] + (h[3] - h[1]) * i / n(h[3] - h[1]); pts.push([h[0] + 0.5, v, h[0] - 0.5, v], [h[2] - 0.5, v, h[2] + 0.5, v]); }
    }
    for (const [ou, ov, iu, iv] of pts) {
      if (!contains(a, iu, iv)) continue;
      const z = roomZ(a, iu, iv);
      for (const b of rooms) {
        if (b === a || !contains(b, ou, ov)) continue;
        if (Math.abs(roomZ(b, ou, ov) - z) > STEP) continue;
        const m = links.get(a.id);
        if (!m.has(b.id)) m.set(b.id, []);
        m.get(b.id).push([iu, iv, ou, ov, z]);
      }
    }
  }
  // every place you can step from one room to the next, for pathfinding (nav/path.js): [u, v] in a, then [u, v] in b
  const doors = [...links].flatMap(([a, m]) => [...m].map(([b, pts]) => ({ a, b, pts })));
  // collapse each link to its middle sample; a link found from one side only (a room inside another's floor, as a
  // fare room at street level is inside the street) holds both ways
  const portals = new Map(rooms.map(r => [r.id, new Map()]));
  for (const [a, m] of links) for (const [b, list] of m) {
    const q = list[Math.floor(list.length / 2)], p = [(q[0] + q[2]) / 2, (q[1] + q[3]) / 2, q[4]];
    portals.get(a).set(b, p);
    if (!links.get(b).has(a)) portals.get(b).set(a, p);
  }
  // an elevator joins the floors it stops at, one to the next, where it stands
  const lifts = (spec.equipment || []).filter(e => e.kind === 'elevator').flatMap(({ u, v, stops = [] }) => {
    const on = stops.map(z => bySize.find(r => !r.ramp && Math.abs(r.z - z) <= STEP && contains(r, u, v))).filter(Boolean);
    return on.slice(1).map((b, i) => ({ a: on[i].id, b: b.id, u, v }));
  });
  return { rooms, byId, lifts, locate, contains, barred, z: (room, u, v) => roomZ(room, u, v), portals, doors };
}
