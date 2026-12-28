// The tracks beyond the station: every MTA track around it on its real alignment (data/tracks.json, pipeline/
// build_tracks.py), swept as the same bed, walls and rails the station draws, and joined to the ends of the station's own
// tracks. Where the drawn station and the survey differ by a few feet, the track eases from one to the other.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { shaded, solidMat, boxGeo } from '../kit/geom.js';
import { K } from '../kit/parts.js';
import { P } from '../ink.js';
import { tunnelOf } from './tunnels.js';
import { bent, unbend } from '../core/bend.js';

export const REACH = 5200; // ft from the station's middle: past the next stops on most lines
const CATCH = 120, ALONG = Math.cos(0.5), DEEP = 55, IN_LINE = 25, STEEP = 140; // ft, heading, ft: how far off a surveyed track may be and still be ours; one of its line's colour lying in line with ours may be off by STEEP, as its depth is a guess
const STUB = 24, RUN = 2600; // ft: how far a drawn track runs straight past its box before it joins the survey; how far a train runs down it
const BUMPER = 40; // ft: how near a surveyed track's end lies to a drawn one that ends with it
const EASE = 420, GRADE = 0.04, STEP = 45; // ft: the length a joint is eased over (longer where it climbs, at most this steep); vertex spacing
const BED = 1.9, HEAD = 12, SLAB = 4, KEEP = 60, CLEAR = 120; // ft: a tunnel's floor under its rail, its headroom, a platform's depth; how far past a platform a passing track stays clear; how far past its own end a track may still run beside a longer neighbour
const smooth = x => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

// the track as [u, v, z, s] every STEP ft or less, in the station's frame
function densify(pts) {
  const out = [[...pts[0], 0]]; let s = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(l / STEP));
    for (let k = 1; k <= n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, a[2] + (b[2] - a[2]) * k / n, s + l * k / n]);
    s += l;
  }
  return out;
}

// where surveyed track r carries on from the end E of drawn track t, or null
// (`h`: the way out of the station there)
function catchAt(r, { E, h }, t, along, out, len, color) {
  let best = null;
  for (let i = 1; i < r.pts.length; i++) {
    const p = r.pts[i - 1], q = r.pts[i]; if (Math.abs(p[0] - E[0]) > 300 || Math.abs(p[1] - E[1]) > 300) continue;
    const du = q[0] - p[0], dv = q[1] - p[1], l = Math.hypot(du, dv); if (!l) continue;
    const k = Math.min(1, Math.max(0, ((E[0] - p[0]) * du + (E[1] - p[1]) * dv) / (l * l))), u = p[0] + du * k, v = p[1] + dv * k, z = p[2] + (q[2] - p[2]) * k, s = p[3] + l * k;
    const d = Math.hypot(u - E[0], v - E[1]), dir = (du * h[0] + dv * h[1]) / l;
    if (d > CATCH || Math.abs(dir) < ALONG || Math.abs(z - t.rail) > (d < IN_LINE && r.t.color === color ? STEEP : DEEP)) continue;
    if ((dir > 0 ? r.pts.at(-1)[3] - s : s) < 90) continue; // it ends here: another carries on
    const cost = d + Math.abs(z - t.rail) * 0.5;
    if (!best || cost < best.cost) best = { cost, j: { s, sign: Math.sign(dir), out, h, len, du: E[0] - u, dv: E[1] - v, dz: t.rail - z, E: [...E, t.rail], track: t.id, t } };
  }
  return best;
}

// the city's [x, y, z] in a station's own (u, v, z)
export function localTo({ frame: { origin: [ox, oy], bearing_deg } }) {
  const b = bearing_deg * Math.PI / 180, c = Math.cos(b), n = Math.sin(b);
  return ([x, y, z]) => { const dx = x - ox, dy = y - oy; return [dx * c - dy * n, dx * n + dy * c, z]; };
}

const beside = (a, b) => Math.abs(a.at - b.at) > 5 && a.range[0] < b.range[1] && b.range[0] < a.range[1];

