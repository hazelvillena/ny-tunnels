// The poster's rules, the same for every station: which floors it comes apart into, how far they part, how the drawing
// fills the sheet, and where the bubbles, names and notes go. Floors part straight up or down, never sideways.
import { runOf, turnedOut } from '../core/shape.js';

export const SHEET = { w: 1000, h: 1500, cell: 5, edge: 44 }; // a 24 × 36 in sheet in its own units (1 = 1.73 pt); `cell`: how finely it is searched for room
// three ways to see any station, `az` round from its platforms: a sheet each
export const ANGLES = [{ id: 'crossing', name: 'The crossing', az: 302, el: 33 }, { id: 'cascade', name: 'The cascade', az: 336, el: 33 }, { id: 'spine', name: 'The spine', az: 270, el: 35 }];
const LEVEL = 8, NEAR = 12, SMALL = 0.15; // ft, ft, share: platforms this close are one floor; a scrap of a floor this near a far bigger one joins it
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

// from each stair's head to the floor it reaches, in the drawing's ft: { id, from, to, u, v, z }
export function guidesOf(rooms, floors) {
  return rooms.filter(r => r.ramp).flatMap(r => {
    const [u0, v0, u1, v1] = runOf(r), { axis, z0, z1 } = r.ramp, head = headOf(r), far = z1 > z0; // z0 at the run's low end, z1 at its high end
    const from = tierOf(floors, footOf(r)).id, to = tierOf(floors, head).id; if (from === to) return [];
    const [u, v] = turnedOut(r, axis === 'u' ? (far ? u1 : u0) : (u0 + u1) / 2, axis === 'v' ? (far ? v1 : v0) : (v0 + v1) / 2);
    return [{ id: r.id, from, to, u, v, z: head }];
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

const ACROSS = 30, REACH = 230; // what a leader pays for each cell it runs on over the station; how far a name may stand from its place: past that it is left off
const OVER = 0.5; // a bubble may lie over a track that only runs off the sheet, never over the station: what each covered cell costs
const cross = (a, b, c, d) => { const s = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0; };
export const crossings = lines => lines.flatMap((a, i) => lines.slice(i + 1).filter(b => cross(...a, ...b)).map(b => [a, b]));

// room on the sheet for each thing: `busy` is what is drawn (cols × rows cells: 0 paper, 1 track, 2 the station itself). An item
// { id, w, h, r?, at? } takes a box w × h, or a circle of radius r with a caption w × h under it; its leader runs to `at`, or to
// the best of several. What is `first`, then the biggest, go first, each to the nearest clear paper from which its leader crosses no other. → { id: { x, y, line } }, or null for no room
export function place(items, busy, { fixed = [], keep = 10 } = {}) {
  const { cell, w: W, h: H, edge } = SHEET, cols = W / cell, rows = H / cell, any = new Float64Array((cols + 1) * (rows + 1)), hard = any.slice(), put = {}, boxes = [...fixed], lines = [];
  for (const [sum, least] of [[any, 1], [hard, 2]]) for (let y = 0; y < rows; y++) for (let x = 0, s = 0; x < cols; x++) { s += +(busy[y * cols + x] >= least); sum[(y + 1) * (cols + 1) + x + 1] = sum[y * (cols + 1) + x + 1] + s; }
  const drawn = ([a, b, c, d], sum = any) => { const f = v => Math.floor(v / cell), g = v => Math.ceil(v / cell), q = (x, y) => sum[Math.min(rows, Math.max(0, y)) * (cols + 1) + Math.min(cols, Math.max(0, x))]; return q(g(c), g(d)) - q(f(a), g(d)) - q(g(c), f(b)) + q(f(a), f(b)); };
  const round = (x, y, r, sum) => { let n = 0; for (let k = -5; k <= 5; k++) { const t = r * k / 5.5, half = Math.sqrt(r * r - t * t); n += drawn([x - half, y + t - r / 11, x + half, y + t + r / 11], sum); } return n; };
  const shape = (i, x, y) => (i.r ? [x - Math.max(i.r, i.w / 2), y - i.r, x + Math.max(i.r, i.w / 2), y + i.r + i.h] : [x - i.w / 2, y - i.h / 2, x + i.w / 2, y + i.h / 2]);
  const hits = (a, b) => a[0] < b[2] + keep && b[0] < a[2] + keep && a[1] < b[3] + keep && b[1] < a[3] + keep;
  const through = (p, q, b) => { const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 6); for (let k = 0; k <= n; k++) { const x = p[0] + (q[0] - p[0]) * k / n, y = p[1] + (q[1] - p[1]) * k / n; if (x > b[0] - 4 && x < b[2] + 4 && y > b[1] - 4 && y < b[3] + 4) return true; } return false; };
  const over = (p, q) => { let n = 0; const l = Math.hypot(q[0] - p[0], q[1] - p[1]); for (let k = 0; k < l; k += cell) { const x = Math.floor((p[0] + (q[0] - p[0]) * k / l) / cell), y = Math.floor((p[1] + (q[1] - p[1]) * k / l) / cell); n += busy[y * cols + x] || 0; } return n; };
  // a bubble then takes up what clear room is left round it, to `most`
  const grow = done => { for (let more = true; more;) { more = false; for (const { i, box } of done) {
    const q = put[i.id], r = q.r + 3, b = shape({ ...i, r }, q.x, q.y), near = [q.x + (q.line[1][0] - q.x) * r / Math.hypot(q.line[1][0] - q.x, q.line[1][1] - q.y), q.y + (q.line[1][1] - q.y) * r / Math.hypot(q.line[1][0] - q.x, q.line[1][1] - q.y)];
    if (r > i.most || b[0] < edge || b[1] < edge || b[2] > W - edge || b[3] > H - edge || boxes.some(o => o !== box && hits(b, o)) || round(q.x, q.y, r + 8, hard) + drawn([q.x - i.w / 2, q.y + r, q.x + i.w / 2, b[3]]) || lines.some(l => l !== q.line && through(...l, b)) || Math.hypot(q.line[1][0] - q.x, q.line[1][1] - q.y) < r + 14) continue;
    q.r = r; q.line[0] = near; box.splice(0, 4, ...b); more = true;
  } } }, done = []; let grown = false;
  for (const i of [...items].sort((a, b) => !!b.first - !!a.first || (a.turn ?? 0) - (b.turn ?? 0) || (b.r || 0) - (a.r || 0) || b.w * b.h - a.w * a.h)) {
    if (!i.r && !i.first && !grown) { grow(done); grown = true; }
    let best = null;
    for (let y = edge; y < H - edge; y += 10) for (let x = edge; x < W - edge; x += 10) {
      const b = shape(i, x, y); if (b[0] < edge || b[1] < edge || b[2] > W - edge || b[3] > H - edge || boxes.some(o => hits(b, o))) continue;
      let clear = null;
      for (const at of i.at ? (Array.isArray(i.at[0]) ? i.at : [i.at]) : [null]) {
        const far = at ? Math.hypot(at[0] - x, at[1] - y) : b[0] + H - b[3]; if ((best && far >= best.cost) || (at && !i.r && far > REACH)) continue; // a thing tied to nothing, the title, goes low and left
        clear ??= !(i.r ? round(x, y, i.r + 8, hard) + drawn([x - i.w / 2, y + i.r, x + i.w / 2, b[3]]) : drawn(b)) && !lines.some(l => through(...l, b)); if (!clear) break;
        const near = at && (i.r ? [x + (at[0] - x) * i.r / far, y + (at[1] - y) * i.r / far] : [Math.min(b[2], Math.max(b[0], at[0])), Math.min(b[3], Math.max(b[1], at[1]))]), line = at && [near, at];
        if (line && (lines.some(l => cross(...l, ...line)) || boxes.some(o => through(near, at, o)) || (i.r && at[1] > y + i.r && through(near, at, [x - i.w / 2, y + i.r + 4, x + i.w / 2, b[3]])))) continue;
        const cost = far + (line ? 8 * over(...line) + ACROSS * Math.max(0, over(...line) - 16) : 0) + (i.r ? OVER * round(x, y, i.r, any) : 0); if (!best || cost < best.cost) best = { cost, x, y, b, line };
      }
    }
    put[i.id] = best && { x: best.x, y: best.y, line: best.line, cost: best.cost, r: i.r }; if (best) { boxes.push(best.b); if (i.r && i.most) done.push({ i, box: best.b }); if (best.line) lines.push(best.line); }
  }
  return put;
}

// who is in the halls: one person to `per` sq ft, thickest by the stairs and gates, where people really are. Drawn for
// scale and life, not counted. `inside(room, u, v)`: may someone stand there. → [{ room, u, v, z }]
export function crowdOf(rooms, inside, { per = 240, most = 420, near = 45, apart = 3.2 } = {}) {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, ramps = rooms.filter(r => r.ramp), out = [];
  for (const r of rooms) {
    if (r.ramp || r.kind === 'street' || r.kind === 'platform' || r.mate) continue;
    const [a, b, c, d] = r.rect, gates = (r.fare || []).map(f => (f.line ? [(f.line[0] + f.line[2]) / 2, (f.line[1] + f.line[3]) / 2] : f.axis === 'u' ? [f.from, f.at] : [f.at, f.from]));
    const draws = [...gates, ...ramps.filter(q => Math.abs(q.ramp.z0 - r.z) < 1 || Math.abs(q.ramp.z1 - r.z) < 1).map(q => [(q.rect[0] + q.rect[2]) / 2, (q.rect[1] + q.rect[3]) / 2])];
    const own = [], n = area(r) / per, blocked = (u, v) => ramps.some(q => u > q.rect[0] - 2 && u < q.rect[2] + 2 && v > q.rect[1] - 2 && v < q.rect[3] + 2);
    for (let k = 0; k < n && own.length < most; k++) {
      const u = a + 3 + rnd() * (c - a - 6), v = b + 3 + rnd() * (d - b - 6), close = Math.min(1e3, ...draws.map(p => Math.hypot(p[0] - u, p[1] - v)));
      if (rnd() > 0.35 + Math.exp(-close / near) || blocked(u, v) || ![[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].every(([x, y]) => inside(r, u + x, v + y)) || own.some(p => Math.hypot(p.u - u, p.v - v) < apart)) continue;
      own.push({ room: r.id, u, v, z: r.z });
    }
    out.push(...own);
  }
  return out;
}
// the next stop down the line each way: `heading` a unit [x, y] on the map from `here`; of the stations sharing a route, the nearest that way
export function nextStop(stations, here, routes, heading) {
  return stations.filter(s => s.complex !== here.complex && s.routes.some(r => routes.includes(r))).map(s => ({ s, dx: s.x - here.x, dy: s.y - here.y })).map(q => ({ ...q, d: Math.hypot(q.dx, q.dy) }))
    .filter(q => (q.dx * heading[0] + q.dy * heading[1]) / q.d > 0.4).sort((a, b) => a.d - b.d)[0]?.s.name;
}

// the bubbles as big as they all have room for: each size is tried in several orders, since the first to choose may shut the
// others in, and big bubbles on short leaders win. Names go in what is left. → { put, k, shape }, or null
export function layOut(titles, bubbles, tags, busy, orders = 20) {
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, found = [];
  for (const [shape, t] of Object.entries(titles)) {
    let best = null, k = 1.2;
    for (; k > 0.7 || (!best && k > 0.5); k -= 0.08) for (let o = 0; o < orders; o++) {
      const own = bubbles.map(b => ({ ...b, r: b.r * k, most: b.r * 1.3, turn: o ? 1 + rnd() : 1 })), put = place([{ id: 'title', first: true, turn: 0, ...t }, ...own], busy); if (!put.title) break;
      if (!own.every(b => put[b.id])) continue;
      const cost = own.reduce((s, b) => s + put[b.id].cost, 0) - k * 2600 * own.length; if (!best || cost < best.cost) best = { cost, own, k, shape };
    }
    if (best) { const put = place([{ id: 'title', first: true, turn: 0, ...t }, ...best.own, ...tags.map(x => ({ ...x, turn: x.must ? 2 : 3 }))], busy); found.push({ put, k: best.k, shape, score: -best.cost / bubbles.length - tags.reduce((s, x) => s + (put[x.id] ? 0 : x.must ? 150 : 40), 0) }); }
  }
  return found.sort((a, b) => b.score - a.score)[0] || null;
}

// is a station worth a poster? It must come apart into three floors or more, have a stair to every platform, and have most
// of its halls and stairs placed from a real plan or map: a sheet this close shows a guess as if it were known. → what is missing
export function lacks(spec, floors) {
  const known = r => r.src?.class && r.src.class !== 'estimated', part = l => (l.length ? l.filter(known).length / l.length : 0), ramps = spec.rooms.filter(r => r.ramp), halls = spec.rooms.filter(r => !r.ramp && !['platform', 'street'].includes(r.kind));
  return [floors.filter(f => f.size).length < 3 && 'fewer than three floors', spec.rooms.some(r => r.kind === 'platform' && !ramps.some(q => Math.abs(q.ramp.z0 - r.z) < 4 || Math.abs(q.ramp.z1 - r.z) < 4)) && 'a platform with no stair', part(halls) < 0.5 && 'halls not placed from a plan', part(ramps) < 0.5 && 'stairs not placed from a plan'].filter(Boolean);
}
