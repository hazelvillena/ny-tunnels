// Where Section cuts and what it looks at: one rule for every station. The plane is flat and runs along the platforms, and
// the camera looks square at it (core/camera.js `square`). It goes through the main room of the level you are on, at its
// middle, and never depends on where you were looking from. No three.js.
import { areaOf, boundsOf, laid, ringOf, slice } from '../core/shape.js';

// `base`: the station's own cut, along its longest platform (data/spec.js); `turned`: you turned the cut, and it stays so
export function cutFor(level, base, bend = null, turned = false) {
  if (!level?.rooms.length) return { axis: base.axis, at: base.at };
  const through = (r, { axis, at }) => slice(laid(ringOf(r), bend), axis, at), own = level.rooms.filter(r => r.kind === 'platform');
  const room = own.find(r => through(r, base).length) || (own.length ? own : level.rooms).reduce((a, b) => (areaOf(b) > areaOf(a) ? b : a));
  const [a, b, c, d] = boundsOf(laid(ringOf(room), bend)), mid = [(a + c) / 2, (b + d) / 2];
  const axis = turned || room.kind !== 'platform' ? base.axis : c - a > d - b ? 'v' : 'u', k = axis === 'v' ? 1 : 0;
  const at = axis === base.axis && through(room, base).length ? base.at : mid[k], look = mid[1 - k];
  const [p, q] = through(room, { axis, at }).sort((x, y) => Math.max(x[0] - look, look - x[1]) - Math.max(y[0] - look, look - y[1]))[0] || [look, look];
  return { axis, at, focus: p <= look && look <= q ? look : (p + q) / 2, room: room.id };
}
