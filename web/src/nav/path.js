// Click-to-move: breadth-first search over rooms, then walk through the portal points between them.
export function findPath(nav, from, to) {
  if (from.room === to.room) return [{ u: to.u, v: to.v }];
  const prev = new Map([[from.room, null]]);
  const q = [from.room];
  while (q.length) {
    const a = q.shift();
    if (a === to.room) break;
    for (const b of nav.portals.get(a).keys()) if (!prev.has(b)) { prev.set(b, a); q.push(b); }
  }
  if (!prev.has(to.room)) return null;
  const chain = [];
  for (let r = to.room; r; r = prev.get(r)) chain.unshift(r);
  const pts = [];
  for (let i = 0; i < chain.length - 1; i++) {
    const p = nav.portals.get(chain[i]).get(chain[i + 1]);
    const r = nav.byId.get(chain[i + 1]);
    // for ramps, walk the centre line to the far end (a portal on the ramp's edge would graze it)
    if (r.ramp) {
      const next = chain[i + 2] ? nav.portals.get(chain[i + 1]).get(chain[i + 2]) : null;
      const mid = r.ramp.axis === 'u' ? q => ({ u: q[0], v: (r.rect[1] + r.rect[3]) / 2 }) : q => ({ u: (r.rect[0] + r.rect[2]) / 2, v: q[1] });
      pts.push(mid(p));
      if (next) pts.push(mid(next));
    } else pts.push({ u: p[0], v: p[1] });
  }
  pts.push({ u: to.u, v: to.v });
  return pts;
}

// Intent that steers a mover along a path; drops waypoints as they are reached.
export function steer(path, s) {
  while (path.length) {
    const p = path[0], du = p.u - s.u, dv = p.v - s.v, d = Math.hypot(du, dv);
    if (d < (path.length === 1 ? 0.6 : 1.4)) { path.shift(); continue; }
    return { u: du / d, v: dv / d };
  }
  return { u: 0, v: 0 };
}
