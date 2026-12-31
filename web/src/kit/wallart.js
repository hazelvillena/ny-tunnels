// What hangs on the walls (library/typology.json, family `wall_art`): advertisements and art, framed or long. The type
// says how big, how framed and in what material; the pictures are our own, made here, never a real ad or artwork.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTex } from '../ink.js';
import { solid, boxGeo } from './geom.js';

const NAVY = '#1f2550', GOLD = '#f2c230', RED = '#c8553d', GREEN = '#2f8a76', BLUE = '#33568c', CREAM = '#f2e6c8', WHITE = '#f7f5ef', PINK = '#e9b7a6', SKY = '#9cc3d5', INK = '#24262e';
const R = (g, c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
const O = (g, c, x, y, r, ry = r, a = 0) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, r, ry, a, 0, 7); g.fill(); };
const S = (g, c, pts) => { g.fillStyle = c; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
const T = (g, c, s, x, y, px, max, align = 'left') => { g.fillStyle = c; g.font = `800 ${px}px Archivo, Helvetica, Arial, sans-serif`; g.textAlign = align; g.textBaseline = 'alphabetic'; g.fillText(s, x, y, max); };
const seq = n => Array.from({ length: n }, (_, i) => i);
const rand = s => () => ((s = (s * 16807) % 2147483647) / 2147483647);

// ---------- advertisements: a headline, a thing, a line of small print. Made-up goods only ----------
const ADS = [
  (g, W, H) => { R(g, NAVY, 0, 0, W, H); O(g, GOLD, W * 0.68, H * 0.26, W * 0.17); [[0.06, 0.3], [0.22, 0.44], [0.37, 0.26], [0.52, 0.38], [0.7, 0.32], [0.85, 0.22]].forEach(([x, h]) => R(g, WHITE, x * W, H * 0.88 - h * H, W * 0.12, h * H)); T(g, GOLD, 'STAY OUT', W * 0.07, H * 0.14, H * 0.1, W * 0.86); R(g, GOLD, 0, H * 0.88, W, H * 0.12); },
  (g, W, H) => { R(g, PINK, 0, 0, W, H); T(g, NAVY, 'Soup.', W * 0.08, H * 0.2, H * 0.18, W * 0.84); O(g, WHITE, W / 2, H * 0.6, W * 0.4, H * 0.1); S(g, RED, [[W * 0.1, H * 0.6], [W * 0.9, H * 0.6], [W * 0.72, H * 0.82], [W * 0.28, H * 0.82]]); O(g, GOLD, W / 2, H * 0.6, W * 0.33, H * 0.065); for (const x of [0.38, 0.52, 0.62]) O(g, GREEN, W * x, H * 0.595, W * 0.035, H * 0.014); g.strokeStyle = WHITE; g.lineWidth = W * 0.025; for (const x of [0.36, 0.5, 0.64]) { g.beginPath(); g.moveTo(W * x, H * 0.48); g.bezierCurveTo(W * (x - 0.07), H * 0.42, W * (x + 0.07), H * 0.37, W * x, H * 0.3); g.stroke(); } R(g, NAVY, W * 0.08, H * 0.91, W * 0.5, H * 0.02); },
  (g, W, H) => { R(g, RED, 0, 0, W, H); O(g, WHITE, W / 2, H * 0.46, W * 0.36); O(g, RED, W / 2, H * 0.46, W * 0.3); O(g, WHITE, W / 2, H * 0.46, W * 0.27); g.strokeStyle = NAVY; g.lineCap = 'round'; g.lineWidth = W * 0.035; g.beginPath(); g.moveTo(W / 2, H * 0.31); g.lineTo(W / 2, H * 0.46); g.lineTo(W * 0.64, H * 0.52); g.stroke(); T(g, WHITE, 'LATE AGAIN?', W / 2, H * 0.15, H * 0.085, W * 0.86, 'center'); R(g, NAVY, 0, H * 0.84, W, H * 0.16); R(g, WHITE, W * 0.08, H * 0.9, W * 0.55, H * 0.025); },
  (g, W, H) => { R(g, WHITE, 0, 0, W, H); [RED, GOLD, GREEN, BLUE].forEach((c, i) => { R(g, c, W * 0.12, H * (0.3 + i * 0.12), W * (0.76 - (i % 2) * 0.12), H * 0.1); }); T(g, NAVY, 'READ', W * 0.12, H * 0.22, H * 0.17, W * 0.76); R(g, NAVY, W * 0.12, H * 0.84, W * 0.5, H * 0.02); R(g, NAVY, W * 0.12, H * 0.89, W * 0.36, H * 0.02); },
  (g, W, H) => { R(g, GREEN, 0, 0, W, H); S(g, CREAM, [[W * 0.36, H * 0.4], [W * 0.64, H * 0.4], [W * 0.72, H * 0.82], [W * 0.28, H * 0.82]]); R(g, GOLD, W * 0.33, H * 0.54, W * 0.34, H * 0.17); O(g, CREAM, W / 2, H * 0.4, W * 0.14, H * 0.02); g.strokeStyle = RED; g.lineWidth = W * 0.04; g.beginPath(); g.moveTo(W * 0.54, H * 0.42); g.lineTo(W * 0.66, H * 0.24); g.stroke(); T(g, CREAM, 'COLD ONE', W / 2, H * 0.17, H * 0.12, W * 0.84, 'center'); },
  (g, W, H) => { R(g, GOLD, 0, 0, W, H); S(g, NAVY, [[W * 0.12, H * 0.62], [W * 0.3, H * 0.42], [W * 0.46, H * 0.44], [W * 0.62, H * 0.56], [W * 0.88, H * 0.6], [W * 0.9, H * 0.68], [W * 0.12, H * 0.68]]); R(g, WHITE, W * 0.1, H * 0.68, W * 0.82, H * 0.045); g.strokeStyle = WHITE; g.lineWidth = W * 0.018; for (const i of seq(4)) { g.beginPath(); g.moveTo(W * (0.44 + i * 0.055), H * (0.46 + i * 0.024)); g.lineTo(W * (0.5 + i * 0.055), H * (0.44 + i * 0.026)); g.stroke(); } T(g, NAVY, 'WALK MORE', W * 0.08, H * 0.2, H * 0.12, W * 0.84); R(g, NAVY, W * 0.08, H * 0.88, W * 0.4, H * 0.02); },
  (g, W, H) => { R(g, SKY, 0, 0, W, H); R(g, WHITE, W * 0.16, H * 0.5, W * 0.68, H * 0.2); R(g, NAVY, W * 0.1, H * 0.4, W * 0.05, H * 0.42); R(g, NAVY, W * 0.85, H * 0.56, W * 0.05, H * 0.26); R(g, BLUE, W * 0.42, H * 0.5, W * 0.43, H * 0.2); O(g, CREAM, W * 0.27, H * 0.49, W * 0.1, H * 0.045); T(g, NAVY, 'SLEEP IN', W * 0.1, H * 0.24, H * 0.15, W * 0.8); R(g, NAVY, 0, H * 0.82, W, H * 0.03); },
  (g, W, H) => { R(g, INK, 0, 0, W, H); for (const i of seq(3)) S(g, [RED, GOLD, WHITE][i], [[W * (0.1 + i * 0.27), H * 0.74], [W * (0.36 + i * 0.27), H * 0.74], [W * (0.23 + i * 0.27), H * (0.5 - i * 0.07)]]); O(g, PINK, W * 0.74, H * 0.28, W * 0.12); T(g, WHITE, 'A PLAY', W * 0.1, H * 0.24, H * 0.13, W * 0.5); R(g, WHITE, W * 0.1, H * 0.84, W * 0.8, H * 0.018); R(g, WHITE, W * 0.1, H * 0.89, W * 0.55, H * 0.018); },
  // an umbrella
  (g, W, H) => { R(g, BLUE, 0, 0, W, H); for (const i of seq(16)) R(g, SKY, W * ((i * 0.37) % 0.96 + 0.02), H * ((i * 0.23) % 0.8 + 0.04), W * 0.012, H * 0.06); g.fillStyle = GOLD; g.beginPath(); g.arc(W / 2, H * 0.52, W * 0.36, Math.PI, 0); g.fill(); for (const i of seq(3)) O(g, BLUE, W * (0.26 + i * 0.24), H * 0.52, W * 0.12, H * 0.03); R(g, WHITE, W * 0.49, H * 0.5, W * 0.025, H * 0.25); T(g, WHITE, 'IT WILL RAIN', W / 2, H * 0.9, H * 0.1, W * 0.84, 'center'); },
  // a house plant
  (g, W, H) => { R(g, CREAM, 0, 0, W, H); for (const [a, l] of [[-0.9, 0.3], [-0.45, 0.4], [0, 0.44], [0.45, 0.4], [0.9, 0.3]]) O(g, GREEN, W / 2 + Math.sin(a) * W * l * 0.8, H * 0.6 - Math.cos(a) * H * l * 0.62, W * 0.075, H * 0.17, a); S(g, RED, [[W * 0.3, H * 0.6], [W * 0.7, H * 0.6], [W * 0.63, H * 0.82], [W * 0.37, H * 0.82]]); T(g, NAVY, 'water me', W / 2, H * 0.94, H * 0.1, W * 0.8, 'center'); },
  // piano keys
  (g, W, H) => { R(g, RED, 0, 0, W, H); T(g, WHITE, 'PLAY', W * 0.08, H * 0.2, H * 0.17, W * 0.84); T(g, NAVY, 'LOUDER', W * 0.08, H * 0.36, H * 0.15, W * 0.84); for (const i of seq(6)) R(g, WHITE, W * (0.03 + i * 0.16), H * 0.44, W * 0.145, H * 0.52); for (const i of [0, 1, 3, 4]) R(g, INK, W * (0.135 + i * 0.16), H * 0.44, W * 0.085, H * 0.3); },
  // a pigeon with a view to let
  (g, W, H) => { R(g, SKY, 0, 0, W, H); R(g, NAVY, 0, H * 0.72, W, H * 0.28); O(g, INK, W * 0.48, H * 0.56, W * 0.24, H * 0.12, -0.3); O(g, INK, W * 0.67, H * 0.4, W * 0.09, H * 0.065); O(g, GOLD, W * 0.695, H * 0.39, W * 0.022); S(g, GOLD, [[W * 0.75, H * 0.39], [W * 0.84, H * 0.42], [W * 0.74, H * 0.43]]); S(g, INK, [[W * 0.32, H * 0.55], [W * 0.1, H * 0.68], [W * 0.34, H * 0.66]]); for (const x of [0.46, 0.54]) R(g, RED, W * x, H * 0.66, W * 0.018, H * 0.07); T(g, WHITE, 'ROOM', W * 0.08, H * 0.84, H * 0.1, W * 0.84); T(g, GOLD, 'with a view', W * 0.08, H * 0.94, H * 0.08, W * 0.84); },
  // a late film
  (g, W, H) => { R(g, INK, 0, 0, W, H); S(g, GOLD, [[W * 0.5, H * 0.12], [W * 0.95, H * 0.62], [W * 0.05, H * 0.62]]); R(g, WHITE, W * 0.05, H * 0.62, W * 0.9, H * 0.04); for (const j of seq(2)) for (const i of seq(5)) O(g, RED, W * (0.14 + i * 0.18 + j * 0.06), H * (0.76 + j * 0.1), W * 0.07, H * 0.045); T(g, INK, 'LATE', W / 2, H * 0.47, H * 0.1, W * 0.5, 'center'); T(g, INK, 'SHOW', W / 2, H * 0.58, H * 0.1, W * 0.6, 'center'); },
  // a fish on ice
  (g, W, H) => { R(g, WHITE, 0, 0, W, H); R(g, SKY, 0, H * 0.52, W, H * 0.48); O(g, GREEN, W * 0.45, H * 0.5, W * 0.32, H * 0.12); S(g, GREEN, [[W * 0.7, H * 0.5], [W * 0.92, H * 0.38], [W * 0.92, H * 0.62]]); O(g, WHITE, W * 0.27, H * 0.47, W * 0.04); O(g, INK, W * 0.27, H * 0.47, W * 0.02); for (const i of seq(3)) O(g, NAVY, W * (0.42 + i * 0.09), H * 0.5, W * 0.012, H * 0.05); T(g, NAVY, 'FRESH', W * 0.08, H * 0.24, H * 0.17, W * 0.84); T(g, NAVY, 'since 4 am', W * 0.08, H * 0.86, H * 0.1, W * 0.84); },
  // two wheels
  (g, W, H) => { R(g, PINK, 0, 0, W, H); g.strokeStyle = NAVY; g.lineWidth = W * 0.03; for (const x of [0.27, 0.73]) { g.beginPath(); g.arc(W * x, H * 0.6, W * 0.17, 0, 7); g.stroke(); } g.strokeStyle = RED; g.beginPath(); [[0.27, 0.6], [0.4, 0.44], [0.65, 0.44], [0.5, 0.6], [0.27, 0.6]].forEach(([x, y], i) => (i ? g.lineTo(x * W, y * H) : g.moveTo(x * W, y * H))); g.moveTo(W * 0.5, H * 0.6); g.lineTo(W * 0.38, H * 0.39); g.moveTo(W * 0.73, H * 0.6); g.lineTo(W * 0.63, H * 0.37); g.stroke(); T(g, NAVY, 'or cycle', W * 0.08, H * 0.22, H * 0.16, W * 0.84); T(g, RED, 'no transfers', W * 0.08, H * 0.92, H * 0.09, W * 0.84); },
  // a slice
  (g, W, H) => { R(g, GREEN, 0, 0, W, H); S(g, GOLD, [[W * 0.14, H * 0.34], [W * 0.86, H * 0.34], [W * 0.5, H * 0.84]]); O(g, '#b9793f', W / 2, H * 0.34, W * 0.38, H * 0.045); for (const [x, y] of [[0.36, 0.44], [0.6, 0.46], [0.48, 0.58], [0.52, 0.71]]) O(g, RED, W * x, H * y, W * 0.055); T(g, WHITE, 'FOLD IT', W / 2, H * 0.22, H * 0.15, W * 0.84, 'center'); },
];
const LONG_ADS = [
  (g, W, H) => { R(g, GOLD, 0, 0, W, H); T(g, NAVY, 'LUNCH IS THAT WAY', W * 0.03, H * 0.66, H * 0.5, W * 0.66); S(g, RED, [[W * 0.74, H * 0.38], [W * 0.86, H * 0.38], [W * 0.86, H * 0.16], [W * 0.97, H * 0.5], [W * 0.86, H * 0.84], [W * 0.86, H * 0.62], [W * 0.74, H * 0.62]]); },
  (g, W, H) => { R(g, NAVY, 0, 0, W, H); const r = rand(11); for (const i of seq(70)) O(g, WHITE, r() * W, r() * H * 0.7, H * 0.008); O(g, CREAM, W * 0.86, H * 0.34, H * 0.2); for (const i of seq(34)) { const h = (0.14 + r() * 0.3) * H; R(g, i % 3 ? BLUE : '#2a4478', i * W / 34, H - h, W / 34 + 1, h); R(g, GOLD, (i + 0.3) * W / 34, H - h * 0.7, W * 0.004, H * 0.05); } T(g, WHITE, 'the night is long', W * 0.05, H * 0.46, H * 0.3, W * 0.6); },
  (g, W, H) => { R(g, PINK, 0, 0, W, H); for (const i of seq(9)) { const x = W * (0.42 + i * 0.065); R(g, [RED, GREEN, NAVY][i % 3], x, H * 0.26, W * 0.045, H * 0.56); O(g, WHITE, x + W * 0.0225, H * 0.44, W * 0.014); } R(g, NAVY, W * 0.38, H * 0.82, W * 0.62, H * 0.05); T(g, NAVY, 'Good books', W * 0.03, H * 0.48, H * 0.28, W * 0.32); T(g, RED, 'bad weather', W * 0.03, H * 0.78, H * 0.28, W * 0.32); },
  (g, W, H) => { R(g, SKY, 0, 0, W, H); R(g, INK, W * 0.36, H * 0.2, W * 0.64, H * 0.02); for (const i of seq(9)) { const x = W * (0.38 + i * 0.068), c = [RED, WHITE, GOLD, NAVY, GREEN][i % 5]; if (i % 2) R(g, c, x, H * 0.21, W * 0.045, H * 0.5); else S(g, c, [[x, H * 0.21], [x + W * 0.05, H * 0.21], [x + W * 0.05, H * 0.4], [x + W * 0.04, H * 0.4], [x + W * 0.04, H * 0.66], [x + W * 0.01, H * 0.66], [x + W * 0.01, H * 0.4], [x, H * 0.4]]); } T(g, NAVY, 'WASH DAY', W * 0.03, H * 0.64, H * 0.44, W * 0.3); },
  (g, W, H) => { R(g, GREEN, 0, 0, W, H); for (const i of seq(7)) { const x = W * (0.44 + i * 0.08); O(g, [GOLD, RED, CREAM][i % 3], x, H * 0.56, Math.min(H * 0.24, W * 0.055)); R(g, NAVY, x - W * 0.001, H * 0.24, W * 0.003, H * 0.12); } T(g, WHITE, 'ONE A DAY', W * 0.03, H * 0.66, H * 0.48, W * 0.34); },
  (g, W, H) => { R(g, INK, 0, 0, W, H); for (const i of seq(24)) { const h = H * (0.12 + 0.6 * Math.abs(Math.sin(i * 0.9) * Math.cos(i * 0.37))); R(g, [GOLD, RED, PINK][i % 3], W * (0.4 + i * 0.024), H / 2 - h / 2, W * 0.012, h); } T(g, WHITE, 'turn it up', W * 0.03, H * 0.64, H * 0.46, W * 0.32); },
];

// ---------- art: scenes of the city above, made as the tile setters would have them ----------
const tower = (g, x, y, s, c) => { R(g, c, x - s * 0.32, y - s * 0.75, s * 0.64, s * 0.5); S(g, c, [[x - s * 0.4, y - s * 0.75], [x + s * 0.4, y - s * 0.75], [x, y - s]]); for (const d of [-0.27, 0, 0.27]) R(g, c, x + d * s - s * 0.02, y - s * 0.25, s * 0.05, s * 0.25); };
const bird = (g, x, y, s, c, up = 1) => { S(g, c, [[x - s, y - s * 0.55 * up], [x - s * 0.2, y - s * 0.08], [x, y + s * 0.12], [x + s * 0.2, y - s * 0.08], [x + s, y - s * 0.55 * up], [x + s * 0.3, y + s * 0.22], [x, y + s * 0.36], [x - s * 0.3, y + s * 0.22]]); };
const ART = [
  // roofs and water towers at dusk
  (g, W, H) => { ['#f0c987', '#e8a56b', '#d5805c'].forEach((c, i) => R(g, c, 0, H * i * 0.24, W, H * 0.26)); R(g, '#a85c5a', 0, H * 0.72, W, H * 0.28); const n = Math.max(4, Math.round(W / H * 3)), r = rand(5); for (const i of seq(n)) { const h = H * (0.25 + r() * 0.25), x = i * W / n, w = W / n; R(g, i % 2 ? '#3b3f63' : '#565484', x, H - h, w + 1, h); for (const k of seq(3)) if (r() > 0.3) R(g, GOLD, x + w * (0.18 + k * 0.26), H - h * 0.6, w * 0.13, H * 0.06); if (i % 3 === 1) tower(g, x + w / 2, H - h, H * 0.34, '#2a2c48'); } O(g, WHITE, W * 0.8, H * 0.2, H * 0.1); },
  // pigeons going up
  (g, W, H) => { R(g, '#8db7c4', 0, 0, W, H); R(g, '#c9d8c8', 0, H * 0.7, W, H * 0.3); const n = Math.max(5, Math.round(W / H * 3.4)), r = rand(9); for (const i of seq(n)) { const x = (i + 0.5) * W / n, y = H * (0.75 - 0.5 * Math.abs(Math.sin(i * 0.9))); bird(g, x, y, H * (0.13 + r() * 0.07), ['#3d4668', '#f3efe2', '#6e7796', '#c8553d'][i % 4], i % 2 ? 1 : -0.4); } },
  // a river, its bridge and what swims under it
  (g, W, H) => { R(g, '#f0e2bd', 0, 0, W, H * 0.45); R(g, '#2f7f8f', 0, H * 0.45, W, H * 0.55); const n = Math.max(1, Math.round(W / H / 2.6)), w = W / n; g.lineWidth = H * 0.035; for (const i of seq(n)) { const x = i * w; g.strokeStyle = '#8a4b3d'; for (const s of [0.25, 0.75]) R(g, '#8a4b3d', x + w * s - H * 0.03, H * 0.08, H * 0.06, H * 0.42); g.beginPath(); g.moveTo(x, H * 0.2); g.quadraticCurveTo(x + w * 0.12, H * 0.3, x + w * 0.25, H * 0.1); g.quadraticCurveTo(x + w * 0.5, H * 0.58, x + w * 0.75, H * 0.1); g.quadraticCurveTo(x + w * 0.88, H * 0.3, x + w, H * 0.2); g.stroke(); } R(g, '#8a4b3d', 0, H * 0.36, W, H * 0.05); const m = Math.max(3, Math.round(W / H * 2.4)); for (const i of seq(m)) { const x = (i + 0.5) * W / m, y = H * (0.64 + 0.2 * (i % 2)), s = H * 0.1; O(g, [GOLD, '#e8825b', '#cfe3df'][i % 3], x, y, s, s * 0.45); S(g, [GOLD, '#e8825b', '#cfe3df'][i % 3], [[x - s * 0.8, y], [x - s * 1.5, y - s * 0.45], [x - s * 1.5, y + s * 0.45]]); } },
  // leaves of the street trees
  (g, W, H) => { R(g, '#f1ead6', 0, 0, W, H); const n = Math.max(4, Math.round(W / H * 2.6)); for (const i of seq(n)) { const x = (i + 0.5) * W / n, y = H * (0.5 + 0.14 * (i % 2 ? 1 : -1)), s = H * 0.3, c = ['#d99a2b', '#6d8f3f', '#b5482f', '#3f6f5a'][i % 4]; for (const k of seq(7)) { const a = -Math.PI / 2 + (k - 3) * 0.55; O(g, c, x + Math.cos(a) * s * 0.5, y + Math.sin(a) * s * 0.5, s * 0.5, s * 0.15, a); } g.strokeStyle = '#4c3b2c'; g.lineWidth = H * 0.02; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + s * 0.8); g.stroke(); } },
];
// small tiles: the scene in as many squares as it has tiles, each its own shade, on dark grout
function tiled(draw, border) {
  return (g, W, H, ft) => {
    const cell = 0.17 * ft, nx = Math.round(W / cell), ny = Math.round(H / cell), c = document.createElement('canvas'); c.width = nx; c.height = ny;
    const k = c.getContext('2d'), b = border ? 2 : 0; k.save(); k.translate(b, b); draw(k, nx - 2 * b, ny - 2 * b); k.restore();
    if (b) for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const d = Math.min(i, j, nx - 1 - i, ny - 1 - j); if (d < 2) R(k, d ? CREAM : (i + j) % 2 ? NAVY : GOLD, i, j, 1, 1); }
    g.imageSmoothingEnabled = false; g.drawImage(c, 0, 0, W, H); const r = rand(3), w = W / nx, h = H / ny;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { g.fillStyle = r() > 0.5 ? `rgba(255,255,255,${r() * 0.16})` : `rgba(20,20,40,${r() * 0.13})`; g.fillRect(i * w, j * h, w, h); }
    g.fillStyle = 'rgba(60,54,48,0.42)'; for (let i = 1; i < nx; i++) g.fillRect(i * w - 0.5, 0, 1, H); for (let j = 1; j < ny; j++) g.fillRect(0, j * h - 0.5, W, 1);
  };
}
const SET = { ad: ADS, ad_long: LONG_ADS, art: ART };
export const pictures = t => SET[t.set].length;

