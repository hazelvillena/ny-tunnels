// Pixel-art people (detail system, phase 5). Original characters in the iso pixel genre, built as paper dolls:
// a 16 × 32 body drawn from parts into colour slots, then shaded (light from the upper left, far limbs in shadow)
// and outlined in ink. Pure pixel arrays, so the same code feeds the scene and the preview sheet.
export const W = 16, H = 32;
export const FACINGS = ['se', 'ne', 'sw', 'nw']; // sw and nw mirror se and ne
export const FRAMES = ['idle', 'walkA', 'walkB'];
const INK = '#18181a';

// ---------- drawing into a slot grid ----------
function grid() { return Array.from({ length: H }, () => Array(W).fill(null)); }
const rect = (g, x0, y0, x1, y1, s) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (g[y]?.[x] !== undefined) g[y][x] = s; };
const px = (g, x, y, s) => { if (g[y]?.[x] !== undefined) g[y][x] = s; };
// rounded block: corners dropped
const blob = (g, x0, y0, x1, y1, s) => { rect(g, x0, y0, x1, y1, s); for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) px(g, x, y, null); rect(g, x0 + 1, y0, x1 - 1, y1, s); rect(g, x0, y0 + 1, x1, y1 - 1, s); };

// ---------- the body ----------
// A 3/4 view facing screen-right. Near limbs are on the viewer's side; far limbs are drawn in shadow.
// Legs are 2 px with a 1 px gap that the outline fills, so they always read as two.
// leg: [hip x, foot x] per leg; foot rows shift for the stride
const POSE = {
  idle: { lift: 0, near: [8, 8], far: [5, 5], armN: 0, armF: 0 },
  walkA: { lift: 0, near: [8, 10], far: [5, 3], armN: -1, armF: 1 },
  walkB: { lift: 1, near: [8, 6], far: [5, 7], armN: 1, armF: -1 },
};
function leg(g, hip, foot, top, s, sh, back) {
  for (let y = top; y <= 28; y++) { const t = (y - top) / (28 - top), x = Math.round(hip + (foot - hip) * Math.max(0, t * 1.4 - 0.4)); rect(g, x, y, x + 1, y, s); }
  rect(g, foot + (back ? 0 : 0), 29, foot + (back ? 1 : 2), 30, sh);
}
function body(g, c, facing, frame) {
  const P = POSE[frame], back = facing === 'ne', y = v => v - P.lift;
  const hem = c.coat ? 25 : 22;
  // legs (far first, so the near one overlaps)
  leg(g, P.far[0], P.far[1], y(23), 'legF', 'shoeF', back);
  leg(g, P.near[0], P.near[1], y(23), 'leg', 'shoe', back);
  // far arm, mostly behind the torso
  rect(g, 4, y(14) + P.armF, 4, y(20) + P.armF, 'armF'); px(g, 4, y(21) + P.armF, 'skinF');
  if (c.pack && !back) rect(g, 3, y(14), 3, y(20), 'packF');
  // torso: shoulders 7 wide, body 6; a coat flares at the hem
  rect(g, 5, y(13), 11, y(13), 'top'); rect(g, 5, y(14), 10, y(22), 'top');
  if (c.coat) { rect(g, 5, y(23), 10, y(hem), 'top'); rect(g, 4, y(hem - 1), 11, y(hem), 'top'); if (!back) rect(g, 8, y(15), 8, y(hem), 'placket'); rect(g, 4, y(hem), 11, y(hem), 'hemF'); }
  else rect(g, 5, y(22), 10, y(22), 'belt');
  if (c.pack && back) { blob(g, 5, y(14), 10, y(21), 'pack'); rect(g, 6, y(17), 9, y(17), 'packF'); }
  if (c.vest) {
    rect(g, 5, y(14), 10, y(21), 'vest');
    if (!back) rect(g, 8, y(14), 8, y(21), 'top');
    for (const r of [17, 19]) rect(g, 5, y(r), 10, y(r), 'reflect');
  }
  if (c.scarf) { rect(g, 5, y(13), 11, y(14), 'scarf'); if (!back) rect(g, 9, y(15), 9, y(18), 'scarfF'); }
  // near arm in front, with a seam against the body
  rect(g, 11, y(14) + P.armN, 12, y(20) + P.armN, 'arm'); rect(g, 11, y(21) + P.armN, 12, y(21) + P.armN, 'skin');
  rect(g, 11, y(14) + P.armN, 11, y(20) + P.armN, 'armSeam');
  if (c.vest) rect(g, 11, y(14) + P.armN, 12, y(14) + P.armN, 'vest');
  if (c.tote && !back) { for (let r = 14; r <= 18; r++) px(g, 13, y(r), 'toteStrap'); rect(g, 12, y(19), 14, y(24), 'tote'); rect(g, 12, y(19), 14, y(19), 'toteStrap'); }
  // neck and head: a big round head, the genre's proportion
  rect(g, 7, y(12), 9, y(12), 'skinF');
  blob(g, 4, y(2), 12, y(11), 'skin'); px(g, 5, y(3), null); px(g, 11, y(3), null); rect(g, 5, y(3), 11, y(3), 'skin');
  if (c.hood) {
    blob(g, 3, y(1), 13, y(12), 'hood'); rect(g, 3, y(12), 13, y(12), 'hood');
    if (!back) { blob(g, 7, y(4), 12, y(11), 'skin'); rect(g, 7, y(4), 7, y(11), 'hoodF'); }
  } else {
    // hair: crown, a fringe, the back of the head; from behind it covers all but the nape
    rect(g, 5, y(1), 11, y(1), 'hair'); rect(g, 4, y(2), 12, y(3), 'hair'); px(g, 4, y(2), null); px(g, 12, y(2), null);
    if (back) rect(g, 4, y(4), 12, y(10), 'hair');
    else { rect(g, 4, y(4), 6, y(8), 'hair'); rect(g, 8, y(4), 12, y(4), 'hair'); px(g, 12, y(5), 'hair'); }
    if (c.bun) blob(g, back ? 6 : 4, y(-1), back ? 10 : 7, y(2), 'hair');
  }
  if (c.helmet) { blob(g, 4, y(-1), 12, y(3), 'helmet'); rect(g, 3, y(3), 13, y(3), 'helmetF'); }
  if (!back) {
    if (!c.hood) px(g, 6, y(7), 'skinF'); // ear
    px(g, 8, y(7), 'eye'); px(g, 11, y(7), 'eye'); px(g, 10, y(9), 'mouth');
  }
}

