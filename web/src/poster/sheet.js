// The poster's sheet: every mark on it that is not the drawing itself, as one SVG in the sheet's own units (layout.js),
// so type and lines stay sharp at any size. All weights, sizes and colours are here, once.
import { SHEET, wedgeOf } from './layout.js';

export const PEN = { ink: '#18181a', quiet: '#6c6c6e', paper: '#ededeb', cut: '#fbfaf6', red: '#e0362c', cross: '#1f2550', ring: 2, lead: 0.7, wedge: 0.6, tint: 0.1, shade: 0.13, guide: 0.9, dash: '4.2 3.2', hair: 0.45 };
export const TYPE = { title: 74, line: 66, name: 15, note: 10.2, small: 8.4, bullet: 9, label: 14 };
const PERIOD = PEN.dash.split(' ').reduce((s, x) => s + +x, 0);
const CROSS = { step: 20, arm: 2.3, w: 0.45, o: 0.34 }; // the app's drafting paper (render/noise.js), at the sheet's scale
// how wide words are, from the fonts themselves: `glyphs` { 'n700': { a: em, ... } }, measured where the sheet is laid out (tools/poster.mjs). Without it, a guess
let glyphs = {}; export const setGlyphs = g => { glyphs = g; };
export const widthOf = (s, size, { n = false, w = 500 } = {}) => { const g = glyphs[`${n ? 'n' : 'a'}${w}`]; return [...String(s)].reduce((t, c) => t + (g?.[c] ?? (n ? 0.46 : 0.58)), 0) * size; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let said = []; // where words went on the sheet being drawn: no cross runs through them
const text = (x, y, s, size, { w = 500, fill = PEN.ink, a = 'start', n = false, gap = 0 } = {}) => { const l = widthOf(s, size, { n, w }), x0 = x - (a === 'middle' ? l / 2 : a === 'end' ? l : 0); said.push([x0, y - size * 0.8, x0 + l, y + size * 0.25]); return `<text x="${x}" y="${y}" font-size="${size}" font-weight="${w}" fill="${fill}" text-anchor="${a}"${gap ? ` letter-spacing="${gap}"` : ''} font-family="${n ? 'Archivo Narrow' : 'Archivo'}">${esc(s)}</text>`; };
// words in lines no wider than `max`, as few as they need and as even as they can be: no word is left on a line alone
export const wrap = (s, max, size) => {
  const words = String(s || '').split(' ').filter(Boolean), at = m => { const out = []; for (const w of words) if (out.length && widthOf(`${out.at(-1)} ${w}`, size, { n: true }) <= m) out[out.length - 1] += ` ${w}`; else out.push(w); return out; };
  const n = at(max).length; let m = max; while (m > max * 0.5 && at(m - 4).length === n) m -= 4; return at(m);
};
const bullets = (x, y, lines, r) => lines.map((l, i) => `<circle cx="${x + r + i * (2 * r + 3)}" cy="${y}" r="${r}" fill="${l.color}"/>${text(x + r + i * (2 * r + 3), y + r * 0.5, l.id, r * 1.4, { w: 700, a: 'middle', fill: l.dark ? PEN.ink : '#fff' })}`).join('');
const across = (n, r) => n * (2 * r + 3);

export const CAPTION = 150, TITLES = { wide: { w: 500, h: 236, dx: 312, dy: 0 }, tall: { w: 290, h: 456, dx: 0, dy: 222 } };
// a lens wears its name in a box over its lower edge, its lines beside it, as on the city map; the note goes under
const labelOf = b => ({ w: widthOf(b.name, TYPE.label, { n: true, w: 700 }) + 16 + across(b.lines?.length || 0, 7.5), h: TYPE.label + 9 });
export const captionOf = b => ({ label: labelOf(b).w, w: Math.max(CAPTION, labelOf(b).w), h: labelOf(b).h / 2 + 4 + wrap(b.note, CAPTION, TYPE.note).length * TYPE.note * 1.25 });
// a name's box; `row`, its first line, where its leader starts: [left, right, middle] from the box's centre; `under`, the bottom of the words, and how far right they run
export const tagOf = t => {
  const dots = t.lines?.length ? across(t.lines.length, TYPE.bullet) + 4 : 0, notes = t.notes.map(n => widthOf(n, TYPE.note, { n: true })), first = t.name ? dots + widthOf(t.name, TYPE.name, { w: 700 }) : notes[0], more = t.more || [], w = Math.max(first, ...more.map(m => across(m.lines.length, TYPE.bullet) + 4 + widthOf(m.name, TYPE.name, { w: 700 })), ...notes) + 6, h = (t.name ? TYPE.name * 1.3 : 0) + more.length * TYPE.name * 1.5 + t.notes.length * TYPE.note * 1.25 + 4;
  return { w, h, row: [3 - w / 2, 3 - w / 2 + first, (t.name ? TYPE.name * 0.64 : TYPE.note * 0.85) - h / 2] };
};
export const tickOf = perUnit => [10, 25, 50, 100, 200].find(f => f / perUnit > 55) || 400;

const spot = ([x, y], r = 3) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${PEN.red}" stroke="${PEN.cut}" stroke-width=".8"/>`;
const wedge = ({ x, y, r, line: [, q] }) => { const [a, b] = wedgeOf([x, y], r, q); return `<path d="M${a}L${q}L${b}Z" fill="${PEN.ink}" fill-opacity="${PEN.tint}"/><path d="M${a}L${q}L${b}" fill="none" stroke="${PEN.ink}" stroke-width="${PEN.wedge}" stroke-linejoin="round"/>${spot(q)}`; };
const leader = ({ line: [p, q], knee }) => `<path d="M${p}${knee ? `L${knee}` : ''}L${q}" stroke-linejoin="round" stroke="${PEN.ink}" stroke-width="${PEN.lead}" fill="none"/>${spot(q)}`;

// `layers`: lowest floor first, [{ img, guides: [{ a, b }] }]; `bubbles`, `tags`: what is said, with `put` from layout.js place();
// `title`: { rows, lines, facts, depths: [{ name, z, color }], small }; `per`: ft to a unit
export function sheetSvg({ layers, bubbles, tags, title, at, per, shape = 'wide', fonts = '' }) {
  const { w, h } = SHEET, c = CROSS, out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="100%" height="100%"><defs><style>${fonts}</style></defs>`);
  out.push(`<rect width="${w}" height="${h}" fill="${PEN.paper}"/>`, ''); const paper = out.length - 1; said = [];
  for (const l of layers) out.push(l.img ? `<image href="${l.img}" width="${w}" height="${h}"/>` : '', ...l.guides.map(g => `<path d="M${g.a}L${g.b}" stroke="${PEN.red}" stroke-width="${PEN.guide}" stroke-dasharray="${PEN.dash}" stroke-dashoffset="${(-g.a[1] % PERIOD).toFixed(2)}" fill="none"/>`)); // dashes keep step down the whole sheet, so two on one line never fill each other in
  for (const b of bubbles) if (b.put.line) out.push(wedge(b.put));
  for (const b of bubbles) {
    const { x, y, r } = b.put, id = `c-${b.id}`, l = labelOf(b), top = y + r - l.h / 2, dots = across(b.lines?.length || 0, 7.5);
    out.push(`<circle cx="${x + 2.5}" cy="${y + 4}" r="${r + 0.5}" fill="${PEN.ink}" opacity="${PEN.shade}"/><clipPath id="${id}"><circle cx="${x}" cy="${y}" r="${r}"/></clipPath><circle cx="${x}" cy="${y}" r="${r}" fill="${PEN.cut}"/><image href="${b.img}" x="${x - r}" y="${y - r}" width="${2 * r}" height="${2 * r}" clip-path="url(#${id})"/><circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${PEN.ink}" stroke-width="${PEN.ring}"/>`);
    out.push(`<rect x="${x - l.w / 2}" y="${top}" width="${l.w}" height="${l.h}" fill="${PEN.cut}" stroke="${PEN.ink}" stroke-width="1.2"/>`, bullets(x - l.w / 2 + 6, top + l.h / 2, b.lines || [], 7.5), text(x + dots / 2, top + l.h / 2 + TYPE.label * 0.34, b.name, TYPE.label, { w: 700, n: true, a: 'middle' }));
    out.push(...wrap(b.note, CAPTION, TYPE.note).map((s, i) => text(x, y + r + l.h / 2 + 4 + TYPE.note * (0.85 + i * 1.25), s, TYPE.note, { n: true, a: 'middle', fill: PEN.quiet })));
  }
  for (const t of tags) {
    const s = tagOf(t), x = t.put.x - s.w / 2 + 3; let y = t.put.y - s.h / 2; if (t.put.line) out.push(leader(t.put));
    if (t.name) { y += TYPE.name; const l = t.lines?.length ? across(t.lines.length, TYPE.bullet) + 4 : 0; if (l) out.push(bullets(x, y - TYPE.bullet * 0.6, t.lines, TYPE.bullet)); out.push(text(x + l, y, t.name, TYPE.name, { w: 700 })); for (const m of t.more || []) { y += TYPE.name * 1.5; out.push(bullets(x, y - TYPE.bullet * 0.6, m.lines, TYPE.bullet), text(x + across(m.lines.length, TYPE.bullet) + 4, y, m.name, TYPE.name, { w: 700 })); } y += 3; }
    for (const n of t.notes) out.push(text(x, y += TYPE.note * 1.2, n, TYPE.note, { n: true, fill: PEN.quiet }));
  }
  const T = TITLES[shape], x = at.x - T.w / 2, y = at.y - T.h / 2, d = x + T.dx, e = y + T.dy, size = Math.min(TYPE.title, 270 / (Math.max(...title.rows.map(r => r.length)) * 0.7));
  let v = y + size * 0.8; title.rows.forEach((r, i) => out.push(text(x - 3, v + i * size * 0.88, r.toUpperCase(), size, { w: 800, gap: -size * 0.02 }))); v += (title.rows.length - 1) * size * 0.88;
  out.push(bullets(x, v += 27, title.lines, 12)); v += 30;
  for (const f of title.facts) { out.push(text(x, v, f, 12, { w: 600 })); v += 15; }
  for (const s of title.small.flatMap(s => wrap(s, 262, TYPE.small))) { out.push(text(x, v + 1, s, TYPE.small, { n: true, fill: PEN.quiet })); v += TYPE.small * 1.25; }
  // where the floors really lie, to one scale, beside the drawing that parts them
  const zs = title.depths.map(f => f.z), top = Math.max(...zs), k = 150 / (top - Math.min(...zs) || 1); let last = -1e9;
  out.push(text(d, e + 10, 'How deep each floor really is', 10.5, { w: 700 }));
  for (const f of title.depths) { const at = e + 30 + (top - f.z) * k, ty = last = Math.max(at + 3, last + 11); out.push(`<path d="M${d} ${at}h46" stroke="${f.color || PEN.ink}" stroke-width="${f.color ? 4 : 1.4}"/><path d="M${d + 48} ${at}L${d + 56} ${ty - 3}" stroke="${PEN.ink}" stroke-width="${PEN.hair}"/>`, text(d + 59, ty, f.name, TYPE.small + 0.6, { n: true }), f.z ? text(d + 176, ty, `${Math.round(Math.abs(f.z))} ft`, TYPE.small + 0.6, { n: true, w: 700, a: 'end' }) : ''); }
  const ft = tickOf(per), L = ft / per; out.push(`<path d="M${d} ${e + 218}v5h${L}v-5M${d + L / 2} ${e + 220}v3" stroke="${PEN.ink}" stroke-width="1" fill="none"/>`, text(d + L + 6, e + 224, `${ft} ft, left to right`, TYPE.small + 0.6, { n: true }));
  if (title.north) { const [i, j] = title.north, X = Math.max(d + 162, d + L + 6 + widthOf(`${ft} ft, left to right`, TYPE.small + 0.6, { n: true }) + 22), Y = e + 218, R = 9; out.push(`<circle cx="${X}" cy="${Y}" r="${R}" fill="none" stroke="${PEN.ink}" stroke-width="${PEN.lead}"/><path d="M${X - i * R} ${Y - j * R}L${X + i * R} ${Y + j * R}" stroke="${PEN.ink}" stroke-width="${PEN.lead}"/><path d="M${X + i * R} ${Y + j * R}L${X - j * 3.4} ${Y + i * 3.4}L${X + j * 3.4} ${Y - i * 3.4}Z" fill="${PEN.ink}"/>`, text(X + i * (R + 6), Y + j * (R + 6) + 3, 'N', TYPE.small + 0.6, { n: true, w: 700, a: 'middle' })); }
  const free = (x, y) => !said.some(b => x > b[0] - c.arm - 2 && x < b[2] + c.arm + 2 && y > b[1] - c.arm - 1 && y < b[3] + c.arm + 1); let d0 = ''; for (let y = c.step / 2; y < h; y += c.step) for (let x = c.step / 2; x < w; x += c.step) if (free(x, y)) d0 += `M${x - c.arm} ${y}h${2 * c.arm}M${x} ${y - c.arm}v${2 * c.arm}`;
  out[paper] = `<path d="${d0}" stroke="${PEN.cross}" stroke-width="${c.w}" opacity="${c.o}"/>`;
  return out.join('') + '</svg>';
}
