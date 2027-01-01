// The poster's rules, the same for every station: which floors it comes apart into, how far they part, how the drawing
// fills the sheet, and where the bubbles, names and notes go. Floors part straight up or down, never sideways.
import { bent } from '../core/bend.js';
import { runOf, turnedOut } from '../core/shape.js';

export const SHEET = { w: 1000, h: 1500, cell: 5, edge: 44 }; // a 24 × 36 in sheet in its own units (1 = 1.73 pt); `cell`: how finely it is searched for room
// the ways to see any station, `az` round from its platforms, whose own axis is 270 and 360: none looks straight along them, and
// no two are near alike. Every station gets a sheet from each of the first VERSIONS; the rest stand in for one that fails
export const VERSIONS = 2, ANGLES = [{ id: 'crossing', name: 'The crossing', az: 302, el: 33 }, { id: 'spine', name: 'The spine', az: 250, el: 35 }, { id: 'cascade', name: 'The cascade', az: 336, el: 33 }, { id: 'return', name: 'The return', az: 206, el: 33 }, { id: 'far-side', name: 'The far side', az: 122, el: 33 }];
// draws and lays out sides until `want` pass, in their order; the ones it needs go together. → the ids that pass
export async function versions(angles, want, draw, lay) {
  const good = [], left = [...angles];
  while (good.length < want && left.length) { const now = left.splice(0, want - good.length); for (const a of now) await draw(a); const ok = await Promise.all(now.map(lay)); good.push(...now.filter((_, i) => ok[i]).map(a => a.id)); }
  return good;
}
export const LEVEL = 8; const NEAR = 12, SMALL = 0.15; // ft, ft, share: platforms this close are one floor; a scrap of a floor this near a far bigger one joins it
const HIDES = 0.3, LEAST = 45; // how much of a floor the ones above may hide; ft: the least two floors part

// a stair, escalator or elevator rides with the floor at its foot
export const footOf = r => (r.ramp ? Math.min(r.ramp.z0, r.ramp.z1) : r.z);
export const headOf = r => (r.ramp ? Math.max(r.ramp.z0, r.ramp.z1) : r.z);
const area = r => (r.rect[2] - r.rect[0]) * (r.rect[3] - r.rect[1]);

// a platform level is a floor; so is all that lies between two of them. Top to bottom, with no gap between: [{ id, name, from, to, z, lines }]
export function floorsOf(rooms, names = {}) {
  const flat = rooms.filter(r => !r.ramp && r.kind !== 'street' && Math.abs(r.z) > 5).sort((a, b) => b.z - a.z), out = [];
  const levels = []; for (const r of flat) if (r.kind === 'platform') { const l = levels.at(-1); if (l && l[0].z - r.z < LEVEL) l.push(r); else levels.push([r]); }
  const levelOf = r => levels.findIndex(l => r.z <= l[0].z + 4 && r.z >= l.at(-1).z - 4);
  for (const r of flat) { const l = levelOf(r), key = l >= 0 ? `p${l}` : `${r.z > 0 ? 'over' : 'under'}${levels.filter(x => x[0].z > r.z).length}`; const f = out.find(x => x.key === key); if (f) f.rooms.push(r); else out.push({ key, rooms: [r] }); }
  const size = f => f.rooms.reduce((s, r) => s + area(r), 0), gap = (a, b) => Math.min(...a.rooms.flatMap(x => b.rooms.map(y => Math.abs(x.z - y.z))));
  for (const f of [...out]) { if (f.key[0] === 'p') continue; const to = out.filter(g => g !== f && gap(f, g) < NEAR && f.rooms[0].z * g.rooms[0].z > 0 && size(f) < SMALL * size(g)).sort((a, b) => gap(f, a) - gap(f, b))[0]; if (to) { to.rooms.push(...f.rooms); out.splice(out.indexOf(f), 1); } }
  const floors = out.map(f => {
    const big = [...f.rooms].sort((a, b) => area(b) - area(a))[0], lines = [...new Set(f.rooms.filter(r => r.kind === 'platform').map(r => r.on))], z = f.rooms.map(r => r.z), id = big.kind === 'platform' ? lines.join('-') : big.id;
    return { id, name: big.kind === 'platform' ? 'Platforms' : big.name, z: big.z, top: Math.max(...z), low: Math.min(...z), lines, size: size(f) };
  });
  floors.push({ id: 'street', name: 'Street', z: 0, top: 0, low: 0, lines: [], size: 0 });
  floors.sort((a, b) => b.z - a.z);
  floors.forEach((f, i) => { if (floors.findIndex(g => g.id === f.id) < i) f.id += `-${i}`; }); // one line on two levels
  return floors.map((f, i) => ({ ...f, name: names[f.id] || f.name, to: i ? (floors[i - 1].low + f.top) / 2 : 1e4, from: i < floors.length - 1 ? (f.low + floors[i + 1].top) / 2 : -1e4 }));
}
export const tierOf = (floors, z) => floors.find(f => z >= f.from && z < f.to);

