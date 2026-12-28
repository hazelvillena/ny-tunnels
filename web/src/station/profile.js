// What a vertical cut slices, as flat geometry in the plane of the cut (x along it, z up): a grid of every edge, each
// cell one thing, so nothing is filled twice and a line falls only where one thing meets another. Roofs are drawn as
// they were built (library/tunnel.json `roof.*`): jack arches between steel beams, one vault, or a flat slab.
import { ringOf, laid, slice } from '../core/shape.js';
import { tunnelOf } from './tunnels.js';

export const AIR = 0, EARTH = 1, SOLID = 2, OPEN = 3, HOLLOW = 4;
const WALL = 1.2, COVER = 0.4, ROOF = 1, SLAB = 0.5, PIER = 0.7, FLANGE = 0.3, STEPS = 12;
const over = (a, b) => a[0] < b[2] - 0.01 && a[2] > b[0] + 0.01;

export function profile(spec, nav, axis, at, [a0, a1], bottom) {
  const sp = spec.frame?.bend || null, through = r => slice(laid(ringOf(r), sp), axis, at);
  const open = [], solid = [[a0, -2, a1, 0]], slabs = [], hollow = [], boxes = [];
  const rooms = nav.rooms.filter(r => !r.mate && r.kind !== 'street');
  for (const r of rooms) for (const [x0, x1] of through(r)) {
    if (r.shell) { const top = r.z + (r.ceil || 10); open.push([x0, r.z, x1, top]); solid.push([x0 - WALL, r.z - 1.5, x1 + WALL, r.z]); boxes.push({ r: [x0, r.z, x1, top], roof: null, room: r }); }
    if (r.ramp && !r.turn && r.ramp.axis !== axis) open.push([x0, Math.min(r.ramp.z0, r.ramp.z1), x1, Math.max(r.ramp.z0, r.ramp.z1) + 8]);
  }
  for (const s of spec.shells) if (s.roof || spec.lines[s.line].structure === 'subway' || !spec.lines[s.line].structure) for (const [x0, x1] of through(s)) {
    open.push([x0, s.floor - 1.5, x1, s.ceil]); solid.push([x0 - WALL, s.floor - 3, x1 + WALL, s.floor]); boxes.push({ r: [x0, s.floor - 1.5, x1, s.ceil], roof: s.roof, shell: s });
  }
  // running tunnels: one box per line and end, around all its tracks (a curved track leaves the cut)
  const tun = new Map();
  if (!sp) for (const t of spec.tracks) if (t.axis !== axis) {
    const [lo, hi] = tunnelOf(spec, t);
    for (const [k, x0, x1] of [['lo', t.range[0] - lo, t.range[0]], ['hi', t.range[1], t.range[1] + hi]]) {
      if (x1 - x0 < 1) continue;
      const key = t.line + k, b = tun.get(key) || { x0, x1, c0: Infinity, c1: -Infinity, z0: t.rail - 1.5, z1: t.rail + 15 };
      b.c0 = Math.min(b.c0, t.at - 7.8); b.c1 = Math.max(b.c1, t.at + 7.8); tun.set(key, b);
    }
  }
  for (const b of tun.values()) if (at > b.c0 && at < b.c1 && b.z0 < 0) { open.push([b.x0, b.z0, b.x1, b.z1]); solid.push([b.x0, b.z0 - 1.5, b.x1, b.z1 + WALL]); }
  // a platform is a slab on piers over a hollow, not a block
  for (const r of rooms) if (r.kind === 'platform') for (const [x0, x1] of through(r)) {
    const sh = spec.shells.find(s => through(s).length && r.z > s.floor && r.z < s.ceil), z0 = sh ? sh.floor : r.z - 4.5;
    slabs.push([x0, z0 - 1.5, x1, r.z]);
    const n = Math.max(1, Math.round((x1 - x0) / 15)), w = (x1 - x0 - PIER) / n;
    if (r.z - z0 > 2) for (let i = 0; i < n; i++) hollow.push([x0 + PIER + i * w, z0, x0 + (i + 1) * w, r.z - SLAB]);
  }
  // roofs: the arch springs where the box ends, or lower where a floor lies close over it
  const main = spec.shells.find(s => s.roof?.kind === 'jack' && through(s).length) || spec.shells.find(s => s.roof?.kind === 'jack'), roofs = [];
  for (const b of boxes) {
    const roof = b.shell ? b.roof || { kind: 'flat' } : main && b.r[3] < -1 ? main.roof : { kind: 'flat' }, ceil = b.r[3], line = (b.shell || main)?.line, tr = spec.tracks.find(t => t.line === line);
    const lid = Math.min(ceil < -2 ? -2 : Infinity, ...open.filter(o => o !== b.r && over(o, b.r) && o[1] > ceil - 0.6 && o[1] >= b.r[1] + 6).map(o => o[1])), rise = roof.rise || 0;
    const crown = Math.min(ceil + rise, lid - COVER), top = crown + ROOF;
    // where the roof is open: a stair up through it
    let runs = [[b.r[0], b.r[2]]];
    for (const o of open) if (o[1] < crown - 0.5 && o[3] > top && over(o, b.r)) runs = runs.flatMap(([x0, x1]) => [[x0, Math.min(x1, o[0])], [Math.max(x0, o[2]), x1]].filter(([p, q]) => q - p > 0.1));
    solid.push([b.r[0] - WALL, b.r[1], b.r[2] + WALL, top]);
    roofs.push({ kind: roof.kind, rise, bay: roof.bay, spring: crown - rise, crown, ceil, top, steel: Math.min(top - 0.15, lid - 0.1), runs, box: b.r, along: !tr || tr.axis !== axis, phase: tr ? tr.range[0] + (roof.bay || 0) / 2 : 0, src: roof });
  }
  // the grid
  const all = [...open, ...solid, ...slabs, ...hollow], uniq = a => [...new Set(a.map(x => Math.round(x * 1000) / 1000))].sort((p, q) => p - q);
  const xs = uniq([a0, a1, ...all.flatMap(v => [v[0], v[2]]).filter(x => x > a0 && x < a1)]), zs = uniq([0, bottom, ...all.flatMap(v => [v[1], v[3]]).filter(z => z > bottom)]);
  const has = (list, x, z) => list.some(v => x > v[0] && x < v[2] && z > v[1] && z < v[3]);
  const kind = (x, z) => has(hollow, x, z) ? HOLLOW : has(slabs, x, z) ? SOLID : has(open, x, z) ? OPEN : has(solid, x, z) ? SOLID : z < 0 ? EARTH : AIR;
  const cells = xs.slice(1).map((x1, i) => zs.slice(1).map((z1, j) => ({ x0: xs[i], z0: zs[j], x1, z1, kind: kind((xs[i] + x1) / 2, (zs[j] + z1) / 2) })));
  // roofs in the plane: the solid over each arch, the soffit seen above the box, the steel, and the line of the cut
  const vaults = roofs.map(R => arches(R));
  // the lines: `cut` where structure meets open space, `edge` where it meets the ground. An arch draws its own
  const cut = [], edge = [], isRoof = (x, z) => roofs.some(R => Math.abs(z - R.ceil) < 0.02 && R.kind !== 'flat' && R.runs.some(([p, q]) => x > p && x < q));
  const mark = (p, q, seg, x, z) => {
    if (p === q || p === AIR && q === OPEN || p === OPEN && q === AIR) return;
    const o = [p, q], inside = o.includes(OPEN) || o.includes(HOLLOW);
    if (inside && !(o.includes(OPEN) && o.includes(HOLLOW)) && !isRoof(x, z)) cut.push(seg); else if (!inside) edge.push(seg);
  };
  cells.forEach((col, i) => col.forEach((c, j) => {
    const r = cells[i + 1]?.[j], u = col[j + 1];
    if (r) mark(c.kind, r.kind, [c.x1, c.z0, c.x1, c.z1], c.x1, NaN);
    if (u) mark(c.kind, u.kind, [c.x0, c.z1, c.x1, c.z1], (c.x0 + c.x1) / 2, c.z1);
    else if (c.kind === SOLID) edge.push([c.x0, c.z1, c.x1, c.z1]);
  }));
  return { cells: cells.flat(), cut, edge, vaults, roofs, open, solid };
}

