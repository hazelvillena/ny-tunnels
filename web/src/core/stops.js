// Where a zoom comes to rest. A wheel or a pinch goes anywhere, but the drawing never stays at a size that is neither the
// map nor a station; the buttons, the keys and a double tap go from one good framing to the next. No three.js.
export const MAP = [45000, 16000, 6500]; // ft of view height: a borough, a neighbourhood, a few stations
export const INSIDE = [380, 130, 60];    // a platform, the people on it, one of them

// the next framing in (dir 1) or out (-1) from `sp`; null past the last
export function nextStop(stops, sp, dir) {
  const near = 1.25, all = [...stops].sort((a, b) => b - a);
  return (dir > 0 ? all.find(s => s < sp / near) : all.reverse().find(s => s > sp * near)) ?? null;
}
// a zoom let go at `sp` over a station framed whole at `whole`, last going in (1) or out (-1): where it finishes
export function rest(sp, whole, dir) {
  if (dir < 0 && sp > whole * 1.8) return 'map';
  return sp > whole * 1.25 ? 'whole' : null;
}