// ---------- colours, shade and ink ----------
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const LAV = hex('#8f87b5');
const shade = rgb => mix(rgb, LAV, 0.35).map(v => Math.round(v * 0.78));
function colours(c) {
  const base = { skin: c.skin, arm: c.sleeve || c.top, leg: c.pants, shoe: c.shoes, top: c.top, hair: c.hair, eye: INK, hood: c.top,
    pack: c.pack, vest: c.vest, reflect: '#dfe3e6', scarf: c.scarf, tote: c.tote, helmet: c.helmet, button: '#2b2d42', belt: '#2b2d42' };
  const out = {};
  for (const [k, v] of Object.entries(base)) if (v) out[k] = hex(v);
  // far limbs and seams sit in shadow
  for (const [k, from] of [['legF', 'leg'], ['shoeF', 'shoe'], ['armF', 'arm'], ['skinF', 'skin'], ['packF', 'pack'], ['armSeam', 'arm'], ['hoodF', 'hood'], ['scarfF', 'scarf'], ['toteStrap', 'tote'], ['helmetF', 'helmet'], ['mouth', 'skin'], ['placket', 'top'], ['hemF', 'top']]) if (out[from]) out[k] = shade(out[from]);
  return out;
}

// rgba pixels for one frame. Light from the upper left: a slot's right edge takes its shade.
export function drawFrame(c, facing, frame) {
  const mirror = facing === 'sw' || facing === 'nw', f = facing === 'sw' ? 'se' : facing === 'nw' ? 'ne' : facing;
  const g = grid(); body(g, c, f, frame);
  const col = colours(c), out = new Uint8ClampedArray(W * H * 4), ink = hex(INK);
  const at = (x, y) => (y >= 0 && y < H && x >= 0 && x < W) ? g[y][x] : null;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const s = g[y][x]; let rgb;
    if (s) {
      rgb = col[s] || ink;
      const edge = at(x + 1, y) !== s && !/F$|Seam|Strap|eye|mouth|button|reflect|placket/.test(s);
      if (edge) rgb = shade(rgb);
    } else if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => at(x + dx, y + dy))) rgb = ink; // outline
    if (!rgb) continue;
    const X = mirror ? W - 1 - x : x, i = (y * W + X) * 4;
    out.set([...rgb, 255], i);
  }
  return out;
}

// sheet: rows = characters, columns = facing × frame (4 × 3), each W × H
export function sheet(cast) {
  const cols = FACINGS.length * FRAMES.length, w = cols * W, h = cast.length * H, data = new Uint8ClampedArray(w * h * 4);
  cast.forEach((c, row) => FACINGS.forEach((fa, i) => FRAMES.forEach((fr, j) => {
    const f = drawFrame(c, fa, fr), x0 = (i * FRAMES.length + j) * W, y0 = row * H;
    for (let y = 0; y < H; y++) data.set(f.subarray(y * W * 4, (y + 1) * W * 4), ((y0 + y) * w + x0) * 4);
  })));
  return { data, width: w, height: h, cols };
}

// the first three, for review: you, a commuter, a track worker
export const SAMPLES = [
  { id: 'you', name: 'You', skin: '#c98e62', hair: '#2a1d17', top: '#f2c230', pants: '#2b2d42', shoes: '#1f1f22', hood: true, coat: true },
  { id: 'commuter', name: 'Commuter', skin: '#5e3b26', hair: '#1c1412', bun: true, top: '#b08a5a', pants: '#3a3f58', shoes: '#4a2f22', coat: true, scarf: '#c44536', tote: '#d9c7a0' },
  { id: 'worker', name: 'Track worker', skin: '#f1d2b4', hair: '#6b4a2e', top: '#3d5a80', pants: '#2f3440', shoes: '#5a3e26', vest: '#f26a1b', helmet: '#f4f1ea' },
];