// and from each elevator's top: `lifts` [{ code, u, v, z0, z1 }] in the drawing's own frame
export const shaftsOf = (lifts, floors) => lifts.map(e => ({ id: e.code, from: tierOf(floors, e.z0).id, to: tierOf(floors, e.z1).id, u: e.u, v: e.v, z: e.z1 })).filter(g => g.from !== g.to && g.to !== 'street');
// a point of one drawing's plan in another's: `frame` { origin, bearing_deg }, v along the bearing, u a right angle clockwise of it
export const framed = ([u, v], a, b) => { const [s, c] = [Math.sin, Math.cos].map(f => f(a.bearing_deg * Math.PI / 180)), [S, C] = [Math.sin, Math.cos].map(f => f(b.bearing_deg * Math.PI / 180)), x = a.origin[0] + u * c + v * s - b.origin[0], y = a.origin[1] - u * s + v * c - b.origin[1]; return [x * C - y * S, x * S + y * C]; };

// from each stair's head to the floor it reaches, in the drawing's ft: { id, from, to, u, v, z }
export function guidesOf(rooms, floors, bend = null) { // `bend`: a curved station's spine (core/bend.js): the plan is straight, the drawing is not
  return rooms.filter(r => r.ramp).flatMap(r => {
    const [u0, v0, u1, v1] = runOf(r), { axis, z0, z1 } = r.ramp, head = headOf(r), far = z1 > z0; // z0 at the run's low end, z1 at its high end
    const from = tierOf(floors, footOf(r)).id, to = tierOf(floors, head).id; if (from === to || to === 'street') return []; // no street is drawn: a stair that climbs to it says so in words
    const [u, v] = turnedOut(r, axis === 'u' ? (far ? u1 : u0) : (u0 + u1) / 2, axis === 'v' ? (far ? v1 : v0) : (v0 + v1) / 2);
    const [x, y] = bent(bend, u, v); return [{ id: r.id, from, to, u: x, v: y, z: head }];
  });
}

// `masks`: { floor: { w, h, on } }, what each floor covers seen from here with none lifted, `ft` to a cell. Each floor is lifted
// until it uncovers enough of the one below; then the whole is sized to the sheet, and slack in its height goes between the
// floors. → { lift: { floor: ft }, ft: the sheet's height, dx, dy: the drawing's middle, in ft from the view's }
export function arrange(floors, masks, { ft, el, area: into }) {
  const up = Math.cos(el * Math.PI / 180), seen = floors.filter(f => masks[f.id]?.on.some(Boolean)), box = m => { let a = m.w, b = m.h, c = -1, d = -1; m.on.forEach((x, i) => { if (!x) return; const u = i % m.w, v = Math.floor(i / m.w); a = Math.min(a, u); c = Math.max(c, u); b = Math.min(b, v); d = Math.max(d, v); }); return [a, b, c + 1, d + 1]; };
  const hidden = (over, under, d) => { let n = 0, all = 0; under.on.forEach((x, i) => { if (!x) return; all++; const j = i + d * under.w; if (over[j]) n++; }); return n / all; };
  // how far each parts from the one above it, in cells; the street stands on the floor nearest it
  const gaps = [], home = seen.filter(f => f.id !== 'street').sort((a, b) => Math.abs(a.z) - Math.abs(b.z))[0], main = seen.filter(f => f.id !== 'street');
  let over = null, at = 0;
  for (const f of main) {
    const m = masks[f.id];
    if (over) { let d = Math.ceil(LEAST * up / ft); while (d < m.h && hidden(over, m, at + d) > HIDES) d++; gaps.push(d); at += d; }
    const next = over ? over.slice() : {}; over = Object.assign([], next); m.on.forEach((x, i) => { if (x) over[i + at * m.w] = 1; });
  }
  const fit = k => { let y = 0; const b = main.map((f, i) => { if (i) y += gaps[i - 1] * k; const [x0, y0, x1, y1] = box(masks[f.id]); return [x0, y0 + y, x1, y1 + y]; }); return [Math.min(...b.map(x => x[0])), Math.min(...b.map(x => x[1])), Math.max(...b.map(x => x[2])), Math.max(...b.map(x => x[3]))]; };
  const [X0, Y0, X1, Y1] = into; let k = 1, b = fit(1);
  while (k < 2.2 && (b[3] - b[1]) / (Y1 - Y0) < (b[2] - b[0]) / (X1 - X0)) b = fit(k += 0.05);
  const per = Math.max((b[2] - b[0]) / (X1 - X0), (b[3] - b[1]) / (Y1 - Y0)); // cells to a unit of the sheet
  const { w, h } = masks[main[0].id], lift = {}; let y = 0;
  main.forEach((f, i) => { if (i) y += gaps[i - 1] * k; lift[f.id] = -y * ft / up; });
  if (home) lift.street = lift[home.id]; for (const f of floors) lift[f.id] ??= 0;
  return { lift, ft: per * SHEET.h * ft, dx: ((b[0] + b[2]) / 2 - w / 2 - ((X0 + X1) / 2 - SHEET.w / 2) * per) * ft, dy: ((b[1] + b[3]) / 2 - h / 2 - ((Y0 + Y1) / 2 - SHEET.h / 2) * per) * ft };
}

