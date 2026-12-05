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
    // ramps: walk the centre line from just before one end to just past the other (portals on a
    // ramp's side would graze its edge and slide you down the wrong way)
    if (r.ramp) {
      const next = chain[i + 2] ? nav.portals.get(chain[i + 1]).get(chain[i + 2]) : null;
      pts.push(rampEnd(r, p));
      if (next) {
        // step off to the side the walk continues on, so the next leg doesn't cross back over the ramp
        const after = chain[i + 3] ? nav.portals.get(chain[i + 2]).get(chain[i + 3]) : [to.u, to.v];
        pts.push(...rampExit(r, next, after));
      }
    } else if (!nav.byId.get(chain[i]).ramp) pts.push({ u: p[0], v: p[1] }); // leaving a ramp: its exit point is already in
  }
  pts.push({ u: to.u, v: to.v });
  return pts;
}

// Point 1.5 ft beyond the ramp end nearest q, on its centre line.
function rampEnd(r, q) {
  const ax = r.ramp.axis === 'u' ? 0 : 1, bx = 1 - ax;
  const along = Math.abs(q[ax] - r.rect[ax]) < Math.abs(q[ax] - r.rect[ax + 2]) ? r.rect[ax] - 1.5 : r.rect[ax + 2] + 1.5;
  const c = (r.rect[bx] + r.rect[bx + 2]) / 2;
  return ax === 0 ? { u: along, v: c } : { u: c, v: along };
}

// Leave a ramp at the end nearest q, then step to the side facing `toward` so the next leg never
// crosses back over the ramp. If `toward` is behind the ramp, walk round it along that side.
function rampExit(r, q, toward) {
  const ax = r.ramp.axis === 'u' ? 0 : 1, bx = 1 - ax, lo = r.rect[ax], hi = r.rect[ax + 2], c0 = r.rect[bx], c1 = r.rect[bx + 2];
  const atLo = Math.abs(q[ax] - lo) < Math.abs(q[ax] - hi), end = atLo ? lo - 1.5 : hi + 1.5, far = atLo ? hi + 1.5 : lo - 1.5;
  const t = toward[bx], behind = atLo ? toward[ax] > lo : toward[ax] < hi;
  const pt = (a, b) => (ax === 0 ? { u: a, v: b } : { u: b, v: a });
  if (t < c0 || t > c1) return [pt(end, t < c0 ? c0 - 1.5 : c1 + 1.5)];
  if (!behind) return [pt(end, (c0 + c1) / 2)];
  const side = t - c0 < c1 - t ? c0 - 1.5 : c1 + 1.5;
  return [pt(end, side), pt(far, side)];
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
