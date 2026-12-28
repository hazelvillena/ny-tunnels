// The levels of a station, top to bottom: the street, each platform level, and the halls between. Rooms within a few
// feet of a platform level belong to it; what is left makes levels of its own. No three.js.
const TOL = 6, HALL = 900; // ft; sq ft: smaller leftover rooms are landings, not a level

export function levelsOf(spec, rooms) {
  const area = r => (r.rect[2] - r.rect[0]) * (r.rect[3] - r.rect[1]);
  const flat = rooms.filter(r => !r.ramp && r.kind !== 'street' && r.z !== undefined), out = [];
  const join = r => out.find(l => Math.abs(l.z - r.z) <= TOL);
  for (const r of flat.filter(r => r.kind === 'platform')) { const l = join(r); if (l) l.rooms.push(r); else out.push({ z: r.z, rooms: [r], platform: true }); }
  for (const r of flat.filter(r => r.kind !== 'platform' && area(r) >= HALL).sort((a, b) => area(b) - area(a))) { const l = join(r); if (l) l.rooms.push(r); else if (Math.abs(r.z) > TOL) out.push({ z: r.z, rooms: [r], platform: false }); }
  for (const l of out) {
    l.lines = [...new Set(l.rooms.filter(r => r.kind === 'platform').map(r => r.line))].flatMap(k => { const L = spec.lines[k]; return L.routes.length ? L.routes.map(n => ({ n, color: L.color })) : [{ n: L.name, color: L.color, pill: true }]; });
    l.name = l.rooms.slice().sort((a, b) => (b.kind === 'platform') - (a.kind === 'platform') || area(b) - area(a))[0].name;
  }
  out.push({ z: 0, street: true, rooms: [], lines: [], name: 'Street' });
  return out.sort((a, b) => b.z - a.z);
}

// where each level's button sits along a ruler `size` px tall: at its true height, spread so none closer than `gap`
export function spread(ys, gap, size) {
  const y = ys.slice();
  for (let i = 1; i < y.length; i++) y[i] = Math.max(y[i], y[i - 1] + gap);
  const over = y.at(-1) - size;
  if (over > 0) { y[y.length - 1] = size; for (let i = y.length - 2; i >= 0; i--) y[i] = Math.min(y[i], y[i + 1] - gap); }
  return y;
}