// the runs of surveyed track to draw round a station: [{ id, color, pts: [[u, v, z]...] }], and the joints made. The
// spec's tracks learn where they end (`stub`) and the way on from each end (`path`, points outwards) for the trains
export function approaches(spec, tracks) {
  const [ox, oy] = spec.frame.origin, local = localTo(spec), sp = spec.frame.bend || null, own = p => unbend(sp, p[0], p[1]);
  const [bu0, bv0, bu1, bv1] = spec.bounds || [0, 0, 0, 0], [mu, mv] = bent(sp, (bu0 + bu1) / 2, (bv0 + bv1) / 2);
  const near = [];
  for (const t of tracks) {
    if (!t.pts.some(p => Math.hypot(p[0] - ox, p[1] - oy) < REACH * 2.5)) continue;
    const pts = densify(t.pts.map(local));
    if (pts.some(p => Math.hypot(p[0] - mu, p[1] - mv) < REACH)) near.push({ t, pts, joints: [] });
  }
  // each open end of a drawn track catches the surveyed track that carries it on
  const boxes = [], joints = [], tries = [], loose = [];
  for (const t of spec.tracks) {
    const full = tunnelOf(spec, t), T = full.map(x => (spec.lines[t.line].stop ? Math.min(x, STUB) : x)), along = t.axis === 'v' ? 1 : 0, at = s => (along ? [t.at, s] : [s, t.at]);
    const lo = t.range[0] - T[0], hi = t.range[1] + T[1], end = (s, out) => { const [x, y, a] = bent(sp, ...at(s)); return { E: [x, y], h: along ? [Math.sin(a) * out, Math.cos(a) * out] : [Math.cos(a) * out, -Math.sin(a) * out] }; };
    t.stub = full.slice(); t.path = [null, null];
    boxes.push({ lo: at(lo), hi: at(hi), along, at: t.at, z: t.rail });
    if (!spec.lines[t.line].stop) continue;
    loose.push({ t, ends: [[end(lo, -1).E, 0], [end(hi, 1).E, 1]].filter(([, i]) => T[i] > 0) });
    for (const r of near) {
      const ends = [[lo, -1, T[0] > 0], [hi, 1, T[1] > 0]].filter(e => e[2]).map(([s, out]) => catchAt(r, end(s, out), t, along, out, hi - lo, t.color || spec.lines[t.line].color)).filter(Boolean);
      // one surveyed track that passes both ends is the track; two different ones are a crossing-over
      if (ends.length) tries.push({ t, r, ends, cost: ends.reduce((a, e) => a + e.cost, 0) / ends.length - (ends.length > 1 ? 60 : 0) });
    }
  }
  const settle = () => {
    const held = new Set(); joints.length = 0; for (const r of near) r.joints = [];
    for (const { t, r, ends } of tries.sort((a, b2) => a.cost - b2.cost)) for (const { j } of ends) {
      const end = `${t.id}|${j.out}`, spot = r.joints.some(k => k.t !== t && k.t.axis === t.axis && (Math.abs(k.s - j.s) < 200 || beside(k.t, t))); // one surveyed track is not two drawn side by side
      if (held.has(end) || spot) continue;
      held.add(end); j.id = r.t.id; r.joints.push(j); joints.push(j);
    }
  };
  settle();
  // two tracks side by side keep their order: where the survey lies off to one side, the nearest pairs can cross over
  const lies = j => j.t.at - (j.t.axis === 'v' ? 1 : -1) * j.out * (j.du * j.h[1] - j.dv * j.h[0]), swaps = [];
  for (const a of joints) for (const b of joints) if (a.out === b.out && a.t.at < b.t.at && a.t.axis === b.t.axis && a.t.line === b.t.line && Math.abs(a.t.rail - b.t.rail) < 8 && beside(a.t, b.t) && lies(a) > lies(b) + 3) {
    const pair = [[a.t, b.id], [b.t, a.id]].map(([t, id]) => tries.find(x => x.t === t && x.r.t.id === id));
    if (pair[0] && pair[1]) swaps.push(...pair);
  }
  if (swaps.length) { // and only where every end still joins
    const n = joints.length, was = swaps.map(x => x.cost);
    for (const x of swaps) x.cost = -1e3; settle();
    if (joints.length < n) { swaps.forEach((x, i) => { x.cost = was[i]; }); settle(); }
  }
  for (const j of joints) j.t.stub[j.out > 0 ? 1 : 0] = STUB;
  // an end nothing carries on, by a surveyed track that stops there too, is a bumper
  for (const { t, ends } of loose) for (const [E, i] of ends) if (!joints.some(j => j.t === t && (j.out > 0 ? 1 : 0) === i) &&
    near.some(r => [r.pts[0], r.pts.at(-1)].some(p => Math.hypot(p[0] - E[0], p[1] - E[1]) < BUMPER && Math.abs(p[2] - t.rail) < 14))) t.stub[i] = 0;
  const inside = q => { const p = [...own(q), q[2]]; return boxes.some(x => { const s = p[x.along ? 1 : 0], a = p[x.along ? 0 : 1], lo = x.lo[x.along ? 1 : 0], hi = x.hi[x.along ? 1 : 0]; return s > lo + 3 && s < hi - 3 && Math.abs(a - x.at) < 10 && Math.abs(p[2] - x.z) < 13; }); };
  // depths between stations are estimates: a track that only passes, and would cut through a platform, goes under it or over
  // it, whichever is nearer, on the same grade as a joint
  const plats = spec.rooms.filter(r => r.kind === 'platform');
  for (const { t, pts, joints: J } of near) if (!J.length) {
    const holds = plats.map(p => {
      const [u0, v0, u1, v1] = p.rect, on = pts.filter(q => { const [u, v] = own(q); return u > u0 && u < u1 && v > v0 && v < v1; });
      return { p, on, own: spec.lines[p.line]?.color === t.color && on.some(q => Math.abs(q[2] - p.z) < 10) }; // its line's own switches
    }).filter(h => h.on.length && !h.own);
    if (!holds.length) continue;
    const s0 = Math.min(...holds.map(h => h.on[0][3])) - KEEP, s1 = Math.max(...holds.map(h => h.on.at(-1)[3])) + KEEP;
    const under = Math.min(0, ...holds.map(h => h.p.z - SLAB - HEAD - 0.1 - Math.max(...h.on.map(q => q[2])))), over = Math.max(0, ...holds.map(h => h.p.z + HEAD + BED - Math.min(...h.on.map(q => q[2]))));
    const dz = -under <= over ? under : over;
    if (dz) for (const q of pts) q[2] += dz * (1 - smooth(Math.max(s0 - q[3], q[3] - s1) / Math.max(EASE, Math.abs(dz) / GRADE)));
  }
  const runs = [];
  for (const { t, pts, joints: J } of near) {
    // behind a joint the station draws it: as far as the same track's other joint, or for the length of the drawn track
    const span = J.map(j => { const k = J.find(x => x.track === j.track && x.sign !== j.sign); return k ? Math.abs(k.s - j.s) : j.len - 60; });
    const hidden = s => J.some((j, i) => { const d = (s - j.s) * j.sign; return d < 0 && -d < span[i]; });
    let run = [];
    const close = () => { if (run.length > 1) runs.push({ id: t.id, color: t.color, pts: run }); run = []; };
    const marks = J.map(j => ({ s: j.s, j })).sort((a, b2) => a.s - b2.s); let m = 0;
    for (const p of pts) {
      for (; m < marks.length && marks[m].s <= p[3]; m++) { const { j } = marks[m]; if (j.sign > 0) { close(); run = [j.E]; } else { run.push(j.E); close(); } }
      if (hidden(p[3])) { if (run.length > 1) close(); continue; }
      let q = [p[0], p[1], p[2]];
      for (const j of J) { const d = (p[3] - j.s) * j.sign; const E = Math.max(EASE, Math.abs(j.dz) / GRADE); if (d >= 0 && d < E) { const w = 1 - smooth(d / E); q = [q[0] + j.du * w, q[1] + j.dv * w, q[2] + j.dz * w]; } }
      const leaving = J.some(j => { const d = (p[3] - j.s) * j.sign; return d >= 0 && d < CLEAR; });
      if (Math.hypot(q[0] - mu, q[1] - mv) > REACH || !leaving && inside(q)) { close(); continue; }
      const last = run.at(-1); if (last && Math.hypot(q[0] - last[0], q[1] - last[1]) < 0.5) continue;
      run.push(q);
    }
    close();
  }
  for (const j of joints) j.t.path[j.out > 0 ? 1 : 0] = wayOn(j, runs);
  return { runs, joints };
}

