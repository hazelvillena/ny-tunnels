// A dot-matrix sign: text and route bullets as lit dots on a dark board. No DOM but the canvas it is given.
// The letters, drawn for this sign: 7 dots tall and 2 below the line, parted by blank columns.
const FONT = [
  ['ABCDEFGHIJKLM', `
.###. ####. .###. ####. ##### ##### .###. #...# ### ..### #...# #.... #...#
#...# #...# #...# #...# #.... #.... #...# #...# .#. ...#. #..#. #.... ##.##
#...# #...# #.... #...# #.... #.... #.... #...# .#. ...#. #.#.. #.... #.#.#
##### ####. #.... #...# ####. ####. #.### ##### .#. ...#. ##... #.... #.#.#
#...# #...# #.... #...# #.... #.... #...# #...# .#. ...#. #.#.. #.... #...#
#...# #...# #...# #...# #.... #.... #...# #...# .#. #..#. #..#. #.... #...#
#...# ####. .###. ####. ##### #.... .###. #...# ### .##.. #...# ##### #...#`],
  ['NOPQRSTUVWXYZ', `
#...# .###. ####. .###. ####. .#### ##### #...# #...# #...# #...# #...# #####
##..# #...# #...# #...# #...# #.... ..#.. #...# #...# #...# #...# #...# ....#
#.#.# #...# #...# #...# #...# #.... ..#.. #...# #...# #...# .#.#. .#.#. ...#.
#.#.# #...# ####. #...# ####. .###. ..#.. #...# #...# #.#.# ..#.. ..#.. ..#..
#..## #...# #.... #.#.# #.#.. ....# ..#.. #...# #...# #.#.# .#.#. ..#.. .#...
#...# #...# #.... #..#. #..#. ....# ..#.. #...# .#.#. ##.## #...# ..#.. #....
#...# .###. #.... .##.# #...# ####. ..#.. .###. ..#.. #...# #...# ..#.. #####`],
  ['abcdefghijklm', `
..... #... .... ...# .... ..## .... #... # ..# #... # .....
..... #... .... ...# .... .#.. .... #... . ... #... # .....
.##.. ###. .### .### .##. #### .### ###. # ..# #..# # ####.
...#. #..# #... #..# #..# .#.. #..# #..# # ..# #.#. # #.#.#
.###. #..# #... #..# #### .#.. #..# #..# # ..# ##.. # #.#.#
#..#. #..# #... #..# #... .#.. #..# #..# # ..# #.#. # #.#.#
.#### ###. .### .### .### .#.. .### #..# # ..# #..# # #.#.#
..... .... .... .... .... .... ...# .... . #.# .... . .....
..... .... .... .... .... .... ###. .... . .#. .... . .....`],
  ['nopqrstuvwxyz', `
.... .... .... .... ... .... .#. .... ..... ..... ..... .... ....
.... .... .... .... ... .... .#. .... ..... ..... ..... .... ....
###. .##. ###. .### #.# .### ### #..# #...# #...# #...# #..# ####
#..# #..# #..# #..# ##. #... .#. #..# #...# #.#.# .#.#. #..# ...#
#..# #..# #..# #..# #.. .##. .#. #..# #...# #.#.# ..#.. #..# .##.
#..# #..# #..# #..# #.. ...# .#. #..# .#.#. #.#.# .#.#. #..# #...
#..# .##. ###. .### #.. ###. .## .### ..#.. .#.#. #...# .### ####
.... .... #... ...# ... .... ... .... ..... ..... ..... ...# ....
.... .... #... ...# ... .... ... .... ..... ..... ..... ###. ....`],
  ["0123456789-/.'&(),", `
.###. .#. .###. ##### ...#. ##### ..##. ##### .###. .###. ... ....# . # .##.. .# #. ..
#...# ##. #...# ....# ..##. #.... .#... ....# #...# #...# ... ....# . # #..#. #. .# ..
#..## .#. ....# ...#. .#.#. ####. #.... ...#. #...# #...# ... ...#. . . #.#.. #. .# ..
#.#.# .#. ...#. ..##. #..#. ....# ####. ..#.. .###. .#### ### ..#.. . . .#... #. .# ..
##..# .#. ..#.. ....# ##### ....# #...# ..#.. #...# ....# ... .#... . . #.#.# #. .# ..
#...# .#. .#... #...# ...#. #...# #...# ..#.. #...# ...#. ... #.... . . #..#. #. .# .#
.###. ### ##### .###. ...#. .###. .###. ..#.. .###. .##.. ... #.... # . .##.# .# #. .#
..... ... ..... ..... ..... ..... ..... ..... ..... ..... ... ..... . . ..... .. .. #.`],
];
const GLYPHS = new Map([[' ', { w: 2, dots: [] }]]);
for (const [chars, art] of FONT) {
  const rows = art.trim().split('\n').map(r => r.split(' '));
  [...chars].forEach((c, i) => GLYPHS.set(c, { w: rows[0][i].length, dots: rows.flatMap((r, y) => [...r[i]].flatMap((d, x) => (d === '#' ? [[x, y]] : []))) }));
}
const glyph = c => GLYPHS.get(c) || GLYPHS.get(c.normalize('NFD')[0]) || GLYPHS.get('-');
export const drawable = c => GLYPHS.has(c);
export const widthOf = text => [...text].reduce((w, c) => w + glyph(c).w + 1, -1);
export function textDots(text) { let x = 0; return [...text].flatMap(c => { const g = glyph(c), at = x; x += g.w + 1; return g.dots.map(([i, y]) => [at + i, y]); }); }