const cache = new Map();
// picture `i` of a type's set, `w` × `h` ft
export function picture(t, i, w, h) {
  const n = i % pictures(t), key = `${t.set}|${t.material}|${n}|${w.toFixed(1)}|${h.toFixed(1)}`;
  if (!cache.has(key)) {
    const ft = Math.min(48, 2048 / w), draw = SET[t.set][n];
    cache.set(key, canvasTex(Math.round(w * ft), Math.round(h * ft), (g, W, H) => (t.material === 'mosaic' ? tiled(draw, t.border)(g, W, H, ft) : draw(g, W, H))));
  }
  return cache.get(key);
}
// hung pieces of one type on walls that face one way, as one mesh: `ats` [{ u, v, z, axis, n, w, pick }], the width along
// `axis`, the face toward n on the other. A type `in_row` puts that many pictures in one frame
export function wallArt(t, ats) {
  const { h, d, bottom, frame: f } = t.dims, row = t.in_row || 1, solids = [], pics = new Map(), hung = [];
  for (const { u, v, z, axis, n, w = t.dims.w, pick = 0 } of ats) {
    const lo = Math.min(n * 0.02, n * d), hi = Math.max(n * 0.02, n * d), z0 = z + bottom;
    solids.push([axis === 'u' ? boxGeo(u - w / 2, u + w / 2, v + lo, v + hi, z0, z0 + h) : boxGeo(u + lo, u + hi, v - w / 2, v + w / 2, z0, z0 + h), t.color]);
    const one = (w - f * (row + 1)) / row;
    for (let k = 0; k < row; k++) {
      const a = -w / 2 + f + one / 2 + k * (one + f), s = n * (d + 0.02), g = new THREE.PlaneGeometry(one, h - 2 * f);
      g.rotateY(axis === 'u' ? (n > 0 ? Math.PI : 0) : (n > 0 ? Math.PI / 2 : -Math.PI / 2));
      g.translate(axis === 'u' ? u + a : u + s, z0 + h / 2, -(axis === 'u' ? v + s : v + a));
      const tex = picture(t, pick + k, one, h - 2 * f); hung.push([t.set, (pick + k) % pictures(t)]); pics.set(tex, [...(pics.get(tex) || []), g]);
    }
  }
  const m = solid(solids); m.userData.hung = { of: pictures(t), hung };
  for (const [tex, gs] of pics) m.add(new THREE.Mesh(gs.length > 1 ? mergeGeometries(gs) : gs[0], new THREE.MeshBasicMaterial({ map: tex, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })));
  return m;
}
