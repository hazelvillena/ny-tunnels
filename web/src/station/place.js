// Where fittings go in a room, as plain data (no meshes), so placement can be tested. Order matters: the column grid
// is structure with a sourced spacing, so it goes first; everything estimated (fare arrays, bins, people) is placed
// in the bays between columns and clear of stair openings, never through something else.

import { inside, runOf, turnedOut } from '../core/shape.js';
// whether a point stands on a room's floor, `m` ft clear of its walls
export const clearOf = (r, u, v, m) => !r.poly || [[0, 0], [m, 0], [-m, 0], [0, m], [0, -m]].every(([a, b]) => inside(r, u + a, v + b));

// footprints are [u0, v0, u1, v1] in ft
export const overlap = (a, b, m = 0) => a[0] < b[2] + m && b[0] < a[2] + m && a[1] < b[3] + m && b[1] < a[3] + m;
const rectAt = (u, v, r) => [u - r, v - r, u + r, v + r];

// platform columns: a row `back` ft in from each edge, one every `pitch` ft along the platform, none in an opening
export function columnGrid(r, pitch) {
  const [u0, v0, u1, v1] = r.rect, along = v1 - v0 > u1 - u0;
  const back = Math.min(4.5, (along ? u1 - u0 : v1 - v0) / 2 - 0.5);
  const a0 = along ? v0 : u0, a1 = along ? v1 : u1, pts = [];
  for (const e of r.edge || []) {
    const c = { u0: u0 + back, u1: u1 - back, v0: v0 + back, v1: v1 - back }[e];
    for (let s = a0 + pitch / 2; s < a1 - 2; s += pitch) { // the last stands on the floor, not at its very end
      const [cu, cv] = along ? [c, s] : [s, c];
      if (!r.holes.some(h => overlap(rectAt(cu, cv, 0), h, 1))) pts.push([cu, cv]);
    }
  }
  // bay centres lie halfway between column lines
  const bay = s => a0 + Math.round((s - a0) / pitch) * pitch;
  return { along, back, pitch, a0, a1, pts, bay };
}

// a fare array line `at` that crosses the platform moves to the nearest bay centre, so no column stands in it;
// its position is estimated (the record has counts, never positions), the columns are not
export function fareInBay(fc, grid) {
  const crosses = grid && !fc.line && (fc.axis === 'u') === grid.along;
  return crosses ? { ...fc, at: grid.bay(fc.at), moved: grid.bay(fc.at) !== fc.at } : fc;
}

// the floor in front of a room's turnstiles, both sides: what stands there would be in the way of everyone who pays
const APPROACH = 6; export const FOOT = 9, LANDS = 4; // and round the foot of a stair, and on its very landing
export const BESIDE = 3; // ft beside all of that: a body, and the bike or cart with it
export const APART = 5; // ft between two who stand about in a hall
export const RUN = 10; // and further, where riders come through: no column, and nobody stands about
export const approach = (r, { turnstile, emergency_gate }, ft = APPROACH) => (r.fare || []).filter(f => !f.line).map(f => {
  const len = f.devices.reduce((n, [id, k]) => n + (id === 'turnstile' ? k * turnstile.dims.pitch : id === 'emergency_gate' ? k * emergency_gate.dims.w : 0), 0);
  return Object.assign(f.axis === 'u' ? [f.from, f.at - ft, f.from + len, f.at + ft] : [f.at - ft, f.from, f.at + ft, f.from + len], { floor: true }); // bare floor, which an elevator may take
});

// estimated fittings at bay centres every `pitch` ft, starting `first` ft in, skipping openings and fare lines
export function inBays(grid, mid, pitch, first, keep) {
  const out = [];
  for (let s = grid.a0 + first; s < grid.a1 - first / 2; s += pitch) {
    const b = grid.bay(s), [u, v] = grid.along ? [mid, b] : [b, mid];
    if (!keep.some(k => overlap(rectAt(u, v, 0), k, 2))) out.push([u, v]);
  }
  return out;
}

