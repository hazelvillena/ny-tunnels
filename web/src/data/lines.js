// Which stop comes next: every route's stops in running order along its track (system.json), so a station knows its
// neighbours and which way each one lies. No three.js.
import { ROUTE_ALIAS } from './routes.js';

const ON_LINE = 500; // ft: a stop belongs to a route's track when it sits this close to it

// nearest point of a polyline [[x, y, z]...] to (x, y): its distance and how far along the line it is
export function project(pts, x, y) {
  let best = { d: Infinity, s: 0 }, run = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], dx = pts[i][0] - ax, dy = pts[i][1] - ay, len = Math.hypot(dx, dy);
    if (!len) continue;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (len * len))), d = Math.hypot(ax + dx * t - x, ay + dy * t - y);
    if (d < best.d) best = { d, s: run + t * len };
    run += len;
  }
  return { ...best, total: run };
}
export function pointAt(pts, s) {
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], dx = pts[i][0] - ax, dy = pts[i][1] - ay, len = Math.hypot(dx, dy);
    if (s <= len || i === pts.length - 1) { const t = len ? Math.min(1, Math.max(0, s / len)) : 0; return [ax + dx * t, ay + dy * t]; }
    s -= len;
  }
}

export function createLines(data) {
  const next = new Map(); // stop id -> Map(neighbour id -> { stop, dir, dist, routes })
  const link = (a, b, r, pts, sa, sb) => {
    if (!next.has(a.id)) next.set(a.id, new Map());
    const m = next.get(a.id), name = ROUTE_ALIAS[r.id] || r.id;
    if (!m.has(b.id)) {
      // the way the track itself leaves the station, not the crow's line to the next stop: tracks curve
      const p = pointAt(pts, sa), q = pointAt(pts, sa + Math.sign(sb - sa) * Math.min(400, Math.abs(sb - sa))), l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      m.set(b.id, { stop: b, dir: [(q[0] - p[0]) / l, (q[1] - p[1]) / l], dist: Math.abs(sb - sa), routes: [] });
    }
    const e = m.get(b.id); if (!e.routes.some(x => x.name === name)) e.routes.push({ name, color: r.color });
  };
  for (const r of data.routes) for (const pts of r.lines) {
    const name = ROUTE_ALIAS[r.id] || r.id;
    const on = data.stations.filter(s => s.routes.includes(name)).map(s => ({ s, p: project(pts, s.x, s.y) })).filter(x => x.p.d < ON_LINE).sort((a, b) => a.p.s - b.p.s);
    for (let i = 1; i < on.length; i++) { const [a, b] = [on[i - 1], on[i]]; link(a.s, b.s, r, pts, a.p.s, b.p.s); link(b.s, a.s, r, pts, b.p.s, a.p.s); }
  }
  // nearest first: the local's next stop, then the express's
  return { neighbours: id => [...(next.get(id)?.values() || [])].sort((a, b) => a.dist - b.dist) };
}
