// People getting on and off (artistic, not data): when a train stands at a platform some of those waiting walk to its
// nearest doors and are gone, some step out and climb the stairs or stay for another train, and new ones come down
// between trains. Every number is drawn afresh each time, so one train takes a crowd and the next nobody. Nobody is added
// or removed: whoever is aboard comes back later as someone else. No three.js.
import { roomZ } from '../nav/navmesh.js';
import { runOf, turnedOut } from '../core/shape.js';

const PACE = 4.4, CLIMB = 0.55;      // ft/s on the flat; a stair is walked at this share of it
const QUIET = 0.2;                   // share of trains nobody gets on, and that nobody gets off
const EDGE = 1.4, INSIDE = 2.5;      // ft: how far back from the edge one passes the doors, and past the car's side one is gone
const OFF = [0.3, 4], ON = [2, 9];   // s after the doors open: those getting off go first
const NEXT = [3, 16];                // s between people coming down the stairs
const CLEAR = 0.7, LANES = 9;        // ft kept from a column or bench; how many ways along a platform are tried

// does the walk a -> b pass through a rect grown by `m`?
function hits([au, av], [bu, bv], [u0, v0, u1, v1], m = 0) {
  let lo = 0, hi = 1;
  for (const [p, d, x0, x1] of [[au, bu - au, u0 - m, u1 + m], [av, bv - av, v0 - m, v1 + m]]) {
    if (Math.abs(d) < 1e-9) { if (p <= x0 || p >= x1) return false; continue; }
    const s = (x0 - p) / d, t = (x1 - p) / d; lo = Math.max(lo, Math.min(s, t)); hi = Math.min(hi, Math.max(s, t));
  }
  return hi - lo > 1e-6;
}

// a stair met from floor `r`: a line up it, `k` of its width across: { foot, step, top }. `foot` is on the floor, also where
// the stair stands beside it, behind the wall
function wayOn(ramp, r) {
  const [u0, v0, u1, v1] = runOf(ramp), u = ramp.ramp.axis === 'u', low = Math.abs(ramp.ramp.z0 - r.z) < Math.abs(ramp.ramp.z1 - r.z), into = (x, a, b) => Math.min(b - EDGE, Math.max(a + EDGE, x));
  const at = (end, k, out = 0) => turnedOut(ramp, ...(u ? [end ? u1 + out : u0 - out, v0 + (v1 - v0) * k] : [u0 + (u1 - u0) * k, end ? v1 + out : v0 - out]));
  return { ramp, line: k => { const [fu, fv] = at(!low, k, 0.4); return { foot: [into(fu, r.rect[0], r.rect[2]), into(fv, r.rect[1], r.rect[3])], step: at(!low, k), top: at(low, k) }; } };
}
const rolls = w => !!w.g.children?.[0]?.userData.look?.seated;
const mid2 = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