// the way on from a joint, points outwards: its run, then whichever run starts where that one ends, up to RUN ft
function wayOn(j, runs) {
  const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), out = [], used = new Set();
  let at = j.E, dir = j.h, len = 0, reach = 1;
  while (len < RUN) {
    let best = null;
    for (const r of runs) if (!used.has(r)) for (const flip of [false, true]) {
      const n = r.pts.length, a = r.pts[flip ? n - 1 : 0], b = r.pts[flip ? n - 2 : 1], l = gap(a, b) || 1, d = gap(a, at), k = ((b[0] - a[0]) * dir[0] + (b[1] - a[1]) * dir[1]) / l;
      if (d < reach && k > (out.length ? 0.9 : 0.3) && (!best || d - k * 5 < best.c)) best = { c: d - k * 5, r, flip };
    }
    if (!best) break;
    used.add(best.r); reach = 12;
    for (const p of best.flip ? best.r.pts.slice().reverse() : best.r.pts) {
      const last = out.at(-1); if (last && gap(last, p) < 0.5) continue;
      if (last) { len += gap(last, p); dir = [(p[0] - last[0]) / gap(last, p), (p[1] - last[1]) / gap(last, p)]; }
      out.push(p); at = p; if (len > RUN) break;
    }
  }
  return out.length > 1 ? { pts: out, len } : null;
}
// `d` ft down a way on: [u, v, z, heading u, heading v]
export function along({ pts }, d) {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d <= l || i === pts.length - 1) { const k = d / l; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, (b[0] - a[0]) / l, (b[1] - a[1]) / l]; }
    d -= l;
  }
}

