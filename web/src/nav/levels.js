// The levels of a station, top to bottom: the street, each platform level, and the halls between. Rooms within a few
// feet of a platform level belong to it; what is left makes levels of its own. No three.js.
import { areaOf, piecesOf } from '../core/shape.js';
const TOL = 6, HALL = 900; // ft; sq ft: smaller leftover rooms are landings, not a level

export function levelsOf(spec, rooms) {
  const flat = rooms.filter(r => !r.ramp && r.kind !== 'street' && r.z !== undefined), out = [];
  const join = r => out.find(l => Math.abs(l.z - r.z) <= TOL);
  for (const r of flat.filter(r => r.kind === 'platform')) { const l = join(r); if (l) l.rooms.push(r); else out.push({ z: r.z, rooms: [r], platform: true }); }
  for (const r of flat.filter(r => r.kind !== 'platform' && areaOf(r) >= HALL).sort((a, b) => areaOf(b) - areaOf(a))) { const l = join(r); if (l) l.rooms.push(r); else if (Math.abs(r.z) > TOL) out.push({ z: r.z, rooms: [r], platform: false }); }
  for (const l of out) {
    l.lines = [...new Set(l.rooms.filter(r => r.kind === 'platform').map(r => r.line))].flatMap(k => { const L = spec.lines[k]; return L.routes.length ? L.routes.map(n => ({ n, color: L.color })) : [{ n: L.name, color: L.color, pill: true }]; });
    const own = l.rooms.filter(r => r.kind === 'platform').length;
    l.name = own > 1 ? `${l.lines.map(x => x.n).join(' ')} platforms` : l.rooms.slice().sort((a, b) => (b.kind === 'platform') - (a.kind === 'platform') || areaOf(b) - areaOf(a))[0].name;
  }
  out.push({ z: 0, street: true, rooms: [], lines: [], name: 'Street' });
  return out.sort((a, b) => b.z - a.z);
}

// where the drawing is cut to look at a floor at `z`: over people's heads, and under any floor close over it (`over`: their
// undersides). seat: how far a cut keeps from one
export const openAt = (z, over, seat) => Math.min(z + 11, ...over.map(a => a - seat).filter(a => a > z + TOL));

// a cut never slices a slab in plan: inside one (or several, stacked) it moves down to the next clear height, or what
// you asked to lift off would stay drawn. Up only where less than `HEAD` ft would stay open over the floor below
const HEAD = 2;
export function clearOf(z, slabs, floors, seat) {
  const slide = up => { let y = z; for (let moved = true; moved;) { moved = false; for (const [a, b] of slabs) if (y > a - seat && y < b + seat) { y = up ? b + seat : a - seat; moved = true; } } return y; };
  const down = slide(false);
  return down >= Math.max(-Infinity, ...floors.filter(f => f < z)) + HEAD ? down : slide(true);
}

// where each level's button sits along a ruler `size` px tall: at its true height, spread so none closer than `gap`
export function spread(ys, gap, size) {
  const y = ys.slice();
  for (let i = 1; i < y.length; i++) y[i] = Math.max(y[i], y[i - 1] + gap);
  const over = y.at(-1) - size;
  if (over > 0) { y[y.length - 1] = size; for (let i = y.length - 2; i >= 0; i--) y[i] = Math.min(y[i], y[i + 1] - gap); }
  return y;
}

// The levels as an even column, `gap` px each, and the cut through it: a cut lies on the top edge of the level it opens,
// `OVER` ft above its floor (complex.js setLevel), and between two edges it moves evenly from one to the next.
const OVER = 6;
// the lowest level the knife opens. Under a viaduct there is only the street, and a cut there would leave nothing standing
export const lowest = levels => levels.findLastIndex(l => !l.street);
const PIECE = 40; // ft
// the spot on a level's floors nearest to [u, v], a little in from the edge
export function spotOn(rooms, u, v, edge = 15) {
  const near = (x, a, b) => (b - a < 2 * edge ? (a + b) / 2 : Math.min(b - edge, Math.max(a + edge, x)));
  const floors = r => { const [a, b, c, d] = r.rect, some = r.poly && Math.max(c - a, d - b) > 2 * edge ? piecesOf(r, PIECE) : []; return some.length ? some : [r.rect]; }; // the box round a long bent hall is mostly paper
  return rooms.flatMap(floors).map(q => [near(u, q[0], q[2]), near(v, q[1], q[3])]).sort((p, q) => Math.hypot(p[0] - u, p[1] - v) - Math.hypot(q[0] - u, q[1] - v))[0];
}
export function column(levels, top, gap) {
  const cuts = levels.map((l, i) => (i ? l.z + OVER : Math.max(top, l.z + OVER))), n = levels.length, last = Math.max(0, lowest(levels));
  const between = (xs, x) => { let i = xs.findIndex(v => v <= x); if (i === 0) return 0; if (i < 0) return n - 1; return i - (x - xs[i]) / (xs[i - 1] - xs[i] || 1); };
  return {
    edge: cut => (cut === null ? 0 : between(cuts, cut) * gap), // px from the top the knife lies at; null: nothing is cut
    cut(y) { const k = Math.min(last, Math.max(0, y / gap)), i = Math.floor(k); return k === 0 ? null : i >= n - 1 ? cuts[n - 1] : cuts[i] + (cuts[i + 1] - cuts[i]) * (k - i); },
    at: z => (between(levels.map(l => l.z), z) + 0.5) * gap, // the middle of the level at z, or the way between two
  };
}

// the height Plan opens at: just over its main hall where several are drawn, else over the floor from which most of the
// station shows, the highest of them where two show nearly as much. PLAN_DEEP: ft under the cut that Plan still draws solid
export const PLAN_DEEP = 20;
export const planShows = (floors, cut) => floors.filter(r => r.z < cut && r.z > cut - PLAN_DEEP).reduce((n, r) => n + areaOf(r), 0);
export function planCutOf(rooms) {
  const floors = rooms.filter(r => !r.ramp && !r.mate && r.kind !== 'street' && r.z !== undefined), main = floors.filter(r => r.shared && r.shell).sort((a, b) => areaOf(b) - areaOf(a))[0];
  const cuts = [...new Set(floors.map(r => r.z))].sort((a, b) => b - a).map(z => z + OVER), most = Math.max(...cuts.map(c => planShows(floors, c)));
  return main ? main.z + OVER : cuts.find(c => planShows(floors, c) >= 0.9 * most) ?? 0;
}