const ACROSS = 30, REACH = 165, LONG = 150, KNEE = 11, GAP = 5, SPREAD = 26, APART = 48, ONDASH = 400, MOST = 64, LABEL = 12, BEHIND = 600; // what a leader pays for each cell it runs on over the station; how long a name's leader may be, past which the name is left off; how far a bubble, past which each unit costs thirty; a name's leader leaves level with its first line, this far, from this near its last letter, and lands this far from any other spot, a name's farther if it can; what it costs a name to land nearer, or on a dash; the most of the station a bubble's lines may cross; how far up its lens a bubble's label reaches, and what a line running behind it costs
const SHUN = 200; // what each cell of another floor costs that a bubble's line runs over, or a name's (`shun`: those cells)
const AIR = 16, LEAN = 400, OVER = 12; // a bubble asked to try one side of its spot (`lean`, an angle) pays this to go square to it; a bubble may lie over a track that only runs off the sheet, never over the station: what each covered cell costs
const cross = (a, b, c, d) => { const s = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0; };
export const crossings = lines => lines.flatMap((a, i) => lines.slice(i + 1).filter(b => cross(...a, ...b)).map(b => [a, b]));
const steps = (p, q, by) => { const n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / by)); return Array.from({ length: n + 1 }, (_, k) => [p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n]); };
export const through = (p, q, b, m = 4) => {
  let a = 0, z = 1; for (const k of [0, 1]) { const d = q[k] - p[k], lo = b[k] - m - p[k], hi = b[k + 2] + m - p[k]; if (!d) { if (lo > 0 || hi < 0) return false; continue; } a = Math.max(a, Math.min(lo / d, hi / d)); z = Math.min(z, Math.max(lo / d, hi / d)); }
  return a < z;
};
// the two lines that open from a spot onto a bubble, as the city map's lenses do (ui/pins.js): its tangents
export function wedgeOf([x, y], r, [u, v]) {
  const L = Math.hypot(x - u, y - v), t = Math.atan2(y - v, x - u), s = Math.acos(Math.min(1, r / L));
  return [1, -1].map(k => [x - Math.cos(t + k * s) * r, y - Math.sin(t + k * s) * r]);
}

// the same with the line between them: what may not cross another thing
const linesOf = (x, y, r, at) => { const L = Math.hypot(at[0] - x, at[1] - y); return [...wedgeOf([x, y], r, at), [x + (at[0] - x) * r / L, y + (at[1] - y) * r / L]].map(p => [p, at]); };

