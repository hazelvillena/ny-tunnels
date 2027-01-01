// The one guest: a real person (library/people.json guests) hidden in the city, at one station at a time. Get close and it
// is a win, and he is somewhere else. Where next: a few stations he has not been to are drawn by lot, and he goes to the one
// farthest from everywhere he has been (Mitchell's best candidate), so his stops spread over the whole city and none comes
// twice before all have come once. The wins stay in this browser. No three.js, no DOM.
const LOTS = 6, FIRST = 12;             // stations drawn by lot each time; the first is one of this many busiest, where people look first
const KEY = 'nyt-zohran';
const WALK = 10, FLOOR = 4;             // ft: this near on foot, on the same floor
const CLOSE = 75, MIDDLE = 0.6;         // ft of view height, and how far off the middle of the screen, when you look from outside
const WALL = 3, ROOM = 2;               // ft he keeps from the edge of a floor, and from what stands on it

export function nextPlace(stations, seen, rnd = Math.random) {
  const by = new Map(stations.map(s => [s.id, s])), been = seen.map(id => by.get(id)).filter(Boolean);
  if (!been.length) return stations.toSorted((a, b) => b.riders - a.riders)[Math.floor(rnd() * Math.min(FIRST, stations.length))];
  const left = stations.filter(s => !seen.includes(s.id)), far = s => Math.min(...been.map(b => Math.hypot(b.x - s.x, b.y - s.y)));
  const lots = Array.from({ length: Math.min(LOTS, left.length) }, () => left.splice(Math.floor(rnd() * left.length), 1)[0]);
  return lots.map(s => [far(s), s]).sort((a, b) => b[0] - a[0])[0][1];
}

// `stations`: [{ id, x, y, boro, riders }]; `store`: localStorage or alike; `want`: a station id to start at, which is not kept
export function createHunt({ stations, store, want = null, rnd = Math.random }) {
  const has = id => stations.some(s => s.id === id);
  let was = {}; try { was = JSON.parse(store.getItem(KEY)) || {}; } catch { /* nothing kept, or not ours */ }
  let wins = Number.isInteger(was.wins) ? was.wins : 0, seen = Array.isArray(was.seen) ? was.seen.filter(has) : [], at = has(was.at) ? was.at : nextPlace(stations, seen, rnd).id;
  const keep = () => { try { store.setItem(KEY, JSON.stringify({ wins, seen, at })); } catch { /* a browser that keeps nothing: the count lasts as long as the page */ } };
  keep(); if (has(want)) at = want;
  const place = () => stations.find(s => s.id === at);
  return {
    get wins() { return wins; }, get at() { return at; }, get place() { return place(); },
    // you found him: one more win, and where he is now
    found() {
      wins++; if (!seen.includes(at)) seen.push(at);
      if (seen.length >= stations.length) seen = [at];
      at = nextPlace(stations, seen, rnd).id; keep(); return place();
    },
  };
}

// are you close to him? on foot by the ft between you, otherwise by how near you have zoomed with him in the middle
export const near = ({ walk, ft, rise, span, x, y }) => (walk ? ft < WALK && rise < FLOOR : span < CLOSE && Math.max(Math.abs(x), Math.abs(y)) < MIDDLE);

// the same station and win always give the same spot, so a reload does not move him
export function randFrom(id, n = 0) { let s = [...`${id}${n}`].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 2147483646, 7) + 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

// somewhere to stand: a platform of the station's own (you land on one), else a hall, clear of its edges and of everything on it (`keeps`: room id -> rects)
export function standAt(nav, keeps, rnd) {
  const all = nav.rooms.filter(r => !r.ramp && !r.mate && keeps.has(r.id)), hit = ([a, b, c, d], u, v, m) => u > a - m && u < c + m && v > b - m && v < d + m;
  for (const rooms of [['platform'], ['concourse', 'mezzanine']].map(kinds => all.filter(r => kinds.includes(r.kind)))) for (const m of [ROOM, 1, 0]) for (let k = 0; k < 200 && rooms.length; k++) {
    const r = rooms[Math.floor(rnd() * rooms.length)], [a, b, c, d] = r.rect, u = a + rnd() * (c - a), v = b + rnd() * (d - b);
    const floor = [[-WALL, 0], [WALL, 0], [0, -WALL], [0, WALL]].every(([x, y]) => nav.contains(r, u + x, v + y));
    if (floor && !keeps.get(r.id).some(q => hit(q, u, v, m)) && !(r.holes || []).some(q => hit(q, u, v, m))) return { u, v, z: r.z, room: r.id };
  }
  return null;
}
