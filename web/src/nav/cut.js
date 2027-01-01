// Where Section cuts and what it looks at: one rule for every station. The plane is flat and runs along the platforms, and
// the camera looks square at it (core/camera.js `square`). It goes through the main room of the level you are on, at its
// middle, and never depends on where you were looking from. No three.js.
import { areaOf, boundsOf, laid, ringOf, slice } from '../core/shape.js';

const through = (r, { axis, at }, bend) => slice(laid(ringOf(r), bend), axis, at);
// the level Section starts on when none is chosen: the platforms the station's own cut runs along (it may cross others)
export function mainLevel(levels, base, bend = null) {
  const on = levels.filter(l => !l.street && l.rooms.length), plat = r => r.kind === 'platform';
  const run = l => Math.max(0, ...l.rooms.filter(plat).flatMap(r => through(r, base, bend)).map(([p, q]) => q - p));
  const best = on.length ? on.reduce((a, b) => (run(b) > run(a) ? b : a)) : null;
  return best && run(best) ? best : on.find(l => l.rooms.some(plat)) || best;
}

// `base`: the station's own cut, along its longest platform (data/spec.js); `turned`: you turned the cut, and it stays so
export function cutFor(level, base, bend = null, turned = false) {
  if (!level?.rooms.length) return { axis: base.axis, at: base.at };
  const own = level.rooms.filter(r => r.kind === 'platform');
  const room = own.find(r => through(r, base, bend).length) || (own.length ? own : level.rooms).reduce((a, b) => (areaOf(b) > areaOf(a) ? b : a));
  const [a, b, c, d] = boundsOf(laid(ringOf(room), bend)), mid = [(a + c) / 2, (b + d) / 2];
  const axis = turned || room.kind !== 'platform' ? base.axis : c - a > d - b ? 'v' : 'u', k = axis === 'v' ? 1 : 0;
  const at = axis === base.axis && through(room, base, bend).length ? base.at : mid[k], look = mid[1 - k];
  const [p, q] = through(room, { axis, at }, bend).sort((x, y) => Math.max(x[0] - look, look - x[1]) - Math.max(y[0] - look, look - y[1]))[0] || [look, look];
  return { axis, at, focus: p <= look && look <= q ? look : (p + q) / 2, room: room.id };
}
