// An illustration as a print: the drawing on a sheet of the app's paper, with its name, its lines and what it shows.
import { DARK_TEXT } from '../theme.js';

const PAD = 90, FOOT = 250, BULLET = 58; // px round a 1600 px drawing
const font = (weight, px, narrow = false) => `${weight} ${px}px ${narrow ? '"Archivo Narrow", ' : ''}Archivo, sans-serif`;

export async function print(src, { name, routes, shows }, colorFor) {
  const img = new Image(); img.src = src;
  await Promise.all([img.decode(), document.fonts.load(font(800, 64)), document.fonts.load(font(500, 34, true))]);
  const css = getComputedStyle(document.documentElement), ink = css.getPropertyValue('--ink'), k = document.createElement('canvas'), g = k.getContext('2d');
  k.width = img.width + 2 * PAD; k.height = img.height + PAD + FOOT;
  g.fillStyle = css.getPropertyValue('--surface'); g.fillRect(0, 0, k.width, k.height);
  g.drawImage(img, PAD, PAD);
  const y = PAD + img.height + 104;
  g.fillStyle = ink; g.textBaseline = 'alphabetic';
  const room = img.width - routes.length * (BULLET + 10) - 40; let px = 64;
  do g.font = font(800, px); while (g.measureText(name).width > room && (px -= 4) > 28);
  g.fillText(name, PAD, y);
  g.font = font(500, 34, true); g.fillStyle = css.getPropertyValue('--quiet'); g.fillText(shows, PAD, y + 58);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = font(800, 32);
  routes.forEach((r, i) => {
    const x = PAD + img.width - BULLET / 2 - (routes.length - 1 - i) * (BULLET + 10);
    g.beginPath(); g.arc(x, y - 20, BULLET / 2, 0, 7); g.fillStyle = colorFor(r); g.fill();
    g.fillStyle = DARK_TEXT.has(r) ? ink : '#fff'; g.fillText(r, x, y - 18);
  });
  return k;
}
