// A station on a curve is laid out and walked as if it were straight: v runs along the curve, u square across it
// (pipeline/bend.py). `sp` is its spine [[v, U, V, heading]...], null for a straight station. No three.js.
function at(sp, v) {
  const n = sp.length - 1;
  if (v <= sp[0][0] || v >= sp[n][0]) { const [v0, x, y, h] = v <= sp[0][0] ? sp[0] : sp[n]; return [x + Math.sin(h) * (v - v0), y + Math.cos(h) * (v - v0), h]; }
  let i = 1; while (v > sp[i][0]) i++;
  const a = sp[i - 1], b = sp[i], k = (v - a[0]) / (b[0] - a[0]);
  return [1, 2, 3].map(j => a[j] + (b[j] - a[j]) * k);
}
// where (u, v) really lies, and how far the station has turned there (radians, clockwise)
export function bent(sp, u, v) {
  if (!sp) return [u, v, 0];
  const [x, y, h] = at(sp, v);
  return [x + u * Math.cos(h), y - u * Math.sin(h), h];
}
export function unbend(sp, U, V) {
  if (!sp) return [U, V];
  const n = sp.length - 1, ahead = v => { const [x, y, h] = at(sp, v); return (U - x) * Math.sin(h) + (V - y) * Math.cos(h); };
  let i = 0, d = Infinity; sp.forEach((p, k) => { const e = Math.hypot(U - p[1], V - p[2]); if (e < d) { d = e; i = k; } });
  let v;
  if (i === 0 && ahead(sp[0][0]) < 0) v = sp[0][0] + ahead(sp[0][0]);
  else if (i === n && ahead(sp[n][0]) > 0) v = sp[n][0] + ahead(sp[n][0]);
  else { let lo = sp[Math.max(0, i - 1)][0], hi = sp[Math.min(n, i + 1)][0]; for (let k = 0; k < 40; k++) { v = (lo + hi) / 2; if (ahead(v) > 0) lo = v; else hi = v; } }
  const [x, y, h] = at(sp, v);
  return [(U - x) * Math.cos(h) - (V - y) * Math.sin(h), v];
}
// distance along a track that stands `u` off the spine: shorter than v on the inside of the curve, longer outside.
// [true distance at v, v at a true distance], the same at v = `from`
export function along(sp, u, from = 0) {
  if (!sp) return [v => v, d => d];
  const rows = []; let d = 0;
  for (const [i, p] of sp.entries()) { const [x, y] = bent(sp, u, p[0]), q = rows[i - 1]; if (q) d += Math.hypot(x - q[2], y - q[3]); rows.push([p[0], d, x, y]); }
  const read = (a, b) => x => { let i = 1; while (i < rows.length - 1 && x > rows[i][a]) i++; const p = rows[i - 1], q = rows[i], n = rows.length - 1; return x < rows[0][a] ? rows[0][b] + x - rows[0][a] : x > rows[n][a] ? rows[n][b] + x - rows[n][a] : p[b] + (x - p[a]) * (q[b] - p[b]) / (q[a] - p[a]); };
  const len = read(0, 1), at = read(1, 0), off = len(from) - from;
  return [v => len(v) - off, d => at(d + off)];
}
