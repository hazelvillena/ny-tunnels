// Walkable mesh for a station complex. Pure data, no three.js (ADR 0005).
// Rooms are axis-aligned rects in the complex frame (u, v feet). Flat rooms have z; stairs and escalators
// have a ramp {axis, z0, z1}: z0 at the low coordinate, z1 at the high one. A stair footprint is cut as a
// hole out of every flat room whose floor it passes through (not one it clears with headroom), so you enter a stair only
// at its ends. A point belongs to a room if it is inside the rect, outside its holes, and the floor height
// there is within STEP of where you are now.
export const STEP = 1.6;

const inside = (r, u, v) => u >= r[0] && u <= r[2] && v >= r[1] && v <= r[3];
const overlaps = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

const HEAD = 8, overU = s => s.ramp.axis === 'u'; // ft: headroom a long escalator needs to pass a floor without cutting it

export function roomZ(room, u, v) {
  if (!room.ramp) return room.z;
  const { axis, z0, z1 } = room.ramp;
  const [a, b] = axis === 'u' ? [room.rect[0], room.rect[2]] : [room.rect[1], room.rect[3]];
  const t = Math.min(1, Math.max(0, ((axis === 'u' ? u : v) - a) / (b - a)));
  return z0 + (z1 - z0) * t;
}

export function buildNav(spec) {
  const rooms = spec.rooms.map(r => ({ ...r, holes: [] }));
  const byId = new Map(rooms.map(r => [r.id, r]));
  for (const s of rooms) {
    if (!s.ramp) continue;
    const lo = Math.min(s.ramp.z0, s.ramp.z1), hi = Math.max(s.ramp.z0, s.ramp.z1);
    for (const r of rooms) {
      if (r.ramp || r === s) continue;
      if (!(r.z >= lo - 0.01 && r.z <= hi + 0.01 && overlaps(r.rect, s.rect))) continue;
      const [a, b] = overU(s) ? [0, 2] : [1, 3], z = [Math.max(r.rect[a], s.rect[a]), Math.min(r.rect[b], s.rect[b])].map(x => (overU(s) ? roomZ(s, x, 0) : roomZ(s, 0, x)));
      if (Math.max(...z) > r.z - HEAD && Math.min(...z) < r.z + HEAD) r.holes.push(s.rect); // else it runs clear under or over
    }
  }
  // hole edges belong to the stair, so nobody walks a hole's rim at the upper floor's height
  const contains = (r, u, v) => inside(r.rect, u, v) && !r.holes.some(h => u >= h[0] && u <= h[2] && v >= h[1] && v <= h[3]);

  // Room that you are in at (u, v) if you were standing at height z; the smaller on ties, so a fare room at street
  // level is not just street.
  const size = r => (r.rect[2] - r.rect[0]) * (r.rect[3] - r.rect[1]);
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
    for (let i = 0; i <= n(u1 - u0); i++) { const u = u0 + (u1 - u0) * i / n(u1 - u0); pts.push([u, v0 - 0.5, u, v0 + 0.5], [u, v1 + 0.5, u, v1 - 0.5]); }
    for (let i = 0; i <= n(v1 - v0); i++) { const v = v0 + (v1 - v0) * i / n(v1 - v0); pts.push([u0 - 0.5, v, u0 + 0.5, v], [u1 + 0.5, v, u1 - 0.5, v]); }
    for (const h of a.holes) {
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
  return { rooms, byId, locate, contains, z: (room, u, v) => roomZ(room, u, v), portals, doors };
}
