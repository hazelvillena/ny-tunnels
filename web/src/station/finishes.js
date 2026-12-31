// Wall finishes as repeating canvas textures, one bay wide. `plat` is the platform height above the wall foot.
import { contrast } from '../core/contrast.js';
import { canvasTex, P } from '../ink.js';

const PX = 32; // pixels per foot (crisp tablets at close zoom)
export const BAY = 15; // ft: one texture repeat, pilaster to pilaster (LPC LP-1096)
// glazed field tile in running bond, thin grout; `grid` {w, h} ft is the wall_tile type of the texture being drawn
let grid = null;
const tile = (g, W, H, color = '#f1eee6', line = '#d9d3c4', h = grid.h * PX, w = grid.w * PX) => {
  g.fillStyle = color; g.fillRect(0, 0, W, H);
  g.strokeStyle = line; g.lineWidth = 0.8;
  for (let y = H, r = 0; y > 0; y -= h, r++) {
    g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
    for (let x = (r % 2) * w / 2; x < W; x += w) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - h); g.stroke(); }
  }
};
const band = (g, W, y, h, color) => { g.fillStyle = color; g.fillRect(0, y, W, h); };
const text = (g, t, x, y, size, color, weight = 800, font = 'Archivo', max = undefined, edge = null) => {
  g.font = `${weight} ${size}px ${font}, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (edge) { g.strokeStyle = edge; g.lineWidth = size * 0.16; g.lineJoin = 'round'; g.strokeText(t, x, y, max); }
  g.fillStyle = color; g.fillText(t, x, y, max);
};
// Greek key (meander) running along a band
function greekKey(g, x0, x1, y, h, fg) {
  g.strokeStyle = fg; g.lineWidth = Math.max(1.5, h * 0.12);
  const s = h * 0.8;
  for (let x = x0; x < x1 - s; x += s) {
    g.beginPath(); g.moveTo(x, y + h * 0.85); g.lineTo(x, y + h * 0.15); g.lineTo(x + s * 0.8, y + h * 0.15); g.lineTo(x + s * 0.8, y + h * 0.65);
    g.lineTo(x + s * 0.35, y + h * 0.65); g.lineTo(x + s * 0.35, y + h * 0.4); g.stroke();
  }
}
// Robert Fulton's steamboat Clermont under blue faience swags (Lexington Av platforms, 1905)
function clermont(g, x, y, s) {
  g.fillStyle = '#c98a4b'; g.fillRect(x, y, s, s * 0.8);
  g.fillStyle = '#efe3c6'; g.fillRect(x + s * 0.05, y + s * 0.05, s * 0.9, s * 0.7);
  g.fillStyle = '#9cc3d5'; g.fillRect(x + s * 0.05, y + s * 0.5, s * 0.9, s * 0.25);
  g.strokeStyle = '#2b2b2b'; g.lineWidth = 1.2; g.fillStyle = '#3e4a5c';
  g.beginPath(); g.moveTo(x + s * 0.15, y + s * 0.5); g.lineTo(x + s * 0.85, y + s * 0.5); g.lineTo(x + s * 0.75, y + s * 0.6); g.lineTo(x + s * 0.25, y + s * 0.6); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#6b3a2a'; g.fillRect(x + s * 0.47, y + s * 0.2, s * 0.06, s * 0.3);
  g.beginPath(); g.arc(x + s * 0.65, y + s * 0.5, s * 0.09, Math.PI, 0); g.stroke();
  g.fillStyle = '#2f5d8a'; // swags
  for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(x + s * (0.2 + i * 0.3), y - s * 0.02, s * 0.15, 0, Math.PI); g.fill(); }
}
// "F" plaque: blue-green field, buff-yellow and blue-green Greek key frame
function fPlaque(g, x, y, s) {
  g.fillStyle = '#d8c17a'; g.fillRect(x, y, s, s);
  greekKey(g, x + 2, x + s, y + 1, s * 0.16, '#2f6f68');
  greekKey(g, x + 2, x + s, y + s * 0.83, s * 0.16, '#2f6f68');
  g.fillStyle = '#2f6f68'; g.fillRect(x + s * 0.18, y + s * 0.2, s * 0.64, s * 0.6);
  text(g, 'F', x + s / 2, y + s / 2 + 1, s * 0.48, '#bfe0d2');
}
// name tablet: white letters on blue, small floral corners
function nameTablet(g, x, y, w, h, t, field = '#2a4f86', ink = '#f6f3ea') {
  g.fillStyle = '#c9b98d'; g.fillRect(x - 3, y - 3, w + 6, h + 6);
  g.fillStyle = field; g.fillRect(x, y, w, h);
  g.fillStyle = '#d97b4a'; for (const [cx, cy] of [[x + 6, y + 6], [x + w - 6, y + 6], [x + 6, y + h - 6], [x + w - 6, y + h - 6]]) { g.beginPath(); g.arc(cx, cy, 3, 0, 7); g.fill(); }
  text(g, t, x + w / 2, y + h / 2 + 1, h * 0.46, ink, 700);
}

const FINISH = {
  // the station's own band, border and name tablet, in the colours its article gives (line.paint, library/colors.json)
  'tile_band': (g, W, H, p, name, paint) => {
    tile(g, W, H, paint.field || '#f6f1e4', paint.field ? '#00000033' : '#ddd5c2');
    const y = Math.max(6, H - p - 9.4 * PX), h = 1.05 * PX, b = 0.24 * PX;
    band(g, W, y, h, paint.border); band(g, W, y + b, h - 2 * b, paint.trim);
    if (!name) return;
    const w = 7 * PX, x = (W - w) / 2, t = y + h + 0.75 * PX;
    g.fillStyle = paint.trim; g.fillRect(x - 5, t - 5, w + 10, 1.3 * PX + 10);
    g.fillStyle = paint.tablet; g.fillRect(x, t, w, 1.3 * PX);
    text(g, name, W / 2, t + 0.65 * PX + 1, 0.68 * PX, paint.letters, 700, 'Archivo', w - 12, contrast(paint.letters, paint.tablet) < 2.5 ? '#22242c' : null); // letters near their tablet's own shade have a dark edge
  },
  // an elevated platform's metal windscreen: panels between painted posts, a rail top and bottom
  'windscreen': (g, W, H, p, name, paint) => {
    g.fillStyle = paint.windscreen; g.fillRect(0, 0, W, H);
    g.fillStyle = paint.frame; for (let x = 0; x < W; x += 5 * PX) g.fillRect(x, 0, 0.3 * PX, H);
    for (const y of [0, H - p - 3.4 * PX, H - p - 0.5 * PX]) band(g, W, y, 0.25 * PX, paint.frame);
  },
  // the wall of an open cut: plain concrete, a joint every bay, a coping along its top
  retaining: (g, W, H) => {
    g.fillStyle = P.concrete; g.fillRect(0, 0, W, H);
    g.fillStyle = '#00000026'; g.fillRect(0, 0, 0.12 * PX, H); g.fillRect(0, 1.1 * PX, W, 0.12 * PX);
  },
  // 4 5 (1905): pink marble wainscot with bronze vents, white glass tile, pink marble pilasters every 15 ft,
  // "F" plaques, Clermont faience under blue swags, white-on-blue "Fulton Street" tablets, faience cornice (Wikipedia).
  'lex-1905': (g, W, H, p, name) => {
    tile(g, W, H, '#f4f2ec', '#dcd7cc');
    const wain = H - p - 3.5 * PX;
    g.fillStyle = '#dcaea4'; g.fillRect(0, wain, W, H - wain);
    g.strokeStyle = 'rgba(150,95,88,.45)'; g.lineWidth = 1; for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(i * W / 9, wain); g.bezierCurveTo(i * W / 9 + 14, wain + 20, i * W / 9 - 6, H - 20, i * W / 9 + 10, H); g.stroke(); }
    band(g, W, wain - 3, 3, '#9c6b63');
    g.fillStyle = '#8a6a3a'; for (let x = 2 * PX; x < W; x += 4 * PX) g.fillRect(x, wain + 1.2 * PX, 1.2 * PX, 0.5 * PX); // bronze vents
    g.fillStyle = '#e6bfb6'; g.fillRect(0, 0, 1.3 * PX, wain); g.fillStyle = '#c99a91'; g.fillRect(1.3 * PX, 0, 2, wain); // pilaster
    band(g, W, H - p - 11.5 * PX, 0.5 * PX, '#cdb98a'); // faience cornice
    greekKey(g, 0, W, H - p - 11.5 * PX, 0.5 * PX, '#2f6f68');
    fPlaque(g, 2.5 * PX, H - p - 9.6 * PX, 1.6 * PX);
    clermont(g, 9.5 * PX, H - p - 10 * PX, 2.6 * PX);
    if (name) nameTablet(g, 4.6 * PX, H - p - 6.4 * PX, 6 * PX, 1.3 * PX, name);
  },
  // J Z (1931, redone 1990s): Greek key bands, "F" mosaics and full-name tablets below the trim line.
  'nassau-1931': (g, W, H, p, name) => {
    tile(g, W, H);
    const y = H - p - 9 * PX;
    band(g, W, y, 1 * PX, '#b5562c'); greekKey(g, 0, W, y, 1 * PX, '#f3e3c3');
    fPlaque(g, 1.5 * PX, H - p - 7.4 * PX, 1.4 * PX);
    if (name) nameTablet(g, 5 * PX, H - p - 7.2 * PX, 7 * PX, 1.2 * PX, name, '#b5562c');
  },
  // 2 3: the wall finish isn't published; white tile with a near-black trim line and dark tablets, as the
  // platform photo shows (marked estimated).
  'irt-1918': (g, W, H, p, name) => {
    tile(g, W, H);
    band(g, W, H - p - 8.5 * PX, 0.6 * PX, '#2e2c2a');
    if (name) nameTablet(g, 4.5 * PX, H - p - 7 * PX, 6 * PX, 1.2 * PX, name, '#2e2c2a');
  },
  // A C (1933): purple band two tiles high with black border, "FULTON" in tile below.
  'ind-1933': (g, W, H, p, name) => {
    tile(g, W, H, '#f0ede4');
    const y = H - p - 9 * PX;
    band(g, W, y - 2, 2, '#1d1b1a'); band(g, W, y, 0.5 * PX, '#6b3f8c'); band(g, W, y + 0.5 * PX, 2, '#1d1b1a');
    if (name) text(g, name, W / 2, H - p - 7.6 * PX, 0.7 * PX, '#1d1b1a', 800);
  },
  // E local at WTC: dark blue-violet tiles in 3 x 2 ft sections bordered in black (Wikipedia).
  'ind-wtc-local': (g, W, H, p, name) => {
    tile(g, W, H, '#ece9e1');
    const y = H - p - 9 * PX;
    for (let x = 0; x < W; x += 3 * PX) { g.fillStyle = '#1d1b1a'; g.fillRect(x, y, 3 * PX, 2 * PX); g.fillStyle = '#3d3a78'; g.fillRect(x + 2, y + 2, 3 * PX - 4, 2 * PX - 4); }
  },
  // 1 at WTC Cortlandt: white marble with embossed text, CHORUS by Ann Hamilton (2018).
  // The station name runs in white on a black band at eye level, over the embossed marble (MTA photo, 2018).
  'wtc-chorus': (g, W, H, p, name) => {
    g.fillStyle = '#f2f1ed'; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(120,118,110,.22)';
    for (let y = 1.2 * PX, r = 0; y < H - PX; y += 0.42 * PX, r++) for (let x = (r % 3) * 6 + 4; x < W - 10; x += 9 + ((x * 7 + r * 13) % 11)) g.fillRect(x, y, 5 + ((x + r) % 7), 2);
    if (name) { g.fillStyle = '#1b1b1b'; g.fillRect(2 * PX, H - p - 7.6 * PX, 11 * PX, 1.3 * PX); text(g, name, 7.5 * PX, H - p - 6.95 * PX, 0.8 * PX, '#f4f4f2', 600, 'Helvetica'); }
  },
  // A C at Chambers St: Concord Violet band bordered in black, "CHAMBERS" in white on black below (Wikipedia).
  'ind-chambers': (g, W, H, p, name) => {
    tile(g, W, H, '#f0ede4');
    const y = H - p - 9 * PX;
    band(g, W, y - 2, 2, '#1d1b1a'); band(g, W, y, 0.5 * PX, '#5b4a8a'); band(g, W, y + 0.5 * PX, 2, '#1d1b1a');
    g.fillStyle = '#1d1b1a'; g.fillRect(4 * PX, H - p - 8.1 * PX, 7 * PX, 1 * PX);
    if (name) text(g, name, W / 2, H - p - 7.6 * PX, 0.62 * PX, '#f6f3ea', 800);
  },
  // 2 3 at Park Place: blue I-beam columns with gold trim and "P" tablets (Wikipedia).
  'irt-park-place': (g, W, H, p, name) => {
    tile(g, W, H);
    band(g, W, H - p - 8.5 * PX, 0.5 * PX, '#c9a227');
    g.fillStyle = '#c9a227'; g.fillRect(2.5 * PX, H - p - 7.6 * PX, 1.4 * PX, 1.4 * PX);
    g.fillStyle = '#2a4f86'; g.fillRect(2.5 * PX + 3, H - p - 7.6 * PX + 3, 1.4 * PX - 6, 1.4 * PX - 6);
    text(g, 'P', 3.2 * PX, H - p - 6.9 * PX + 1, 0.8 * PX, '#f3e3a6');
    if (name) nameTablet(g, 6 * PX, H - p - 7.4 * PX, 6 * PX, 1.2 * PX, name, '#2a4f86');
  },
  // R W at Cortlandt St: white tile and mosaic name tablets, cream letters on maroon in a gold frame (platform photo).
  'bmt-plain': (g, W, H, p, name) => {
    tile(g, W, H, '#f1eee6', '#d9d3c4');
    if (name) { g.fillStyle = '#b8954a'; g.fillRect(4 * PX - 4, H - p - 9 * PX - 4, 7 * PX + 8, 1.8 * PX + 8); nameTablet(g, 4 * PX, H - p - 9 * PX, 7 * PX, 1.8 * PX, name.toUpperCase(), '#6e2f28', '#efe3c6'); }
  },
  'fulton-center': (g, W, H) => {
    g.fillStyle = '#e8e7e2'; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#c9c6bd'; g.lineWidth = 1.2;
    for (let x = 0; x <= W; x += 5 * PX) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    for (let y = H; y > 0; y -= 2.5 * PX) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  },
  concrete: (g, W, H) => { g.fillStyle = P.concrete; g.fillRect(0, 0, W, H); },
};

const cache = new Map();
// name: the station name the finish lettering shows (from the layout), never a constant of the finish
// tileDims: the finish's field tile {w, h} ft, or null for finishes without tile
// paint: the line's colours, {trim, border, tablet, letters, ...} or {windscreen, frame, ...}
export function finishTexture(id, tileDims, heightFt, platFt = 0, name = '', paint = {}) {
  const key = `${id}|${tileDims ? `${tileDims.w}x${tileDims.h}` : '-'}|${heightFt.toFixed(1)}|${platFt.toFixed(1)}|${name}|${Object.values(paint)}`;
  if (!cache.has(key)) {
    const draw = FINISH[id];
    if (!draw) throw new Error(`no drawing for wall finish "${id}" in finishes.js`);
    grid = tileDims;
    cache.set(key, canvasTex(BAY * PX, Math.max(8, Math.round(heightFt * PX)), (g, W, H) => draw(g, W, H, platFt * PX, name, paint)));
  }
  return cache.get(key);
}

export const TIES = canvasTex(64, 64, (g, W, H) => {
  g.fillStyle = '#6a655e'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#7b5a42'; for (let y = 4; y < H; y += 21) g.fillRect(6, y, W - 12, 8);
});
