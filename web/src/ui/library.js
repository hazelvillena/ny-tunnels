// Train library: every car class in service, drawn to one scale, in a modal (ui/modal.js).
import * as THREE from 'three';
import { DARK_TEXT } from '../theme.js';
import { esc } from '../core/html.js';
import { P, L, Kit, lineMats } from '../ink.js';
import { CARS, DIV, TRAIN_SOURCES } from '../trains.js';
import { modal } from './modal.js';

// built on first open: rendering every car takes a moment
export function createLibrary(el, links) {
  const m = modal(el); let built = false;
  return { open() { if (!built) { build(el, links, m.close); built = true; } m.open(); }, close: m.close };
}

function carModel(spec, color) {
  const g = new THREE.Group(); const k = new Kit(g);
  const { w, h } = DIV[spec.div]; const len = spec.len;
  const x0 = -len / 2, x1 = len / 2, z0 = -w / 2, z1 = w / 2, y0 = 1.2, y1 = y0 + h - 1.4;
  k.B(x0 + 3, x1 - 3, 0, y0, z0 + 1, z1 - 1, '#3c3c3c', { line: L.THIN });
  k.B(x0, x1, y0, y1, z0, z1, P.steel, { faces: { py: P.steelDark }, line: L.INK });
  if (spec.gangway) k.B(x1, x1 + 1.6, y0 + 0.6, y1 - 0.6, z0 + 0.6, z1 - 0.6, '#2b2d42', { line: L.THIN });
  const dw = spec.wide ? 4.8 : 4.2;
  for (let i = 0; i < spec.doors; i++) {
    const dx = x0 + len * (i + 0.5) / spec.doors;
    k.B(dx - dw / 2, dx + dw / 2, y0 + 0.5, y0 + 6.6, z1, z1 + 0.06, '#c4c9cc', { line: L.THIN, flat: true });
    k.B(dx - dw / 2 + 0.4, dx + dw / 2 - 0.4, y0 + 3.9, y0 + 6.0, z1 + 0.06, z1 + 0.1, P.glass, { outline: false, flat: true });
    if (i < spec.doors - 1) { const wx = x0 + len * (i + 1) / spec.doors; k.B(wx - 3.4, wx + 3.4, y0 + 4, y0 + 7, z1, z1 + 0.08, P.glass, { line: L.THIN, flat: true }); }
  }
  k.B(x0, x1, y0 + 8.1, y0 + 8.6, z1, z1 + 0.06, color, { outline: false, flat: true });
  k.B(x1 - 0.06, x1, y0 + 3.6, y0 + 6.8, z0 + 0.8, z1 - 0.8, P.glass, { line: L.THIN, flat: true });
  for (const x of [x0 + 8, x1 - 16]) k.B(x, x + 8, y1, y1 + 0.8, z0 + 1.6, z1 - 1.6, P.steelDark, { line: L.THIN });
  return g;
}
function build(lib, { colorFor, srcLinks }, close) {
  const r2 = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  const W = 680, H = 300; r2.setSize(W, H); r2.setPixelRatio(1);
  const sc = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-48, 48, 48 * H / W, -48 * H / W, -500, 500);
  cam.position.set(1, 0.7, 1.15).normalize().multiplyScalar(100); cam.lookAt(0, 6, 0);
  const saved = lineMats.map(m => m.resolution.clone());
  for (const m of lineMats) m.resolution.set(W, H);
  const cards = CARS.map(spec => {
    const lines = [...(spec.lines.verified || []), ...(spec.lines.typical || [])];
    const g = carModel(spec, colorFor(lines[0] || 'S'));
    sc.add(g); r2.render(sc, cam); const url = r2.domElement.toDataURL('image/png'); sc.remove(g);
    const chip = (n, v) => `<span class="chip${v ? '' : ' todo'}${DARK_TEXT.has(n) ? ' dark' : ''}" style="background:${esc(colorFor(n))}" title="${v ? 'verified on a cited page' : 'typical assignment, to verify'}">${esc(n)}</span>`;
    const { w } = DIV[spec.div];
    return `<article class="car"><img src="${url}" alt="${esc(spec.id)} car drawn to scale"><div class="bd">
      <h3>${esc(spec.id)}</h3>
      <div>${(spec.lines.verified || []).map(n => chip(n, true)).join('')}${(spec.lines.typical || []).map(n => chip(n, false)).join('')}</div>
      <dl><dt>Division</dt><dd>${spec.div === 'A' ? 'A (numbered lines, narrower cars)' : 'B (lettered lines, wider cars)'}</dd>
      <dt>Size</dt><dd>${spec.len} ft long, ${w === 10 ? '10 ft' : '8 ft 9 in'} wide</dd>
      <dt>Builder</dt><dd>${esc(spec.builder)}</dd><dt>Built</dt><dd>${esc(spec.years)}</dd>
      <dt>In service</dt><dd>${spec.count.toLocaleString()} cars</dd></dl>
      ${spec.note ? `<div>${esc(spec.note)}</div>` : ''}</div></article>`;
  });
  lineMats.forEach((m, i) => m.resolution.copy(saved[i]));
  r2.dispose();
  lib.innerHTML = `<button class="x" aria-label="Close library">×</button>
    <h2>Every train running under New York</h2>
    <p class="sub">The ${CARS.length} car classes in active service, all drawn at the same scale so you can compare them. Solid bullets are line assignments confirmed on a cited page. Dashed bullets are typical assignments still to verify, since they change often.</p>
    <div class="grid">${cards.join('')}</div>
    <p class="foot">Sources: ${srcLinks(TRAIN_SOURCES)}. Car bodies are drawn simplified from published dimensions, not traced from drawings.</p>`;
  lib.querySelector('.x').addEventListener('click', close);
}