// room on the sheet for each thing: `busy` is what is drawn (cols × rows cells: 0 paper, 1 track, 2 the station itself, 3 its stairs and trains, which a line pays more to cross). An item
// { id, w, h, r?, at? } takes a box w × h, or a circle of radius r with a caption w × h under it; it is tied to `at`, or to the
// best of several. What is `first`, then the biggest, go first, each to the nearest clear paper from which its lines cross no
// others. A bubble then takes up what clear room is left round it, to `most`. → { id: { x, y, r, line, box } }, or null for no room
export function place(items, busy, { fixed = [], keep = 10, seen = new Map(), dashed = [] } = {}) {
  const { cell, w: W, h: H, edge } = SHEET, cols = W / cell, rows = H / cell, any = new Float64Array((cols + 1) * (rows + 1)), hard = any.slice(), put = {}, boxes = [...fixed], ties = [], round = [];
  for (const [sum, least] of [[any, 1], [hard, 2]]) for (let y = 0; y < rows; y++) for (let x = 0, s = 0; x < cols; x++) { s += +(busy[y * cols + x] >= least); sum[(y + 1) * (cols + 1) + x + 1] = sum[y * (cols + 1) + x + 1] + s; }
  const drawn = ([a, b, c, d], sum = any) => { const f = v => Math.floor(v / cell), g = v => Math.ceil(v / cell), q = (x, y) => sum[Math.min(rows, Math.max(0, y)) * (cols + 1) + Math.min(cols, Math.max(0, x))]; return q(g(c), g(d)) - q(f(a), g(d)) - q(g(c), f(b)) + q(f(a), f(b)); };
  const disc = (x, y, r, sum) => { let n = 0; for (let k = -5; k <= 5; k++) { const t = r * k / 5.5, half = Math.sqrt(r * r - t * t); n += drawn([x - half, y + t - r / 11, x + half, y + t + r / 11], sum); } return n; };
  const shape = (i, x, y, r = i.r) => (r ? [x - Math.max(r, i.w / 2), y - r, x + Math.max(r, i.w / 2), y + r + i.h] : [x - i.w / 2, y - i.h / 2, x + i.w / 2, y + i.h / 2]), under = (i, x, y, r) => [x - i.w / 2, y + r, x + i.w / 2, y + r + i.h];
  const hits = (a, b) => a[0] < b[2] + keep && b[0] < a[2] + keep && a[1] < b[3] + keep && b[1] < a[3] + keep, off = b => b[0] < edge || b[1] < edge || b[2] > W - edge || b[3] > H - edge;
  const over = (p, q, most = 3) => { const k = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / cell)); let n = 0; for (let j = 0; j <= k; j++) n += Math.min(most, busy[Math.floor((p[1] + (q[1] - p[1]) * j / k) / cell) * cols + Math.floor((p[0] + (q[0] - p[0]) * j / k) / cell)] || 0); return n; };
  const strange = (p, q, set) => steps(p, q, cell).filter(([x, y]) => set.has(Math.floor(y / cell) * cols + Math.floor(x / cell))).length;
  // what is drawn under a thing at a place is the same whatever else is on the sheet: kept from one layout to the next in `seen`
  const under0 = (i, x, y) => { const key = `${i.r || 0} ${i.w} ${i.h}`; if (!seen.has(key)) seen.set(key, new Map()); const m = seen.get(key), at = y * W + x; if (!m.has(at)) m.set(at, (i.r ? disc(x, y, i.r + 8, hard) + drawn(under(i, x, y, i.r)) : drawn(shape(i, x, y))) ? -1 : i.r ? disc(x, y, i.r, any) : 0); return m.get(at); };
  // a name's leader leaves its first line on the side its place is, level, then turns to it; it never doubles back, nor runs over its own words
  const ledger = (i, x, y, b, at) => {
    const right = at[0] > x, s = right ? 1 : -1, p = [x + i.row[+right] + s * GAP, y + i.row[2]];
    for (const u of [p[0] + s * KNEE, (right ? b[2] : b[0]) + s * GAP]) { const q = [u, p[1]]; if ((at[0] - u) * s >= 0 && !through(q, at, [b[0], y + i.row[2] + 6, b[2], b[3]], 0)) return [[p, q], [q, at]]; } // past the longer line under it, if it must
    return null;
  };
  const tied = (i, x, y, r, b, at) => (i.r ? linesOf(x, y, r, at) : i.row ? ledger(i, x, y, b, at) : [[[Math.min(b[2], Math.max(b[0], at[0])), Math.min(b[3], Math.max(b[1], at[1]))], at]]);
  const clear = (i, x, y, r, own) => !(i.r ? disc(x, y, r + 8, hard) + drawn(under(i, x, y, r)) : drawn(shape(i, x, y))) && !ties.some(t => t.id !== own && through(...t.seg, shape(i, x, y, r)));
  // its lines clear every other line, box and spot, and its own caption
  const free = (i, segs, x, y, r, at, own) => !segs.some(s => ties.some(t => t.id !== own && cross(...t.seg, ...s)) || boxes.some(o => o.id !== own && through(...s, o)) || (i.r && at[1] > y + r && through(...s, under(i, x, y, r + 6), 0))) && !boxes.some(o => o.id !== own && at[0] > o[0] - 6 && at[0] < o[2] + 6 && at[1] > o[1] - 6 && at[1] < o[3] + 6);
  const grow = () => { for (let more = true; more;) { more = false; for (const i of round) {
    const q = put[i.id], r = q.r + 3, b = shape(i, q.x, q.y, r), at = q.line[1]; if (r > i.most || off(b) || Math.hypot(at[0] - q.x, at[1] - q.y) < r + 16 || boxes.some(o => o.id !== i.id && hits(b, o)) || !clear(i, q.x, q.y, r, i.id)) continue;
    const segs = tied(i, q.x, q.y, r, b, at); if (!free(i, segs, q.x, q.y, r, at, i.id)) continue;
    q.r = r; q.box = b; q.line[0] = segs[0][0]; boxes.splice(boxes.findIndex(o => o.id === i.id), 1, Object.assign(b, { id: i.id })); ties.filter(t => t.id === i.id).forEach((t, k) => { t.seg = segs[k]; }); more = true;
  } } }; let grown = false;
  for (const i of [...items].sort((a, b) => !!b.first - !!a.first || (a.turn ?? 0) - (b.turn ?? 0) || (b.r || 0) - (a.r || 0) || b.w * b.h - a.w * a.h)) {
    if (!i.r && !i.first && !i.must && !i.wanted && !grown) { grow(); grown = true; }
    let best = null;
    for (let y = edge; y < H - edge; y += 10) for (let x = edge; x < W - edge; x += 10) {
      const b = shape(i, x, y); if (off(b) || boxes.some(o => hits(b, o)) || under0(i, x, y) < 0) continue;
      let ok = null;
      for (const at of i.at ? (Array.isArray(i.at[0]) ? i.at : [i.at]) : [null]) {
        const far = at ? Math.hypot(at[0] - x, at[1] - y) : i.right ? W - b[2] + H - b[3] : b[0] + H - b[3]; if ((best && far >= best.cost) || (at && (i.r ? far < i.r + 16 : far > REACH + i.w))) continue; // a thing tied to nothing, the title, goes low, and left or right
        ok ??= under0(i, x, y) >= 0 && !ties.some(t => through(...t.seg, b)); if (!ok) break;
        if (at && ties.some(t => Math.hypot(t.seg[1][0] - at[0], t.seg[1][1] - at[1]) < SPREAD)) continue; const segs = at ? tied(i, x, y, i.r, b, at) : []; if (!segs || (at && !i.r && segs.reduce((s, [p, q]) => s + Math.hypot(q[0] - p[0], q[1] - p[1]), 0) > REACH)) continue; if (at && !free(i, segs, x, y, i.r, at)) continue;
        const n = Math.max(0, ...segs.map(s => over(...s, i.r ? 2 : 3))); if (i.r && n > MOST) continue; const cost = far + (i.r ? 20 : 8) * n + ACROSS * Math.max(0, n - 16) + (i.shun && segs.length ? SHUN * Math.max(...segs.map(([p, q]) => strange(p, q, i.shun))) : 0) + (i.r ? OVER * under0(i, x, y) + (i.label && segs.some(s => through(...s, [x - i.label / 2, y + i.r - LABEL, x + i.label / 2, y + i.r + LABEL], 0)) ? BEHIND : 0) + 30 * Math.max(0, far - i.r - LONG) : ACROSS * 4 * dashed.filter(d => segs.some(s => cross(...s, ...d))).length + (at && dashed.some(([p, q]) => Math.abs(at[0] - p[0]) < 14 && at[1] > Math.min(p[1], q[1]) - 6 && at[1] < Math.max(p[1], q[1]) + 6) ? ONDASH : 0) + (at && ties.some(t => Math.hypot(t.seg[1][0] - at[0], t.seg[1][1] - at[1]) < APART) ? ONDASH : 0));
        const side = i.lean && at ? LEAN * (1 - ((x - at[0]) * Math.cos(i.lean) + (y - at[1]) * Math.sin(i.lean)) / far) : 0; if (!best || cost + side < best.cost) best = { cost: cost + side, side, x, y, b, segs, at };
      }
    }
    put[i.id] = best && { x: best.x, y: best.y, r: i.r, cost: best.cost - (best.side || 0), over: i.r ? under0(i, best.x, best.y) : 0, box: best.b, line: best.at && [best.segs[0][0], best.at], ...(i.row && best.segs.length > 1 && { knee: best.segs[0][1], row: [best.x + i.row[0], best.x + i.row[1], best.y + i.row[2]] }) };
    if (best) { boxes.push(Object.assign(i.first ? [best.b[0] - AIR, best.b[1] - AIR, best.b[2] + AIR, best.b[3] + AIR] : best.b, { id: i.id })); // clear paper round the title
      for (const seg of best.segs) ties.push({ id: i.id, seg }); if (i.r && i.most) round.push(i); }
  }
  if (!grown) grow();
  return put;
}

