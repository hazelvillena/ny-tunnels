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

// the name as it fits `room` dots: whole, else its first part ("Coney Island-Stillwell Av" -> "Coney Island"), else whole, to slide
export function fitted(name, room) {
  const first = name.split('-')[0];
  return [name, first].find(t => widthOf(t) <= room) || first;
}

export const ROW = 14, PAD = 4, BULLET = 11; // dots: from one line to the next, round the edge, a route's bullet across
export const linesTall = n => n * ROW + PAD * 2 - (ROW - BULLET);
// the board for a sign `width` css px wide: its capitals stand 9 to 10.5 px, as tall as the type on the buttons round it
export function fitBoard(width) { const pitch = Math.min(1.5, Math.max(1.25, width / 160)); return { pitch, cols: Math.floor(width / pitch + 1e-6) }; }
// how wide a route's bullet is: a long name takes a longer one
export const bulletWide = name => (name.length > 1 ? BULLET + 5 * (name.length - 1) : BULLET);
// paints lit text [{ x, y, dots, color, clip: [from, to] }] and solid bullets [{ x, y, name, express, color, ink, font }] on a board `cols` by `rows` dots, `pitch` css px apart
export function paint(canvas, text, bullets, { cols, rows, pitch, dpr = 1 }) {
  const W = Math.round(cols * pitch * dpr), H = Math.round(rows * pitch * dpr), g = canvas.getContext('2d'), s = pitch * dpr, r = s * (s < 3 ? 0.55 : 0.48);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  g.clearRect(0, 0, W, H);
  for (const { x, y, dots, color, clip = [0, cols] } of text) {
    g.beginPath();
    for (const [i, j] of dots) if (x + i >= clip[0] && x + i < clip[1]) { const cx = (x + i + 0.5) * s, cy = (y + j + 0.5) * s; g.moveTo(cx + r, cy); g.arc(cx, cy, r, 0, 7); }
    g.fillStyle = color; g.fill();
  }
  for (const { x, y, name, express, color, ink, font } of bullets) {
    const w = bulletWide(name) * s, h = BULLET * s, l = x * s, t = y * s, m = h / 2; g.beginPath();
    if (express) { g.moveTo(l - s, t + m); g.lineTo(l + w / 2, t - s); g.lineTo(l + w + s, t + m); g.lineTo(l + w / 2, t + h + s); } else g.roundRect(l, t, w, h, m);
    g.fillStyle = color; g.fill();
    g.fillStyle = ink; g.font = `800 ${(express ? 7 : 8.2) * s}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    const box = g.measureText(name); g.fillText(name, l + w / 2, t + m + (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2);
  }
}