export const GROUND = -Infinity; // a corner that stands on the street, whatever the run's height
// a cross-section [[across, up]...] (closed) swept along a run, mitred at its vertices
export function sweep(pts, section, color) {
  const pos = [], rings = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, r = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
    return section.map(([x, y]) => [p[0] + r[0] * x, y === GROUND ? 0 : p[2] + y, -(p[1] + r[1] * x)]);
  });
  for (let i = 1; i < rings.length; i++) for (let k = 0; k < section.length; k++) {
    const k2 = (k + 1) % section.length, a = rings[i - 1][k], b = rings[i - 1][k2], c = rings[i][k2], d = rings[i][k];
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return shaded(g, color);
}
export const rect = (x0, x1, y0, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]];
const merged = geos => { const m = new THREE.Mesh(mergeGeometries(geos), solidMat()); m.userData.kit = true; return m; };

// one Part per surveyed track: tunnels keep their two low walls, viaducts stand on bents, or on a bank of earth, surface track lies on its bed
export function approachParts(runs, Part, { track: tk, box, el }) {
  const byId = new Map();
  for (const r of runs) { if (!byId.has(r.id)) byId.set(r.id, []); byId.get(r.id).push(r); }
  return [...byId].map(([id, rs]) => {
    const z = rs.flatMap(r => r.pts.map(p => p[2])), mean = z.reduce((a, b) => a + b, 0) / z.length;
    const part = new Part(`track-${id}`, { t: 'Subway track', cls: 'derived', s: `Track ${id} on the MTA’s own alignment. Its depth between stations is estimated: no public record gives it.`, refs: [{ id: 'mta-track-lrs' }], facts: [['Track', id]] });
    const { w, wall_t, floor_t, wall_h } = box, h = w / 2, base = -0.9 - floor_t, G = tk.gauge / 2 + 0.11;
    const bed = [], walls = [], rails = [], stripe = [], posts = [], fill = [];
    for (const { pts, color } of rs) {
      bed.push(sweep(pts, rect(-h, h, base, -0.9), P.trough));
      // split by height: walls only where the track runs under the street
      for (let i = 1, from = 0, under = pts[0][2] < -6; i <= pts.length; i++) {
        const now = i < pts.length ? pts[i][2] < -6 : !under;
        if (now === under) continue;
        const seg = pts.slice(from, Math.min(pts.length, i + 1));
        if (under && seg.length > 1) for (const x of [-h - wall_t, h]) walls.push(sweep(seg, rect(x, x + wall_t, base, wall_h), P.concreteDark));
        from = i; under = now;
      }
      for (const x of [-G, G]) rails.push(sweep(pts, rect(x - 0.18, x + 0.18, -0.5, 0), K.railSteel));
      if (color) stripe.push(sweep(pts, rect(-h + 0.6, h - 0.6, -0.85, 0.4), color));
      if (el.wall_t) { for (let i = 1; i < pts.length; i++) if (Math.min(pts[i - 1][2], pts[i][2]) + base > 0.5) fill.push(sweep([pts[i - 1], pts[i]], rect(-h, h, GROUND, base), P.concrete)); continue; }
      let acc = 0; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; acc += Math.hypot(b[0] - a[0], b[1] - a[1]); if (acc > el.bent_spacing && b[2] > 9) { acc = 0; posts.push(b); } }
    }
    part.mesh(merged(bed), null);
    if (walls.length) part.mesh(merged(walls), null).userData.lod = 1;
    Object.assign(part.mesh(merged(rails), null).userData, { lod: 1.2, fine: true });
    if (stripe.length) part.mesh(merged(stripe), null).userData.lodMax = 2; // until you are close, a track is its line's colour
    if (fill.length) part.mesh(merged(fill), null);
    if (posts.length) part.mesh(merged(posts.flatMap(p => [boxGeo(p[0] - h, p[0] - h + el.column_w, p[1] - 0.75, p[1] + 0.75, 0, p[2] + base), boxGeo(p[0] + h - el.column_w, p[0] + h, p[1] - 0.75, p[1] + 0.75, 0, p[2] + base)]).map(g => shaded(g, P.steelDark))), null);
    part.finish(); part.z = mean;
    return part;
  });
}