// the dashes as they are drawn: `guides` [{ id, from, to, a, b }] on the sheet, `floors` top to bottom, `cells` what each floor
// covers. A dash that would end in the air, or that hardly shows, is left out, and of several side by side one speaks for all
export const lands = ([x, y], cells, reach = 2) => { const cols = SHEET.w / SHEET.cell, u = Math.floor(x / SHEET.cell), v = Math.floor(y / SHEET.cell); for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) if (u + i >= 0 && u + i < cols && cells.has((v + j) * cols + u + i)) return true; return false; };
export function dashes(guides, floors, cells, { beside = 9, least = 16 } = {}) {
  const cols = SHEET.w / SHEET.cell, order = floors.map(f => f.id), on = ([x, y]) => x > 0 && y > 0 && x < SHEET.w && y < SHEET.h;
  const shown = g => { const above = order.slice(0, order.indexOf(g.from)).map(f => cells[f]); return steps(g.a, g.b, SHEET.cell).filter(p => on(p) && !above.some(c => c.has(Math.floor(p[1] / SHEET.cell) * cols + Math.floor(p[0] / SHEET.cell)))).length * SHEET.cell; };
  const good = guides.filter(g => on(g.a) && on(g.b) && lands(g.a, cells[g.from]) && lands(g.b, cells[g.to])).map(g => ({ ...g, shown: shown(g) })).filter(g => g.shown >= least).sort((a, b) => b.shown - a.shown), out = [];
  for (const g of good) if (!out.some(o => o.from === g.from && o.to === g.to && Math.abs(o.a[0] - g.a[0]) < beside && Math.min(o.a[1], g.a[1]) > Math.max(o.b[1], g.b[1]))) out.push(g);
  return out;
}

