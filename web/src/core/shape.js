// Plan outlines (u, v feet). A room is a box square to the track (`rect`), a hall of any outline (`poly`, a ring of
// corners), or a stair turned `turn` degrees about the middle of its `run`; `rect` is then the box round it. No three.js.
import { bent } from './bend.js';
const mid = ([a, b, c, d]) => [(a + c) / 2, (b + d) / 2];
const spin = ([u, v], [cu, cv], deg) => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), du = u - cu, dv = v - cv; return [cu + du * c - dv * s, cv + du * s + dv * c]; };
export const cornersOf = ([a, b, c, d]) => [[a, b], [c, b], [c, d], [a, d]];
export const runOf = r => r.run || r.rect;
export const plain = r => !r.poly && !r.turn;
// a point in a room's own run, where its stair is square; and back
export const own = (r, u, v) => (r.turn ? spin([u, v], mid(r.run), -r.turn) : [u, v]);
export const turnedOut = (r, u, v) => (r.turn ? spin([u, v], mid(r.run), r.turn) : [u, v]);
export const ringOf = r => r.poly || (r.turn ? cornersOf(r.run).map(p => turnedOut(r, ...p)) : cornersOf(r.rect));
// a rect's outline as it lies on a curve, and any ring cut fine enough to follow one
export const laid = (ring, sp, step = 25) => (sp ? ring.flatMap((a, i) => { const b = ring[(i + 1) % ring.length], n = Math.max(1, Math.ceil(Math.abs(b[1] - a[1]) / step)); return Array.from({ length: n }, (_, k) => bent(sp, a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n).slice(0, 2)); }) : ring);
export const boundsOf = ring => [Math.min(...ring.map(p => p[0])), Math.min(...ring.map(p => p[1])), Math.max(...ring.map(p => p[0])), Math.max(...ring.map(p => p[1]))];
export const inRect = (r, u, v) => u >= r[0] && u <= r[2] && v >= r[1] && v <= r[3];
export function inRing(ring, u, v) {
  let on = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = ring[i], [c, d] = ring[j]; if ((b > v) !== (d > v) && u < (c - a) * (v - b) / (d - b) + a) on = !on; }
  return on;
}
export const inside = (r, u, v) => inRect(r.rect, u, v) && (plain(r) || inRing(ringOf(r), u, v));
export const area = ring => ring.reduce((s, [a, b], i) => { const [c, d] = ring[(i + 1) % ring.length]; return s + (a * d - c * b) / 2; }, 0);
export const areaOf = r => Math.abs(area(ringOf(r)));
// each side of a ring: ends, length, and the way out of it
export function sidesOf(ring) {
  const w = Math.sign(area(ring)) || 1;
  return ring.map((a, i) => { const b = ring[(i + 1) % ring.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9, d = [(b[0] - a[0]) / len, (b[1] - a[1]) / len]; return { a, b, len, d, n: [d[1] * w, -d[0] * w] }; });
}
// do two segments cross?
export function crossed(p, q, a, b) {
  const side = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return side(p, q, a) * side(p, q, b) < 0 && side(a, b, p) * side(a, b, q) <= 0;
}
// does a segment pass through a ring's inside, or (for a segment that starts inside) leave it?
export function meets(ring, a, b) {
  const side = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return ring.some((p, i) => { const q = ring[(i + 1) % ring.length]; return side(p, q, a) * side(p, q, b) < -1e-9 && side(a, b, p) * side(a, b, q) < 1e-9; });
}
// where a line u = at or v = at crosses a ring: [[from, to]...] along the other axis
export function slice(ring, axis, at) {
  const [i, j] = axis === 'v' ? [1, 0] : [0, 1], hits = [];
  ring.forEach((p, k) => { const q = ring[(k + 1) % ring.length]; if ((p[i] > at) !== (q[i] > at)) hits.push(p[j] + (q[j] - p[j]) * (at - p[i]) / (q[i] - p[i])); });
  hits.sort((a, b) => a - b);
  return Array.from({ length: hits.length >> 1 }, (_, k) => [hits[2 * k], hits[2 * k + 1]]);
}
// a point on a room's floor near its middle: where its name goes
export function middleOf(r) {
  const [u, v] = mid(r.rect); if (!r.poly || inRing(r.poly, u, v)) return [u, v];
  let best = [u, v], d = Infinity; const [a, b, c, e] = r.rect;
  for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) { const p = [a + (c - a) * i / 12, b + (e - b) * j / 12], k = Math.hypot(p[0] - u, p[1] - v); if (k < d && inRing(r.poly, ...p)) { d = k; best = p; } }
  return best;
}
// a room in pieces about `size` ft across, each [u0, v0, u1, v1] wholly on its floor: a hall's box is mostly the paper beside it
export function piecesOf(r, size) {
  const [a, b, c, d] = r.rect, nu = Math.ceil((c - a) / size), nv = Math.ceil((d - b) / size), out = [];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const q = [a + (c - a) * i / nu, b + (d - b) * j / nv, a + (c - a) * (i + 1) / nu, b + (d - b) * (j + 1) / nv], m = mid(q);
    if (plain(r) || cornersOf(q).every(p => inRing(ringOf(r), m[0] + (p[0] - m[0]) * 0.99, m[1] + (p[1] - m[1]) * 0.99))) out.push(q);
  }
  return out;
}
// a row of turnstiles (pipeline/fare.py): the point `s` ft along it and `off` ft to one side of it
export function rowAt(f, s, off = 0) {
  if (!f.line) return f.axis === 'u' ? [s, f.at + off] : [f.at + off, s];
  const [a, b, c, d] = f.line, n = Math.hypot(c - a, d - b), x = (c - a) / n, y = (d - b) / n;
  return [a + x * s - y * off, b + y * s + x * off];
}