// one roof: `fill` the structure over the opening (quads [x0,z0a,z0b,x1,z1] with a sloping underside), `soffit` the
// underside beyond the cut, `steel` the beams, `line` the arch itself, `beyond` the next beam seen past the crown
function arches({ kind, rise, bay, spring, crown, ceil, steel, runs, box, along, phase }) {
  const out = { ceil, fill: [], soffit: [], steel: [], line: [], beyond: [] };
  if (kind === 'flat' || rise <= 0) return out;
  const w = kind === 'vault' ? box[2] - box[0] : bay, x00 = kind === 'vault' ? box[0] : phase;
  const steps = kind === 'vault' ? 6 * STEPS : STEPS, curved = kind === 'vault' ? !along : along;
  const z = x => { if (!curved) return crown; const f = 2 * ((((x - x00) / w) % 1 + 1) % 1) - 1; return spring + rise * (kind === 'vault' ? Math.sqrt(Math.max(0, 1 - f * f)) : 1 - f * f); };
  for (const [a, b] of runs) {
    const xs = [a, b]; if (curved) for (let k = Math.ceil((a - x00) / w * steps); x00 + k * w / steps < b; k++) { const x = x00 + k * w / steps; if (x > a + 0.01) xs.push(x); }
    xs.sort((p, q) => p - q);
    for (let i = 1; i < xs.length; i++) {
      const [p, q] = [xs[i - 1], xs[i]], e = 1e-6, zp = z(p + e), zq = z(q - e);
      out.line.push([p, zp, q, zq]);
      if (curved) out.soffit.push([p, ceil, q, Math.max(ceil, zp), Math.max(ceil, zq)]);
      if (Math.min(zp, zq) < ceil) out.fill.push([p, q, Math.min(zp, ceil), Math.min(zq, ceil), ceil]);
    }
    if (kind === 'jack' && curved) for (let k = Math.ceil((a - x00) / w); x00 + k * w <= b; k++) out.steel.push([x00 + k * w, spring, steel]);
    if (kind === 'jack' && !curved) out.beyond.push(...[[spring, spring + FLANGE], [spring + FLANGE, crown]].flatMap(([p, q]) => [[a, p, b, Math.min(q, ceil)], [a, Math.max(p, ceil), b, q]]).filter(s => s[3] > s[1]));
  }
  return out;
}
