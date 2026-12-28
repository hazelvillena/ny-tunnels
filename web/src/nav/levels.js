// The levels of a station, top to bottom: the street, each platform level, and the halls between. Rooms within a few
// feet of a platform level belong to it; what is left makes levels of its own. No three.js.
import { areaOf } from '../core/shape.js';
const TOL = 6, HALL = 900; // ft; sq ft: smaller leftover rooms are landings, not a level

export function levelsOf(spec, rooms) {
  const flat = rooms.filter(r => !r.ramp && r.kind !== 'street' && r.z !== undefined), out = [];
  const join = r => out.find(l => Math.abs(l.z - r.z) <= TOL);
  for (const r of flat.filter(r => r.kind === 'platform')) { const l = join(r); if (l) l.rooms.push(r); else out.push({ z: r.z, rooms: [r], platform: true }); }
  for (const r of flat.filter(r => r.kind !== 'platform' && areaOf(r) >= HALL).sort((a, b) => areaOf(b) - areaOf(a))) { const l = join(r); if (l) l.rooms.push(r); else if (Math.abs(r.z) > TOL) out.push({ z: r.z, rooms: [r], platform: false }); }
  for (const l of out) {
    l.lines = [...new Set(l.rooms.filter(r => r.kind === 'platform').map(r => r.line))].flatMap(k => { const L = spec.lines[k]; return L.routes.length ? L.routes.map(n => ({ n, color: L.color })) : [{ n: L.name, color: L.color, pill: true }]; });
    l.name = l.rooms.slice().sort((a, b) => (b.kind === 'platform') - (a.kind === 'platform') || areaOf(b) - areaOf(a))[0].name;
  }
  out.push({ z: 0, street: true, rooms: [], lines: [], name: 'Street' });
  return out.sort((a, b) => b.z - a.z);
}

// where the drawing is cut to look at a floor at `z`: over people's heads, and under any floor close over it (`over`: their
// undersides). seat: how far a cut keeps from one
export const openAt = (z, over, seat) => Math.min(z + 11, ...over.map(a => a - seat).filter(a => a > z + TOL));

// where each level's button sits along a ruler `size` px tall: at its true height, spread so none closer than `gap`
export function spread(ys, gap, size) {
  const y = ys.slice();
  for (let i = 1; i < y.length; i++) y[i] = Math.max(y[i], y[i - 1] + gap);
  const over = y.at(-1) - size;
  if (over > 0) { y[y.length - 1] = size; for (let i = y.length - 2; i >= 0; i--) y[i] = Math.min(y[i], y[i + 1] - gap); }
  return y;
}
