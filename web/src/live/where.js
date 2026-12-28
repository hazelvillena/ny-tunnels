// Where every train of a line is right now, from the MTA's real-time feed (live/gtfsrt.js). The feed gives no position: it
// says which stop a train was last seen at, and when it is due at the next ones. Between two stops a train is placed by
// the clock, so its place there is an estimate; at a stop it is what the MTA reports. No three.js.
import { project } from '../data/lines.js';

export const RUN = {
  stand: 20,    // s a train stands at a stop when the feed gives one time for arriving and leaving
  leg: 90,      // s between two stops no other train has a time for
  near: 0.97,   // of the way there: where a late train waits, until the MTA sees it arrive
  trust: 90,    // s after which a late train is taken to have arrived all the same (the feed has gone quiet)
  on: 400,      // ft: a stop belongs to a track this close to it
};
const median = l => l.sort((a, b) => a - b)[l.length >> 1];

// the times each train still has ahead: [{ stop, arr, dep }], from the stop it stands at or is next due at
function ahead(t, seen) {
  const from = seen ? t.stops.findIndex(s => s.stop === seen.stop) : -1, l = t.stops.slice(Math.max(0, from)).map(s => ({ stop: s.stop, arr: s.arr ?? s.dep, dep: s.dep ?? s.arr })).filter(s => s.arr);
  return l.map((s, i) => ({ ...s, dep: Math.min(Math.max(s.dep, s.arr + RUN.stand), l[i + 1] ? Math.max(s.arr, l[i + 1].arr - 10) : Infinity) }));
}
// what the trains tell of each other: the stop before each one, and the seconds between two
function habits(trips) {
  const before = new Map(), runs = new Map();
  for (const t of trips) for (let i = 1; i < t.stops.length; i++) {
    const [a, b] = [t.stops[i - 1], t.stops[i]], s = (b.arr ?? b.dep) - (a.dep ?? a.arr), k = `${t.route}|${b.stop}`;
    if (!before.has(k)) before.set(k, new Map()); const m = before.get(k); m.set(a.stop, (m.get(a.stop) || 0) + 1);
    if (s > 0) { const q = `${a.stop}|${b.stop}`; if (!runs.has(q)) runs.set(q, []); runs.get(q).push(s); }
  }
  return { before: (route, stop) => [...(before.get(`${route}|${stop}`) || [])].sort((a, b) => b[1] - a[1])[0]?.[0] || null, run: (a, b) => (runs.has(`${a}|${b}`) ? median(runs.get(`${a}|${b}`).slice()) : null) };
}

// the trains of `routes` that are out on the line at `now`: { trip, route, to, stop } standing at `stop`, or { trip, route, to,
// from, next, f } a share `f` of the way between two; `due`: when it reaches `next`. Trips still to set out are left out
// `known`: is this stop a station? The feed also names yards and timing points
export function trainsAt(feeds, routes, now, known = () => true) {
  const want = new Set(routes), out = [];
  for (const f of feeds) {
    const trips = f.stations ??= f.trips.map(t => ({ ...t, stops: t.stops.filter(s => known(s.stop.slice(0, -1))) })), usual = f.habits ??= habits(trips);
    for (const t of trips) {
      const { seen } = t; if (!want.has(t.route) || !seen || !t.stops.length) continue;
      const l = ahead(t, seen), first = l[0]; if (!first) continue;
      const base = { trip: t.trip, route: t.route, to: t.stops.at(-1).stop }, standing = seen.status === 1 && seen.stop === first.stop, left = seen.status === 1 && !standing && known(seen.stop.slice(0, -1));
      const prev = left ? seen.stop : standing ? null : usual.before(t.route, first.stop);
      if (seen.ts > now + 30 || !standing && !prev) continue; // it has not set out
      const go = (from, a, s, late) => { const p = (now - a) / Math.max(1, s.arr - a); out.push({ ...base, from, next: s.stop, due: s.arr, f: Math.min(late ? RUN.near : 1, Math.max(0, p)) }); };
      if (!standing && (now < first.arr || now - Math.max(f.ts, first.arr) < RUN.trust)) { go(prev, left ? Math.min(seen.ts + RUN.stand, first.arr - 1) : first.arr - (usual.run(prev, first.stop) || RUN.leg), first, true); continue; }
      const i = l.findIndex(s => now < s.dep); if (i < 0) { if (now < l.at(-1).arr + 60) out.push({ ...base, stop: l.at(-1).stop }); continue; }
      if (!i || now >= l[i].arr) out.push({ ...base, stop: l[i].stop, then: l[i + 1]?.stop, due: l[i + 1]?.arr }); else go(l[i - 1].stop, l[i - 1].dep, l[i], false);
    }
  }
  return out;
}

// the track a route runs on: `lines` its polylines [[x, y, z]...], `stations` id -> { x, y, z }
export function createWay(lines, stations) {
  const spots = lines.map(() => new Map()), sum = lines.map(l => l.reduce((c, p, i) => (i && c.push(c.at(-1) + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1])), c), [0]));
  const on = (i, id) => { const m = spots[i]; if (!m.has(id)) { const s = stations.get(id), p = s && project(lines[i], s.x, s.y); m.set(id, p && p.d < RUN.on ? p.s : null); } return m.get(id); };
  function along(i, s) {
    const l = lines[i], c = sum[i]; let k = 1; while (k < c.length - 1 && c[k] < s) k++;
    const a = l[k - 1], b = l[k], t = Math.min(1, Math.max(0, (s - c[k - 1]) / Math.max(1e-6, c[k] - c[k - 1])));
    return { p: [0, 1, 2].map(j => a[j] + (b[j] - a[j]) * t), dir: [b[0] - a[0], b[1] - a[1]] };
  }
  const id = s => s.slice(0, -1); // a platform's stop to its station's
  return {
    sum, on, along,
    // a train of trainsAt: { p: [x, y, z], dir, line, s }; `prefer`: the polyline to stay on while it serves
    place(t, prefer = 0) {
      const order = [prefer, ...lines.keys()].filter((x, i, a) => a.indexOf(x) === i && lines[x]);
      if (t.stop) {
        const st = stations.get(id(t.stop)); if (!st) return null;
        const i = order.find(k => on(k, id(t.stop)) !== null); if (i === undefined) return { p: [st.x, st.y, st.z], dir: [1, 0], line: -1, s: 0 };
        const s = on(i, id(t.stop)), b = t.then && on(i, id(t.then)), w = along(i, s), way = b !== undefined && b !== null && b < s ? -1 : 1;
        return { p: w.p, dir: w.dir.map(x => x * way), line: i, s };
      }
      const [A, B] = [stations.get(id(t.from)), stations.get(id(t.next))]; if (!A || !B) return null;
      const both = order.filter(k => on(k, id(t.from)) !== null && on(k, id(t.next)) !== null), len = k => Math.abs(on(k, id(t.from)) - on(k, id(t.next)));
      const i = both.sort((x, y) => len(x) - len(y) > 200 ? 1 : len(y) - len(x) > 200 ? -1 : 0)[0], ease = t.f * t.f * (3 - 2 * t.f); // it gathers speed, and brakes
      // no track of this line joins the two (a train sent another way): straight across
      if (i === undefined) return { p: ['x', 'y', 'z'].map(k => A[k] + (B[k] - A[k]) * ease), dir: [B.x - A.x, B.y - A.y], line: -1, s: 0 };
      const a = on(i, id(t.from)), b = on(i, id(t.next)), s = a + (b - a) * ease, w = along(i, s);
      return { p: w.p, dir: w.dir.map(x => (b < a ? -x : x)), line: i, s };
    },
  };
}