// who is in the halls: one person to `per` sq ft, thickest by the stairs and gates, where people really are. Drawn for
// scale and life, not counted. `inside(room, u, v)`: may someone stand there. → [{ room, u, v, z }]
// Round each of `looks` [u, v, z], where a close-up is taken, they gather in twos and threes; and stairs carry people too
export function crowdOf(rooms, inside, { per = 240, most = 420, near = 45, apart = 3.2, looks = [], round = 19, group = 12, step = 5.5 } = {}) {
  let seed = 7; const rnd = () => { let t = (seed += 0x6d2b79f5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }, ramps = rooms.filter(r => r.ramp), out = [];
  for (const r of rooms) {
    if (r.ramp || r.kind === 'street') continue;
    const [a, b, c, d] = r.rect, gates = (r.fare || []).map(f => (f.line ? [(f.line[0] + f.line[2]) / 2, (f.line[1] + f.line[3]) / 2] : f.axis === 'u' ? [f.from, f.at] : [f.at, f.from]));
    const draws = [...gates, ...ramps.filter(q => Math.abs(q.ramp.z0 - r.z) < 1 || Math.abs(q.ramp.z1 - r.z) < 1).map(q => [(q.rect[0] + q.rect[2]) / 2, (q.rect[1] + q.rect[3]) / 2])];
    const own = [], edge = r.kind === 'platform' ? 4.5 : 3, n = area(r) / (r.kind === 'platform' ? per / 2 : per), lines = (r.fare || []).map(f => f.line || (f.axis === 'u' ? [f.from, f.at, f.from + 3 * f.devices.reduce((s, d) => s + d[1], 0), f.at] : [f.at, f.from, f.at, f.from + 3 * f.devices.reduce((s, d) => s + d[1], 0)]));
    const off = ([x0, y0, x1, y1], u, v) => { const l = (x1 - x0) ** 2 + (y1 - y0) ** 2 || 1, t = Math.max(-0.3, Math.min(1.3, ((u - x0) * (x1 - x0) + (v - y0) * (y1 - y0)) / l)); return Math.hypot(u - x0 - t * (x1 - x0), v - y0 - t * (y1 - y0)); };
    const blocked = (u, v) => lines.some(l => off(l, u, v) < 6) || ramps.some(q => u > q.rect[0] - 2 && u < q.rect[2] + 2 && v > q.rect[1] - 2 && v < q.rect[3] + 2);
    for (let k = 0; k < n && own.length < most; k++) {
      const u = a + 3 + rnd() * (c - a - 6), v = b + 3 + rnd() * (d - b - 6), close = Math.min(1e3, ...draws.map(p => Math.hypot(p[0] - u, p[1] - v)));
      if (rnd() > 0.35 + Math.exp(-close / near) || blocked(u, v) || ![[0, 0], [edge, 0], [-edge, 0], [0, edge], [0, -edge]].every(([x, y]) => inside(r, u + x, v + y)) || own.some(p => Math.hypot(p.u - u, p.v - v) < apart)) continue;
      own.push({ room: r.id, u, v, z: r.z });
    }
    for (const [x, y] of looks.filter(l => Math.abs(l[2] - r.z) < 6 && l[0] > a && l[0] < c && l[1] > b && l[1] < d)) for (let k = 0; k < group * 6; k++) {
      const t = rnd() * 6.3, q = Math.sqrt(rnd()) * round, pair = rnd() * 6.3;
      if (own.filter(p => Math.hypot(p.u - x, p.v - y) < round).length < group) for (const [u, v] of [[x + q * Math.cos(t), y + q * Math.sin(t)], [x + q * Math.cos(t) + 2.6 * Math.cos(pair), y + q * Math.sin(t) + 2.6 * Math.sin(pair)]]) if (!blocked(u, v) && [[0, 0], [edge, 0], [-edge, 0], [0, edge], [0, -edge]].every(([x, y]) => inside(r, u + x, v + y)) && !own.some(p => Math.hypot(p.u - u, p.v - v) < 2.5)) own.push({ room: r.id, u, v, z: r.z });
    }
    out.push(...own);
  }
  for (const r of ramps) {
    const [u0, v0, u1, v1] = runOf(r), up = r.ramp.axis === 'v', long = up ? v1 - v0 : u1 - u0, wide = up ? u1 - u0 : v1 - v0;
    for (let s = 3 + rnd() * step; s < long - 3; s += step * (0.6 + rnd())) { const w = wide * (r.kind === 'escalator' ? 0.5 : 0.5 + (rnd() < 0.5 ? -1 : 1) * 0.18), [u, v] = turnedOut(r, u0 + (up ? w : s), v0 + (up ? s : w)); out.push({ room: r.id, u, v, on: true }); }
    // and on the piece of sidewalk a street stair comes up to, when a close-up draws it: one arriving, two beside the railing
    if (headOf(r) === 0 && r.kind === 'stair') for (const [s, w] of [[1.045, 0.5], [0.8, -0.32], [0.62, 1.32]]) { const k = r.ramp.z1 > r.ramp.z0 ? s : 1 - s, [u, v] = turnedOut(r, u0 + (up ? w * wide : k * long), v0 + (up ? k * long : w * wide)); out.push({ room: r.id, u, v, z: 0, walk: true }); }
  }
  return out;
}
// the next stop down the line each way: `heading` a unit [x, y] on the map from `here`; of the stations sharing a route, the nearest that way
// each service by its own next stop, nearest first: a local and an express on the same tracks part there. → [{ on: [route], to }]
export function nextStops(stations, here, routes, heading) {
  const by = new Map(); for (const r of routes) { const to = nextStop(stations, here, [r], heading); if (to) by.set(to, [...(by.get(to) || []), r]); }
  const first = nextStop(stations, here, routes, heading); return [...by].map(([to, on]) => ({ on, to })).sort((a, b) => (b.to === first) - (a.to === first));
}
// who leaves by which of the `ways` side by side: with four, the first service (the local) by the outer two and the rest by the inner. → [{ id, on: [way], is: [service] }]
export const leaveBy = (ways, first, more) => (ways.length === 4 && more.length ? [{ id: '', on: [ways[0], ways[3]], is: [first] }, { id: 'x', on: ways.slice(1, 3), is: more }] : [{ id: '', on: ways, is: [first, ...more] }]);
export function nextStop(stations, here, routes, heading) {
  return stations.filter(s => s.complex !== here.complex && s.routes.some(r => routes.includes(r) && (r !== 'S' || s.line === here.line))) // three shuttles share the letter S
    .map(s => ({ s, dx: s.x - here.x, dy: s.y - here.y })).map(q => ({ ...q, d: Math.hypot(q.dx, q.dy) }))
    .filter(q => (q.dx * heading[0] + q.dy * heading[1]) / q.d > 0.4).sort((a, b) => a.d - b.d)[0]?.s.name;
}

// the bubbles as big as they all have room for: sizes and orders are tried, since the first to choose may shut the others in;
// from the best of them each bubble in turn is made bigger while the whole gains by it. Names go in what is left. → { put, k, shape }, or null
const EMPTY = 10, HEAD = 130; // what each unit of bare paper over the drawing costs, past this much
const SMALLER = 8000, PUSHED = 15, BIG = 9000, UNNAMED = 8000, UNLED = 6000; // what is lost by drawing the station at half its size, four times over; and by each cell of it pushed off the sheet; what a bubble gains by being as big again: worth this many units of leader, and more to a small one than to a big; what a floor with no name costs, and a track that does not say where it goes
export function layOut(titles, bubbles, tags, busy, dashed = [], orders = 80) {
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, found = [], starts = [], seen = new Map();
  const names = early => tags.filter(x => x.must || x.wanted).map(x => ({ ...x, turn: x.wanted ? 3.5 : (early ?? rnd() < 0.5) ? 0.5 : 3 })); // the floors' own names go down before the bubbles, or straight after them, or some of each: whichever leaves the better sheet
  let last; const tried = (title, own, musts) => { const put = last = place([title, ...musts, ...own], busy, { seen, dashed }); return put.title && own.every(b => put[b.id]) ? own.reduce((s, b) => s + put[b.id].cost - BIG * Math.sqrt(b.r / b.full), 0) + musts.reduce((s, x) => s + (put[x.id] ? put[x.id].cost : x.must ? UNNAMED : UNLED), 0) : null; };
  for (const [shape, t] of Object.entries(titles)) for (const right of [false, true]) {
    const title = { id: 'title', first: true, turn: 0, right, ...t }; let best = null; if (!place([title], busy, { seen }).title) continue;
    for (let k = 1.04; k > 0.6 || (!best && k > 0.45); k -= 0.11) for (let o = 0; o < orders; o++) {
      const own = bubbles.map(b => ({ ...b, full: b.r, r: Math.max(LEAST_R, Math.round(b.r * k)), turn: o ? 1 + rnd() : 1 })), musts = names([0, 1, undefined][o % 3]), cost = tried(title, own, musts);
      if (cost !== null && (!best || cost < best.cost)) best = { cost, own, musts, put: last };
    }
    if (best) starts.push({ shape, title, best });
  }
  for (let { shape, title, best } of starts.sort((a, b) => a.best.cost - b.best.cost).slice(0, 2)) { // only the two likeliest places for the title are gone into
    // the best of them, shaken: some sizes and turns changed, kept when it is better. Every other time what is worst off, a name with no room or a bubble over a track, goes first
    for (let o = 0; o < 8 * orders; o++) {
      const aim = o % 2, worst = aim && [...best.own].sort((a, b) => best.put[b.id].over - best.put[a.id].over)[Math.floor(rnd() * 2)];
      const own = best.own.map(b => (b === worst ? { ...b, turn: 0.4 } : rnd() < 0.4 ? { ...b, turn: 1 + rnd(), lean: rnd() < 0.5 ? rnd() * 6.28 : b.lean, r: Math.max(LEAST_R, Math.round(b.r * (0.85 + 0.35 * rnd()))) } : b)).map(b => ({ ...b, r: Math.min(b.r, Math.round(b.full * 1.2)) }));
      const musts = (rnd() < 0.4 ? names() : best.musts).map(x => (aim && !best.put[x.id] ? { ...x, turn: 0.3 } : x)), cost = tried(title, own, musts); if (cost !== null && cost < best.cost) best = { cost, own, musts, put: last };
    }
    for (let more = true; more;) { more = false; for (const b of bubbles) { const own = best.own.map(x => (x.id === b.id ? { ...x, r: Math.round(x.r * 1.1) } : x)); if (own.find(x => x.id === b.id).r > b.r * 1.2) continue; const cost = tried(title, own, best.musts); if (cost !== null && cost < best.cost) { best = { ...best, cost, own, put: last }; more = true; } } }
    const put = place([title, ...best.musts, ...best.own.map(b => ({ ...b, most: Math.min(b.r * 1.25, b.full * 1.25) })), ...tags.filter(x => !x.must && !x.wanted).map(x => ({ ...x, turn: 4 }))], busy, { seen, dashed });
    if (best.own.every(b => put[b.id])) found.push({ put, k: best.own.reduce((s, b) => s + b.r / b.full, 0) / best.own.length, shape, score: -best.cost / bubbles.length - tags.reduce((s, x) => s + (put[x.id] ? 0 : x.must ? 150 : 40), 0) });
  }
  return found.sort((a, b) => b.score - a.score)[0] || null;
}

// where on the sheet the drawing should sit, and how big, so that title and bubbles all have room: tried on a quick drawing's
// cells (`busy`) before the full one is made. `at`: a bubble's spots. → { s, dx, dy } in the sheet's units, or null when nowhere will do
export function settle(titles, bubbles, busy, tries = [1.08, 1, 0.92].flatMap(s => [0, -80, -160, 80].flatMap(dy => [0, -45, 45].map(dx => ({ s, dx, dy }))))) {
  const { cell, w: W, h: H } = SHEET, cols = W / cell, rows = H / cell, keep = (v, n) => Math.min(n - 1, Math.max(0, Math.floor(v / cell))); let best = null;
  for (const { s, dx, dy } of tries) {
    const now = Array.from({ length: cols * rows }, (_, i) => busy[keep(((Math.floor(i / cols) + 0.5) * cell - H / 2 - dy) / s + H / 2, rows) * cols + keep(((i % cols + 0.5) * cell - W / 2 - dx) / s + W / 2, cols)]);
    const own = bubbles.map(b => ({ ...b, at: b.at.map(([x, y]) => [(x - W / 2) * s + W / 2 + dx, (y - H / 2) * s + H / 2 + dy]).filter(([x, y]) => x > 0 && y > 0 && x < W && y < H) })); if (own.some(b => !b.at.length)) continue;
    const l = layOut(titles, own, [], now, [], 2), lost = busy.reduce((n, v, i) => { if (v < 2) return n; const x = ((i % cols + 0.5) * cell - W / 2) * s + W / 2 + dx, y = ((Math.floor(i / cols) + 0.5) * cell - H / 2) * s + H / 2 + dy; return n + (x < 8 || y < 8 || x > W - 8 || y > H - 8); }, 0), high = ((Math.floor(busy.findIndex(v => v > 1) / cols) + 0.5) * cell - H / 2) * s + H / 2 + dy, score = l && l.score - SMALLER * (1 - s) - PUSHED * lost - EMPTY * Math.max(0, high - HEAD); if (l && (!best || score > best.score)) best = { s, dx, dy, score };
  }
  return best;
}

// what is wrong with a sheet laid out, measured on the sheet itself: → [what, ...], none when it is fit to be looked at.
// `dashes` as drawn, `cells` what each floor covers, `put` where everything went, `bubbles` their ids
const LEAST_R = 60, OFF = 8; // a smaller bubble shows nothing worth a bubble; a leader starting farther than this from its words belongs to nobody
export function faults({ dashes: drawn, cells, put, bubbles, busy }) {
  const out = [], boxes = Object.entries(put).filter(([, p]) => p).map(([id, p]) => ({ id, ...p })), on = p => lands(p, { has: i => busy[i] > 0 });
  for (const g of drawn) for (const [end, floor] of [['a', g.from], ['b', g.to]]) if (!lands(g[end], cells[floor])) out.push(`the dash from ${g.id} ends in the air`);
  for (const id of bubbles) { const p = put[id]; if (!p) { out.push(`${id} is not on the sheet`); continue; } if (p.r < LEAST_R) out.push(`${id} is too small to read`); if (!on(p.line[1])) out.push(`${id} points at bare paper`); }
  const ties = boxes.flatMap(p => (!p.line ? [] : (p.r ? linesOf(p.x, p.y, p.r, p.line[1]) : p.knee ? [[p.line[0], p.knee], [p.knee, p.line[1]]] : [p.line]).map(seg => ({ id: p.id, seg }))));
  ties.forEach((t, i) => { for (const o of ties.slice(i + 1)) if (o.id !== t.id && cross(...t.seg, ...o.seg)) out.push(`the lines of ${t.id} and ${o.id} cross`); for (const b of boxes) if (b.id !== t.id && through(...t.seg, b.box, 0)) out.push(`a line of ${t.id} runs through ${b.id}`); });
  for (const p of boxes) if (p.row && p.line) { const [[x, y], [u, v]] = p.line; if (Math.max(p.row[0] - x, x - p.row[1]) > OFF || Math.abs(y - p.row[2]) > OFF) out.push(`the line of ${p.id} starts away from its words`); if (Math.hypot(u - x, v - y) > REACH) out.push(`the line of ${p.id} is too long to follow`); if (!on([u, v])) out.push(`${p.id} points at bare paper`); }
  boxes.forEach((a, i) => { if (a.box[0] < 0 || a.box[1] < 0 || a.box[2] > SHEET.w || a.box[3] > SHEET.h) out.push(`${a.id} runs off the sheet`); for (const b of boxes.slice(i + 1)) if (a.box[0] < b.box[2] && b.box[0] < a.box[2] && a.box[1] < b.box[3] && b.box[1] < a.box[3]) out.push(`${a.id} lies over ${b.id}`); });
  return [...new Set(out)];
}

// is a station worth a poster? It must come apart into three floors or more, have a stair to every platform, and have most
// of its halls and stairs placed from a real plan or map: a sheet this close shows a guess as if it were known. → what is missing
export function lacks(spec, floors) {
  const known = r => r.src?.class && r.src.class !== 'estimated', part = l => (l.length ? l.filter(known).length / l.length : 0), ramps = spec.rooms.filter(r => r.ramp), halls = spec.rooms.filter(r => !r.ramp && !['platform', 'street'].includes(r.kind));
  return [floors.filter(f => f.size).length < 3 && 'fewer than three floors', spec.rooms.some(r => r.kind === 'platform' && !ramps.some(q => Math.abs(q.ramp.z0 - r.z) < 4 || Math.abs(q.ramp.z1 - r.z) < 4)) && 'a platform with no stair', part(halls) < 0.5 && 'halls not placed from a plan', part(ramps) < 0.5 && 'stairs not placed from a plan'].filter(Boolean);
}