export const BULLET = 11; // dots across
// a route's bullet, its letter left dark: a disc, a diamond for an express, longer for a longer name
export function bulletDots(name, express = false) {
  const r = (BULLET - 1) / 2, w = widthOf(name), W = name.length > 1 ? w + 6 : BULLET, out = [];
  const off = new Set(textDots(name).map(([x, y]) => `${x + Math.floor((W - w) / 2)},${y + 2}`));
  for (let y = 0; y < BULLET; y++) for (let x = 0; x < W; x++) {
    const dx = x < r ? r - x : x > W - 1 - r ? x - (W - 1 - r) : 0, dy = Math.abs(y - r);
    if ((express ? dx + dy <= r + 0.5 : Math.hypot(dx, dy) <= r + 0.4) && !off.has(`${x},${y}`)) out.push([x, y]);
  }
  return { w: W, dots: out };
}
// a colour as a lamp shows it: a dark one glows brighter, or it is lost on the board
export function lamp(hex) {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)), luma = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2], k = Math.min(Math.max(1, 110 / Math.max(1, luma)), 255 / Math.max(1, ...c));
  return `rgb(${c.map(v => Math.round(v * k)).join(' ')})`;
}

// the name as it fits `room` dots: whole, else its first part ("Coney Island-Stillwell Av" -> "Coney Island"), else whole, to slide
export function fitted(name, room) {
  const first = name.split('-')[0];
  return [name, first].find(t => widthOf(t) <= room) || first;
}

export const ROW = 14, PAD = 2; // dots: from one line to the next; round the edge
export const linesTall = n => n * ROW + PAD * 2 - (ROW - BULLET);
// the board for a sign `width` css px wide: about COLS dots across, each a whole number of screen pixels so none blurs
const COLS = 122;
export function fitBoard(width, dpr = 1) { const pitch = Math.max(Math.ceil(1.5 * dpr), Math.round(width / COLS * dpr)) / dpr; return { pitch, cols: Math.floor(width / pitch + 1e-6) }; }
// paints `items` [{ x, y, dots, color, clip: [from, to] }] on a board `cols` by `rows` dots, `pitch` css px apart
export function paint(canvas, items, { cols, rows, pitch, off, dpr = 1 }) {
  const W = Math.round(cols * pitch * dpr), H = Math.round(rows * pitch * dpr), g = canvas.getContext('2d'), s = pitch * dpr;
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  g.clearRect(0, 0, W, H);
  const lit = new Map(); // dot -> colour
  for (const { x, y, dots, color, clip } of items) for (const [i, j] of dots) { const at = x + i; if (at >= (clip?.[0] ?? 0) && at < (clip?.[1] ?? cols)) lit.set((y + j) * cols + at, color); }
  const layers = new Map([[off, []]]);
  for (let k = 0; k < cols * rows; k++) { const c = lit.get(k) || off; if (!layers.has(c)) layers.set(c, []); layers.get(c).push(k); }
  for (const [color, dots] of layers) {
    const r = s * (color === off ? 0.28 : s < 3 ? 0.55 : 0.46); g.beginPath();
    for (const k of dots) { const x = (k % cols + 0.5) * s, y = (Math.floor(k / cols) + 0.5) * s; g.moveTo(x + r, y); g.arc(x, y, r, 0, 7); }
    g.fillStyle = color; g.fill();
  }
}