// `people`: [{ g, u, v, room, aboard }], `keeps`: room id -> rects nobody walks through; `trains`: each
// train's state (build.js), its `berths` the platforms it stops at; `put(g, u, v, z, heading|null)` places one, `redress(g, onFoot)` makes someone else of them,
// who walks if `onFoot`: a rider in a wheelchair takes no stair or escalator
export function createRiders({ nav, people, keeps, trains, put, redress, max = 12, rnd = Math.random }) {
  const pick = l => l[Math.floor(rnd() * l.length)], between = ([a, b]) => a + (b - a) * rnd(), some = n => (rnd() < QUIET ? 0 : Math.round(n * rnd() ** 1.4));
  const plats = new Map();
  for (const p of people) {
    const r = nav.byId.get(p.room); if (r?.kind !== 'platform') continue;
    if (!plats.has(r.id)) {
      const along = r.rect[3] - r.rect[1] >= r.rect[2] - r.rect[0], walls = [...(keeps.get(r.id) || []).filter(k => k[2] - k[0] > 0.01), ...r.holes];
      const ways = [...nav.portals.get(r.id).keys()].map(id => nav.byId.get(id)).filter(q => q.ramp && [...nav.portals.get(q.id).keys()].some(o => o !== r.id)).map(q => wayOn(q, r));
      plats.set(r.id, { r, along, walls, ways, spots: [], folk: [], next: between(NEXT) });
    }
    const P = plats.get(r.id), who = { ...p, P, state: p.aboard ? 'aboard' : 'wait', path: [], spot: null };
    if (!p.aboard) { who.spot = { u: p.u, v: p.v, who }; P.spots.push(who.spot); }
    P.folk.push(who); p.g.visible = !p.aboard;
  }

  // a way along the platform clear of what stands on it: straight there, or by a lane beside the edge or the middle
  function walk(P, a, b) {
    const { r, along, walls } = P, clear = pts => pts.every((q, i) => !i || nav.contains(r, ...mid2(pts[i - 1], q)) && !walls.some(w => hits(pts[i - 1], q, w, Math.min(CLEAR, ...[pts[i - 1], q].map(([u, v]) => Math.max(w[0] - u, u - w[2], w[1] - v, v - w[3], 0))))));
    if (clear([a, b])) return [b];
    const [c0, c1] = along ? [r.rect[0], r.rect[2]] : [r.rect[1], r.rect[3]], [ac, bc] = along ? [a[0], b[0]] : [a[1], b[1]], lane = c => (along ? [[c, a[1]], [c, b[1]]] : [[a[0], c], [b[0], c]]);
    const tries = Array.from({ length: LANES }, (_, i) => c0 + EDGE + (c1 - c0 - 2 * EDGE) * i / (LANES - 1)).sort((x, y) => Math.abs(x - ac) + Math.abs(x - bc) - Math.abs(y - ac) - Math.abs(y - bc));
    for (const c of tries) { const via = lane(c); if (clear([a, ...via, b])) return [...via, b]; }
    return null;
  }
  const send = (w, path, then, wait = 0) => { Object.assign(w, { state: 'walk', path: path.map(([u, v, z]) => ({ u, v, z })), then, wait, pace: PACE * (0.85 + rnd() * 0.35) }); };
  const release = w => { if (w.spot) { w.spot.who = null; w.spot = null; } };
  const vanish = w => { w.state = 'aboard'; w.path = []; w.g.visible = false; release(w); };
  const settle = w => { w.state = 'wait'; w.train = null; put(w.g, w.u, w.v, w.P.r.z, w.look ?? null); };
  const freeSpot = (P, near) => { const l = P.spots.filter(s => !s.who); return near && l.length ? l.sort((a, b) => Math.hypot(a.u - near[0], a.v - near[1]) - Math.hypot(b.u - near[0], b.v - near[1]))[Math.floor(rnd() * Math.min(4, l.length))] : pick(l); };
  function toSpot(w, from, wait) { const s = freeSpot(w.P, from), path = s && walk(w.P, from, [s.u, s.v]); if (!path) return false; release(w); w.spot = s; s.who = w; w.look = null; send(w, path, settle, wait); return true; }
  // up (or down) a stair and out of sight
  function leave(w, from, wait) {
    const far = ({ foot }) => Math.hypot(foot[0] - from[0], foot[1] - from[1]), k = 0.25 + 0.5 * rnd();
    for (const { ramp, foot, step, top } of w.P.ways.filter(x => !rolls(w) || x.ramp.kind === 'ramp').map(x => ({ ramp: x.ramp, ...x.line(k) })).sort((a, b) => far(a) - far(b)).slice(0, 3)) {
      const path = walk(w.P, from, foot); if (!path) continue;
      send(w, [...path, [...step, true], [...top, true]], vanish, wait); w.ramp = ramp; return true;
    }
    return false;
  }

  // the doors of a berthed train along one platform: where one stands before them, and where one is inside
  function doorsOf(tr, { side, room, edge }) {
    const P = plats.get(room); if (!P) return [];
    const [lo, hi] = P.along ? [P.r.rect[1], P.r.rect[3]] : [P.r.rect[0], P.r.rect[2]], at = (c, s) => (P.along ? [c, s] : [s, c]), wall = tr.t.at + side * tr.w / 2;
    return tr.cars.flatMap(c => c.door).map(s => s + tr.low).filter(s => s > lo + 2 && s < hi - 2).map(s => ({ out: at(edge + side * EDGE, s), in: at(wall - side * INSIDE, s) }));
  }
  function open(tr) {
    for (const b of tr.berths) {
      const P = plats.get(b.room), doors = doorsOf(tr, b); if (!P || !doors.length) continue;
      const off = P.folk.filter(w => w.state === 'aboard').sort(() => rnd() - 0.5).slice(0, some(max));
      for (const w of off) {
        const d = pick(doors), wait = between(OFF); redress(w.g);
        [w.u, w.v] = d.in; w.train = null; w.ramp = null;
        const go = rnd() < 0.75 ? leave(w, d.out, wait) || toSpot(w, d.out, wait) : toSpot(w, d.out, wait) || leave(w, d.out, wait);
        if (go) { w.path.unshift({ u: d.out[0], v: d.out[1] }); w.hid = true; }
      }
      // those who wait on this side of the platform; an island's other side waits for the other track
      const c = P.along ? 0 : 1, mid = (P.r.rect[c] + P.r.rect[c + 2]) / 2, island = trains.some(t => t.berths.some(x => x.room === b.room && x.side !== b.side));
      const here = P.folk.filter(w => w.state === 'wait' && (!island || Math.sign([w.u, w.v][c] - mid) !== b.side));
      for (const w of here.sort(() => rnd() - 0.5).slice(0, Math.min(max, some(here.length)))) {
        const s = P.along ? 1 : 0, d = doors.reduce((a, x) => (Math.abs(x.out[s] - [w.u, w.v][s]) < Math.abs(a.out[s] - [w.u, w.v][s]) ? x : a)), path = walk(P, [w.u, w.v], d.out);
        if (path) { send(w, [...path, d.in], vanish, between(ON)); w.train = tr; w.ramp = null; }
      }
    }
  }
  // the doors shut: whoever has not reached them stays, and waits where they stand
  function shut(tr) { for (const P of plats.values()) for (const w of P.folk) if (w.train === tr && w.state === 'walk') { if (w.path.length <= 1 && !w.wait) vanish(w); else if (w.wait > 0) { w.wait = 0; settle(w); } else { const at = [w.u, w.v]; w.train = null; if (!w.spot || !walkBack(w, at)) settle(w); } } }
  const walkBack = (w, at) => { const path = walk(w.P, at, [w.spot.u, w.spot.v]); if (path) send(w, path, settle); return !!path; };

  function move(w, dt) {
    if (w.wait > 0 && (w.wait = Math.max(0, w.wait - dt)) > 0) return;
    if (w.hid) { w.hid = false; w.g.visible = true; }
    const p = w.path[0]; if (!p) { w.then(w); return; }
    const du = p.u - w.u, dv = p.v - w.v, d = Math.hypot(du, dv), step = w.pace * (p.z ? CLIMB : 1) * dt;
    if (d <= step) { w.u = p.u; w.v = p.v; w.path.shift(); if (!w.path.length) { w.then(w); return; } } else { w.u += du / d * step; w.v += dv / d * step; }
    if (d > 0.01) w.look = Math.atan2(du, -dv);
    put(w.g, w.u, w.v, p.z ? roomZ(w.ramp, w.u, w.v) : w.P.r.z, w.look);
  }

  const was = new Map();
  return {
    plats,
    step(dt) {
      for (const tr of trains) { const now = tr.phase === 'dwell'; if (now !== !!was.get(tr)) { was.set(tr, now); (now ? open : shut)(tr); } }
      for (const P of plats.values()) {
        for (const w of P.folk) if (w.state === 'walk') move(w, dt);
        if ((P.next -= dt) > 0) continue;
        P.next = between(NEXT);
        // someone comes down the stairs, while there is room to stand
        const w = P.folk.find(x => x.state === 'aboard'), way = pick(P.ways); if (!w || !way) continue;
        const { foot, step, top } = way.line(0.25 + 0.5 * rnd()); redress(w.g, way.ramp.kind !== 'ramp'); [w.u, w.v] = top; w.ramp = way.ramp; w.train = null;
        if (toSpot(w, foot, 0)) { w.path.unshift(...[step, foot].map(([u, v]) => ({ u, v, z: true }))); w.hid = true; }
      }
    },
  };
}

// the pizza rat: from one end of its run to the other in a dash, then a while over its slice. `rats`: [{ g, run: [from, to] }]
const DASH = 7, FEAST = [4, 15]; // ft/s; s
export function createRats({ rats, put, rnd = Math.random }) {
  const wait = () => FEAST[0] + (FEAST[1] - FEAST[0]) * rnd(), all = rats.map(r => ({ ...r, s: 0, dir: 1, wait: wait() }));
  return { step(dt) {
    for (const r of all) {
      if ((r.wait -= dt) > 0) continue;
      const [a, b] = r.run, len = Math.hypot(b.u - a.u, b.v - a.v); r.s = Math.min(len, Math.max(0, r.s + r.dir * DASH * dt)); const t = r.s / len;
      put(r.g, a.u + (b.u - a.u) * t, a.v + (b.v - a.v) * t, a.z, Math.atan2((b.u - a.u) * r.dir, -(b.v - a.v) * r.dir));
      if (r.s === (r.dir > 0 ? len : 0)) { r.dir *= -1; r.wait = wait(); }
    }
  } };
}
