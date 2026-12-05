// Wall finishes as repeating canvas textures, one 15 ft bay wide. `plat` is the platform height above the wall foot.
import { canvasTex, P } from '../ink.js';

const PX = 12; // pixels per foot
const tile = (g, W, H, color = P.tile, line = P.tileLine, s = 0.5 * PX) => {
  g.fillStyle = color; g.fillRect(0, 0, W, H);
  g.strokeStyle = line; g.lineWidth = 1;
  for (let y = H; y > 0; y -= s) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  for (let y = H, r = 0; y > 0; y -= s, r++) for (let x = (r % 2) * s; x < W; x += s * 2) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - s); g.stroke(); }
};
const tablet = (g, x, y, w, h, text, frame, fill = P.cap, ink = frame) => {
  g.fillStyle = frame; g.fillRect(x, y, w, h);
  g.fillStyle = fill; g.fillRect(x + 4, y + 4, w - 8, h - 8);
  g.fillStyle = ink; g.font = `800 ${h * 0.5}px Archivo, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, x + w / 2, y + h / 2 + 1);
};
const band = (g, W, y, h, color) => { g.fillStyle = color; g.fillRect(0, y, W, h); };

// Robert Fulton's steamboat Clermont, simplified from the 1905 faience plaques.
function clermont(g, x, y, s) {
  g.fillStyle = '#c96f3b'; g.fillRect(x, y, s, s);
  g.fillStyle = '#e8d9b5'; g.fillRect(x + 3, y + 3, s - 6, s - 6);
  g.strokeStyle = P.ink; g.lineWidth = 1.5; g.fillStyle = '#3d5a80';
  g.beginPath(); g.moveTo(x + s * 0.18, y + s * 0.62); g.lineTo(x + s * 0.82, y + s * 0.62); g.lineTo(x + s * 0.72, y + s * 0.74); g.lineTo(x + s * 0.28, y + s * 0.74); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#7a3b2e'; g.fillRect(x + s * 0.46, y + s * 0.3, s * 0.08, s * 0.32);
  g.beginPath(); g.arc(x + s * 0.66, y + s * 0.6, s * 0.09, Math.PI, 0); g.stroke();
}

const FINISH = {
  // Pink marble wainscot, white glass tile, blue-green "F" plaques, Clermont faience (Wikipedia).
  'lex-1905': (g, W, H, p) => {
    tile(g, W, H);
    g.fillStyle = '#d8aaa1'; g.fillRect(0, H - p - 3.5 * PX, W, 3.5 * PX + p);
    g.strokeStyle = '#b98a80'; g.lineWidth = 1; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(i * W / 5, H - p - 3.5 * PX); g.lineTo(i * W / 5 + 20, H); g.stroke(); }
    g.fillStyle = '#e7c6bd'; g.fillRect(0, 0, 1.2 * PX, H - p);
    band(g, W, H - p - 3.6 * PX, 3, '#9c6b63');
    g.fillStyle = '#2f6f68'; g.fillRect(-0.1 * PX, H - p - 9.5 * PX, 1.4 * PX, 1.4 * PX);
    g.fillStyle = '#7fb7a4'; g.font = `800 ${PX}px Archivo`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('F', 0.6 * PX, H - p - 8.8 * PX);
    clermont(g, 6 * PX, H - p - 11 * PX, 3 * PX);
    tablet(g, 4.5 * PX, H - p - 6.5 * PX, 6 * PX, 1.4 * PX, 'FULTON ST', '#24564f', P.cap, '#24564f');
  },
  // Nassau St (1931): tile bands with Greek key, "F" mosaics.
  'nassau-1931': (g, W, H, p) => {
    tile(g, W, H);
    band(g, W, H - p - 9 * PX, 1.2 * PX, '#b5562c');
    g.strokeStyle = P.cap; g.lineWidth = 2;
    for (let x = 0; x < W; x += PX) { const y = H - p - 9 * PX + 3; g.strokeRect(x + 2, y, PX - 6, PX * 1.2 - 8); }
    tablet(g, 5 * PX, H - p - 7 * PX, 5 * PX, 1.6 * PX, 'F', '#b5562c', '#f3e3c3');
  },
  // 2 3 at William St: details not published; plain tile with red band, marked estimated.
  'irt-1918': (g, W, H, p) => {
    tile(g, W, H);
    band(g, W, H - p - 8.5 * PX, 0.8 * PX, '#a63a2c');
    tablet(g, 4.5 * PX, H - p - 7 * PX, 6 * PX, 1.4 * PX, 'FULTON ST', '#a63a2c');
  },
  // IND (1933): purple band two tiles high, "FULTON" in tile below it.
  'ind-1933': (g, W, H, p) => {
    tile(g, W, H);
    band(g, W, H - p - 9 * PX, PX, '#6b3f8c');
    band(g, W, H - p - 9 * PX - 2, 2, P.ink); band(g, W, H - p - 8 * PX, 2, P.ink);
    g.fillStyle = P.ink; g.font = `800 ${0.9 * PX}px Archivo`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('FULTON', W / 2, H - p - 7.2 * PX);
  },
  'bmt-plain': (g, W, H, p) => { tile(g, W, H, '#e9e6de', '#cfcabe', PX); band(g, W, H - p - 8 * PX, 0.6 * PX, '#c9a227'); },
  'fulton-center': (g, W, H) => {
    g.fillStyle = '#e4e2dc'; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#c4c0b6'; g.lineWidth = 1.5;
    for (let x = 0; x <= W; x += 5 * PX) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    for (let y = H; y > 0; y -= 2.5 * PX) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  },
  concrete: (g, W, H) => { g.fillStyle = P.concrete; g.fillRect(0, 0, W, H); },
};

const cache = new Map();
export function finishTexture(id, heightFt, platFt = 0) {
  const key = `${id}|${heightFt.toFixed(1)}|${platFt.toFixed(1)}`;
  if (!cache.has(key)) {
    const draw = FINISH[id] || FINISH.concrete;
    cache.set(key, canvasTex(15 * PX, Math.max(8, Math.round(heightFt * PX)), (g, W, H) => draw(g, W, H, platFt * PX)));
  }
  return cache.get(key);
}

export const TIES = canvasTex(64, 64, (g, W, H) => {
  g.fillStyle = '#6a655e'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#7b5a42'; for (let y = 4; y < H; y += 21) g.fillRect(6, y, W - 12, 8);
});