// ---------- the floor riders need to step on and off: at both ends of every flight, and before an elevator's doors ----------
export const OPEN = 8; // ft of clear floor that is enough before an elevator's doors to turn them to the reader
export const STEP_OFF = 4, WAIT = 10, BEFORE = 5, STAND = 12, WIDE = 5; // ft off a flight's end nothing stands in, and no elevator does (pipeline/machines.py keeps it 15 where it can); ft before elevator doors, where a wheelchair turns (ada-elevators); and ft off both where nobody stands about
const at = (e, z) => (e.stops || [e.z0, e.z1]).some(s => Math.abs(s - z) < 1);
export const landsOf = (rooms, z, ft, beside = 0) => rooms.filter(r => r.ramp).flatMap(r => [r.ramp.z0, r.ramp.z1].flatMap((end, n) => {
  if (Math.abs(end - z) >= 1) return [];
  const k = r.ramp.axis === 'u' ? 0 : 1, f = [...r.rect]; f[k + 2 - 2 * n] = r.rect[k + 2 * n]; f[k + 2 * n] = r.rect[k + 2 * n] + (n ? ft : -ft); f[1 - k] -= beside; f[3 - k] += beside;
  return [Object.assign(f, { floor: true, of: r.id })];
}));
// `ft` of floor before the doors on an elevator's `side`, `half` its half width
export const beforeDoors = ({ u, v }, side, half, ft = BEFORE, w = 2) => {
  const o = side[1] === '1' ? 1 : -1, [a, b] = [o * half, o * (half + ft)].sort((x, y) => x - y);
  return Object.assign(side[0] === 'u' ? [u + a, v - w, u + b, v + w] : [u - w, v + a, u + w, v + b], { floor: true });
};
// the side an elevator's doors face: the one with the longest clear run of floor before it on every floor it stops at,
// short of stairs, turnstiles, other shafts and the platform's edge (estimated: no record says)
export function doorRun(spec, e, side, half, far = 30) {
  const o = side[1] === '1' ? 1 : -1, stops = (e.stops || [e.z0, e.z1]).filter(z => Math.abs(z) > 1);
  return Math.min(far, ...stops.map(z => {
    const flats = spec.rooms.filter(r => !r.ramp && r.kind !== 'street' && Math.abs(r.z - z) < 1), on = (u, v) => flats.some(r => clearOf(r, u, v, 0) && u > r.rect[0] + 2 * !!r.edge?.includes('u0') && u < r.rect[2] - 2 * !!r.edge?.includes('u1') && v > r.rect[1] && v < r.rect[3]);
    const stands = [...spec.rooms.filter(r => r.ramp && Math.min(r.ramp.z0, r.ramp.z1) < z + 7 && Math.max(r.ramp.z0, r.ramp.z1) > z - 1).map(r => r.rect),
      ...(spec.equipment || []).filter(q => q.code !== e.code && q.kind === 'elevator' && at(q, z)).map(q => [q.u - half, q.v - half, q.u + half, q.v + half]),
      ...flats.flatMap(r => (r.fare || []).filter(f => !f.line).map(f => { const k = f.axis === 'u' ? 0 : 1, [a, b] = f.span || [r.rect[k], r.rect[k + 2]]; return k ? [f.at - 2, a, f.at + 2, b] : [a, f.at - 2, b, f.at + 2]; }))];
    let d = 0;
    while (d < far && [-2, 2].every(w => (side[0] === 'u' ? on(e.u + o * (half + d + 0.5), e.v + w) : on(e.u + w, e.v + o * (half + d + 0.5)))) && !stands.some(k => overlap(beforeDoors(e, side, half, d + 1), k))) d++;
    return d;
  }));
}
export const facing = spec => ({ 90: ['u1', 'v1'], 180: ['u0', 'v1'], 270: ['u0', 'v0'] })[spec.view?.pictured] || ['u1', 'v0']; // the sides the reader sees, in its illustration if it has one
export function doorSide(spec, e, half) {
  const runs = ['u1', 'v0', 'u0', 'v1'].map(s => [doorRun(spec, e, s, half), s]), [run, side] = runs.reduce((a, b) => (b[0] > a[0] ? b : a)), seen = runs.filter(([d, s]) => d >= OPEN && facing(spec).includes(s)).sort((a, b) => b[0] - a[0])[0];
  if (run) return (seen || [run, side])[1]; // where the floor is as good, the side the reader sees
  // a shaft beside the floors it joins faces them
  const out = ({ rect: [a, b, c, d] }) => [Math.max(a - e.u, 0) || Math.min(c - e.u, 0), Math.max(b - e.v, 0) || Math.min(d - e.v, 0)];
  const [du, dv] = spec.rooms.filter(r => !r.ramp && r.kind !== 'street' && at(e, r.z)).map(out).filter(([x, y]) => x || y).sort((x, y) => Math.hypot(...x) - Math.hypot(...y))[0] || [0, -1];
  return Math.abs(du) > Math.abs(dv) ? (du > 0 ? 'u1' : 'u0') : dv > 0 ? 'v1' : 'v0';
}

