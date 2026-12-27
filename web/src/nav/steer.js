// Zooming in never ends on blank paper. If the next step would leave nothing drawn on screen, the zoom leans towards the
// nearest drawn thing instead of the pointer. No three.js.
const KEEP = 0.5, PULL = 1; // how far from the middle counts as on screen; the most one step may slide the drawing

// boxes: [x0, y0, x1, y1] of what is drawn, on a screen that runs -1..1. Zooming by f about (x, y), the point to zoom about
export function steer(boxes, f, x, y) {
  const after = (p, c) => (p - c) * f + c, near = (a, b, c) => Math.min(b, Math.max(a, c));
  if (!boxes.length || f <= 1) return [x, y];
  if (boxes.some(b => after(b[2], x) > -KEEP && after(b[0], x) < KEEP && after(b[3], y) > -KEEP && after(b[1], y) < KEEP)) return [x, y];
  let best = null;
  for (const b of boxes) { const px = near(b[0], b[2], x), py = near(b[1], b[3], y), d = Math.hypot(px - x, py - y); if (!best || d < best.d) best = { d, px, py }; }
  // the fixed point c that lands p at q: q = (p - c) f + c
  const about = p => { const want = near(-KEEP, KEEP, p), q = p + near(-PULL, PULL, want - p); return (p * f - q) / (f - 1); };
  return [about(best.px), about(best.py)];
}

// Fingers go where they like; if they leave blank paper behind, how far the drawing slides back, in the same units: until
// the nearest thing drawn is well on screen. null: something is.
export function homeward(boxes) {
  if (!boxes.length || boxes.some(b => b[2] > -0.9 && b[0] < 0.9 && b[3] > -0.9 && b[1] < 0.9)) return null;
  const gap = (lo, hi) => (lo > KEEP ? KEEP - lo : hi < -KEEP ? -KEEP - hi : 0);
  return boxes.map(b => [gap(b[0], b[2]), gap(b[1], b[3])]).reduce((a, c) => (Math.hypot(...c) < Math.hypot(...a) ? c : a));
}