// the nearest offset along `axis` ('u' | 'v') that moves footprint `fp` clear of everything in `keep` (0 if clear),
// within `max` ft; null if there is none
export function clearShift(fp, keep, axis, max = 30, step = 0.5) {
  const at = d => axis === 'u' ? [fp[0] + d, fp[1], fp[2] + d, fp[3]] : [fp[0], fp[1] + d, fp[2], fp[3] + d];
  for (let k = 0; k * step <= max; k++) for (const d of k ? [k * step, -k * step] : [0]) if (!keep.some(o => overlap(at(d), o))) return d;
  return null;
}

// ---------- what fills a room (typology family `amenity`), as plain data: [{ t, at: { u, v, z, axis, n } }] ----------
// Each type says where it goes (`place`): `hang` over the platform's middle, `mid` on its floor, `centre` once at its
// midpoint, `ceiling` in rows, `wall` along the walls, `fare` and `fare_one` on the wall nearest the turnstiles.
// A type with a `record_key` is drawn as many times as the MTA counts it, shared over the rooms it can be in, and not
// at all where the record has none. `keep` holds what stands on the floor, `wells` what passes through the ceiling, `walls` the runs [{ axis, n, at, a, b }].
export const footOf = (t, { u, v, axis, n, w: width }, proud = 0) => {
  const w = (width ?? t.dims.w ?? t.dims.len) / 2, d = t.dims.d ?? 0.5, [s0, s1] = proud ? [0, d + proud] : [-d / 2, d / 2], a = Math.min(n * s0, n * s1), b = Math.max(n * s0, n * s1);
  return axis === 'u' ? [u - w, v + a, u + w, v + b] : [u + a, v - w, u + b, v + w];
};
// where the street comes into a room: the end, on its floor, of each stair, escalator or ramp whose other end is the street
const fromStreet = (r, rooms) => feetOf(r, rooms.filter(q => q.ramp && Math.min(Math.abs(q.ramp.z0), Math.abs(q.ramp.z1)) < 1), q => Math.abs(q.ramp.z0) > Math.abs(q.ramp.z1));
// a hall with no street stair of its own is come to through the next one, where that has no gates: its stairs are the way in
export function doorsOf(r, rooms, seen = [r.id]) {
  const own = fromStreet(r, rooms); if (own.length) return own;
  const halls = rooms.filter(h => !h.ramp && !h.fare?.length && !/platform|street/.test(h.kind) && !seen.includes(h.id));
  return rooms.filter(q => q.ramp).flatMap(q => { const foot = feetOf(r, [q]), on = foot.length && halls.find(h => feetOf(h, [q]).length); return on && doorsOf(on, rooms, [...seen, on.id]).length ? foot : []; });
}
// the end on a room's floor of every way up or down from it
export const feetOf = (r, rooms, low = q => Math.abs(q.ramp.z0 - r.z) < Math.abs(q.ramp.z1 - r.z)) => rooms.filter(q => q.ramp).flatMap(q => {
  const [u0, v0, u1, v1] = runOf(q), { axis, z0, z1 } = q.ramp, first = low(q); if (Math.abs((first ? z0 : z1) - r.z) > 1) return [];
  const at = turnedOut(q, ...(axis === 'u' ? [first ? u0 : u1, (v0 + v1) / 2] : [(u0 + u1) / 2, first ? v0 : v1]));
  return at[0] > r.rect[0] - 3 && at[0] < r.rect[2] + 3 && at[1] > r.rect[1] - 3 && at[1] < r.rect[3] + 3 ? [at] : [];
});
// is (u, v) on the street's side of every line of gates in the room: null where no stair says which side that is
export function unpaid(r, doors, u, v) {
  const side = (f, [a, b]) => Math.sign(f.line ? (f.line[2] - f.line[0]) * (b - f.line[1]) - (f.line[3] - f.line[1]) * (a - f.line[0]) : (f.axis === 'u' ? b : a) - f.at);
  return doors.length ? doors.some(d => r.fare.every(f => side(f, d) === side(f, [u, v]))) : null;
}
// the wall a booth or a machine stands before, and as far to each side as it is deep, which it hides from a corner: nothing hangs there
export const BEHIND = 6;
export const behindOf = items => items.filter(i => i.t.place.where.startsWith('fare')).map(({ t, at }) => { const [a, b, c, d] = footOf(t, at), out = 1 + t.dims.d; return at.axis === 'u' ? [a - out, b - BEHIND, c + out, d + BEHIND] : [a - BEHIND, b - out, c + BEHIND, d + out]; });
// the floor a buyer and the next in line stand on in front of a machine, and one rider asking at a booth
export const QUEUE = { fare: 5, fare_one: 3 };
export const queueOf = (t, at) => footOf(t, at, QUEUE[t.place.where] - 0.01);
// ft a machine stands off the railing that shuts a fare line, and that railing's footprints
export const RAIL_OFF = 2;
export const railsOf = r => (r.fare || []).filter(f => f.axis).flatMap(f => (f.rail || []).map(([a, b]) => (f.axis === 'u' ? [a, f.at - 0.2, b, f.at + 0.2] : [f.at - 0.2, a, f.at + 0.2, b])));
export function furnish(r, types, { grid = null, walls = [], keep = [], wells = r.holes || [], share = () => null, top = r.z + 10, doors = [], lanes = [], steps = [] }) {
  const out = [], air = [], [u0, v0, u1, v1] = r.rect, along = grid ? grid.along : v1 - v0 > u1 - u0;
  const a0 = along ? v0 : u0, a1 = along ? v1 : u1, mid = along ? (u0 + u1) / 2 : (v0 + v1) / 2, breadth = along ? u1 - u0 : v1 - v0;
  const at = (s, c = mid, axis = along ? 'v' : 'u', n = 1) => ({ u: along ? c : s, v: along ? s : c, z: r.z, axis, n });
  const add = (t, p, set, fp) => { if (t.place.where !== 'wall' && !t.place.where.startsWith('fare') && !clearOf(r, p.u, p.v, 3)) return; out.push({ t, at: p }); set.push(fp); };
  const across = along ? 'u' : 'v'; // a hung sign faces the length of the platform
  // what hangs moves along to the nearest bay clear of the stairs and lifts that pass through the ceiling
  const hung = (t, s, axis, gap) => (grid ? [0, 1, -1, 2, -2, 3, -3] : [0]).map(k => at(grid ? grid.bay(s + k * grid.pitch) : s, mid, axis)).find(p => { const f = footOf(t, p); return (along ? p.v : p.u) > a0 && (along ? p.v : p.u) < a1 && !wells.some(k => overlap(f, k, 1)) && !air.some(k => overlap(f, k, gap)); });
  for (const t of types.filter(t => t.place.on.includes(r.kind))) {
    const { where, pitch, first = 0 } = t.place, n = t.record_key ? share(t) : null;
    if (t.record_key && !n) continue;
    const step = n ? (a1 - a0) / n : pitch, start = n ? step / 2 : first;
    if (where === 'centre') { const p = hung(t, (a0 + a1) / 2, along ? 'v' : 'u', 0); if (p) add(t, p, air, footOf(t, p)); }
    else if (where === 'hang' && breadth > t.dims.w) for (let s = a0 + start; s < a1; s += step) {
      const p = hung(t, s, across, 6); if (p) add(t, p, air, footOf(t, p));
    } else if (where === 'mid') for (let s = a0 + start; s < a1; s += step) {
      const p = [0, 1, -1, 2, -2].map(k => at(grid.bay(s + k * grid.pitch))).find(p => !keep.some(k => overlap(footOf(t, p), k, 2)));
      if (p) add(t, p, keep, footOf(t, p));
    } else if (where === 'ceiling') {
      const rows = Math.max(1, Math.round(breadth / 14));
      for (let i = 0; i < rows; i++) for (let s = a0 + first; s < a1; s += pitch) { const p = at(s, (along ? u0 : v0) + breadth * (i + 0.5) / rows); if (clearOf(r, p.u, p.v, 3) && !wells.some(k => overlap(footOf(t, p), k))) out.push({ t, at: p, top }); }
    } else if (where === 'wall') for (const w of walls) for (let s = w.a + first; s < w.b - t.dims.w / 2; s += pitch) {
      const p = { ...(w.axis === 'u' ? { u: s, v: w.at } : { u: w.at, v: s }), z: r.z, axis: w.axis, n: w.n };
      if (!keep.some(k => overlap(footOf(t, p, 1), k))) add(t, p, keep, footOf(t, p, 0.01));
    }
  }
  if (r.fare?.length) sell();
  return out;

  // a booth and the machines share the walls before the gates: whichever is set first takes the best place, so both orders are tried,
  // each minding the railing from the start and not
  function sell() {
    const f = r.fare[0], fl = f.from + 8, c = f.line ? [(f.line[0] + f.line[2]) / 2, (f.line[1] + f.line[3]) / 2] : f.axis === 'u' ? [fl, f.at] : [f.at, fl], far = p => Math.hypot(p.u - c[0], p.v - c[1]), rails = railsOf(r);
    const todo = types.filter(t => t.place.on.includes(r.kind) && t.place.where.startsWith('fare') && breadth > t.dims.d + 8).map(t => [t, t.place.where === 'fare_one' ? 1 : t.record_key ? share(t) || 0 : 0]);
    const slotsOf = t => walls.flatMap(w => { const q = []; for (let s = w.a + t.dims.w / 2 + 1; s <= w.b - t.dims.w / 2 - 1; s += 0.5) q.push({ ...(w.axis === 'u' ? { u: s, v: w.at } : { u: w.at, v: s }), z: r.z, axis: w.axis, n: w.n }); return q; }).filter(p => unpaid(r, doors, p.u, p.v) !== false).sort((a, b) => far(a) - far(b)); // you pay before the gates
    const set = (order, heed) => {
      const got = [], stands = [...keep]; let cost = 0;
      for (const [t, n] of order) for (let left = n, slots = slotsOf(t); left > 0; left--) {
        const near = (p, m) => doors.some(([u, v]) => overlap(footOf(t, p), [u, v, u, v], m)), free = slots.filter(p => !near(p, LANDS) && !stands.some(k => (k.floor ? overlap(footOf(t, p), k) : overlap(footOf(t, p, 4), k, 0.4)))), walks = p => +near(p, FOOT), shuts = p => +lanes.some(k => overlap(footOf(t, p), k, -1)), queues = p => +lanes.some(k => overlap(queueOf(t, p), k)), turned = p => +((p.axis === 'u' ? -p.n : p.n) < 0), fenced = p => +rails.some(k => overlap(footOf(t, p), k, RAIL_OFF));
        // as many as the room holds: never on a stair's landing, better not in front of the stair you come down by, nor in the gates' own floor or with its queue across it, nor against the railing; and, all else being equal, with its face to the reader
        const [price, p] = free.map(p => [128 * shuts(p) + 64 * walks(p) + 32 * queues(p) + 8 * +lanes.some(k => overlap(footOf(t, p), k, RUN - APPROACH)) + 24 * +steps.some(k => overlap(footOf(t, p), k)) + 2 * heed * fenced(p) + turned(p), p]).sort((a, b) => a[0] - b[0])[0] || []; if (!p) { cost += 256 * left; break; }
        cost += price + 2 * !heed * fenced(p); got.push([t, p]); stands.push(footOf(t, p, 0.01));
      }
      return { got, cost };
    };
    const tries = [1, 0].flatMap(heed => [todo, [...todo].reverse()].map(o => set(o, heed))), best = tries.reduce((a, b) => (b.cost < a.cost ? b : a));
    for (const [t, p] of best.got) add(t, p, keep, footOf(t, p, 0.01));
  }
}
// ---------- what hangs on a room's walls (typology family `wall_art`): [{ t, at: { u, v, z, axis, n, w, pick } }] ----------
// Which piece hangs where is estimated: no record says. A type's `share` is how often it is picked. A long one (`long`:
// the least length worth hanging) takes the middle of a wall that has room for it, cut to the wall; the framed ones
// fill what is left, mostly one kind to a wall, as they are sold and hung.
const ART = { ends: 5, gap: 3.4, clear: 1.5, long_wall: 30, long_each: 2, one_kind: 0.8 }; // ft from a wall's ends, between frames, and the least beside a long piece; the least wall for a long piece; one such wall in `long_each` has one
export function hang(r, types, { walls = [], keep = [], behind = [], seed = 1 }) {
  const out = [], hung = [], mine = types.filter(t => t.place.on.includes(r.kind)); const picks = {}; let q = seed;
  const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647; // `picks` deals each set's pictures in turn: none comes back until its set has run out
  const pickOf = ts => { let x = rnd() * ts.reduce((n, t) => n + t.place.share, 0); return ts.find(t => (x -= t.place.share) < 0) || ts.at(-1); };
  const framed = mine.filter(t => !t.place.long); if (!framed.length) return out;
  for (const wall of walls) {
    const at = (s, w) => ({ ...(wall.axis === 'u' ? { u: s, v: wall.at } : { u: wall.at, v: s }), z: r.z, axis: wall.axis, n: wall.n, w });
    const put = (t, s, w) => { const p = { ...at(s, w), pick: picks[t.set] ??= seed % 24 }; if (keep.some(k => overlap(footOf(t, p, 1), k)) || hung.some(k => overlap(footOf(t, p, 1), k)) || behind.some(k => overlap(footOf(t, p), k))) return false; keep.push(footOf(t, p, 0.01)); hung.push(footOf(t, { ...p, w: (w ?? t.dims.w) + 2 * ART.clear }, 0.01)); out.push({ t, at: p }); picks[t.set] += t.in_row || 1; return true; };
    const L = wall.b - wall.a, long = mine.filter(t => t.place.long && L - 2 * ART.ends >= t.place.long);
    if (L >= ART.long_wall && long.length && rnd() * ART.long_each < 1) { const t = pickOf(long), w = Math.min(t.dims.w, L - 2 * ART.ends), c = (wall.a + wall.b) / 2; [0, 1, -1, 2, -2, 3, -3].some(k => Math.abs(k * 4) <= (L - w) / 2 - 1 && put(t, c + k * 4, w)); }
    const usual = pickOf(framed);
    for (let s = wall.a + ART.ends / 2; s < wall.b - ART.ends / 2;) {
      const t = rnd() < ART.one_kind ? usual : pickOf(framed), w = t.dims.w;
      if (s + w > wall.b - ART.ends / 2) break;
      s += put(t, s + w / 2, w) ? w + ART.gap : 2;
    }
  }
  return out;
}
// ceiling columns of a wide room under the street: two rows a quarter in from the walls, on the line's column spacing.
// None in front of the gates, nor within FOOT of the foot of a flight. Estimated, and only for spans a flat roof needs help with; halls wider than HALL are drawn clear
const SPAN = 24, HALL = 72;
export function roomColumns(r, pitch, keep, feet = []) {
  const [u0, v0, u1, v1] = r.rect, along = v1 - v0 > u1 - u0, b = along ? u1 - u0 : v1 - v0, a0 = along ? v0 : u0, a1 = along ? v1 : u1, pts = [];
  if (b < SPAN || b > HALL) return pts;
  for (const k of [0.25, 0.75]) for (let s = a0 + pitch / 2; s < a1; s += pitch) {
    const c = (along ? u0 : v0) + b * k, [u, v] = along ? [c, s] : [s, c];
    if (clearOf(r, u, v, 2) && !feet.some(([a, b]) => overlap([u, v, u, v], [a, b, a, b], FOOT)) && !keep.some(q => overlap(rectAt(u, v, 0.6), q, 1.5))) pts.push([u, v]);
  }
  return pts;
}

// whether an elevator, a ramp or the street itself reaches a room without steps
export const stepFree = (spec, r) => Math.abs(r.z) < 1 || spec.rooms.some(q => q.kind === 'ramp') || (spec.equipment || []).some(e => e.kind === 'elevator' && (e.stops || [e.z0, e.z1]).some(z => Math.abs(z - r.z) < 1) && e.u > r.rect[0] - 15 && e.u < r.rect[2] + 15 && e.v > r.rect[1] - 15 && e.v < r.rect[3] + 15);
