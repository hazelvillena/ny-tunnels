// The whole network as a survey sheet: coast, grid, every route and stop, and a mark on each stop that grows with what we
// have on record about it. Three layers to lay on or lift off; a spectrum from nothing to everything.
import { esc } from '../core/html.js';
import { modal } from './modal.js';
import { depthOf } from '../data/depth.js';
import { placesOf } from '../data/find.js';
// x east, y north, ft (system.json). Drag to pan, wheel or pinch to zoom, tap a stop for its status.
const NS = 'http://www.w3.org/2000/svg';

const MILE = 5280, GRID = 4 * MILE; // ft: a square of the survey grid
// what a stop can have on record (pipeline/build_record.py), each a layer to lay on or lift off
const LAYERS = [['layout', 'Layout', 'Platforms and tracks'], ['colours', 'Colors', 'Seen in a photo'], ['depth', 'Depth', 'Published, or from MTA records']];
const MARK = ['<circle class="o" r="1.6"/>', '<circle class="o" r="2.6"/>', '<circle class="b" r="3"/>', '<path class="x" d="M-13 0H13M0-13V13"/><circle class="t" r="6.5"/><circle class="b" r="2.4"/>']; // from nothing to all of it

export function buildNetwork(el, data, { mapped, complexes, colorFor, onOpen }) {
  const places = placesOf(complexes), st = data.stations, on = new Set(LAYERS.map(l => l[0]));
  const box = (list, pad) => { const xs = list.map(s => s.x), ys = list.map(s => -s.y), x = Math.min(...xs) - pad, y = Math.min(...ys) - pad; return [x, y, Math.max(...xs) + pad - x, Math.max(...ys) + pad - y]; };
  const full = box(st, 9000), core = box(st.filter(s => s.division !== 'SIR'), 5000); // a tall screen opens without Staten Island: the rest fills it
  const path = pts => 'M' + pts.map(p => `${p[0]} ${-p[1]}`).join('L');

  el.innerHTML = `<button class="x" aria-label="Close network">×</button>
    <svg role="img" aria-label="Plan of every subway route and stop in New York"><defs><pattern id="net-dots" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="1.75" cy="1.75" r=".95"/><circle cx="5.25" cy="5.25" r=".95"/></pattern></defs>
      <rect class="sea" fill="url(#net-dots)"/><g class="shore"></g><g class="land"></g><g class="grid"></g><g class="routes"></g><g class="stops"></g><g class="names"></g></svg>
    <header class="panel"><h2>The whole network</h2><p class="sub">${data.routes.length} routes, ${st.length} stops, ${places.length} places drawn inside. The more we have on record, the stronger the mark.</p>
      <div class="layers" role="group" aria-label="What is on record">${LAYERS.map(([k, name, what]) => `<button data-layer="${k}" aria-pressed="true"><b>${name}</b><small>${what}</small><em></em><i></i></button>`).join('')}</div>
      <div class="spectrum" role="group" aria-label="How much is on record">${MARK.map((m, n) => `<button data-n="${n}" aria-pressed="false" title="Only these"><svg viewBox="-14 -14 28 28" width="28" height="28">${m}</svg><em></em></button>`).join('')}<small>Nothing yet</small><small>All on record</small></div></header>
    <div class="zoom row"><button data-z="0.6" aria-label="Zoom in">+</button><button data-z="1.6" aria-label="Zoom out">−</button><button data-z="0" aria-label="Everything">⤢</button></div>
    <div class="pop panel" hidden></div>`;
  const svg = el.querySelector('svg'), pop = el.querySelector('.pop'), head = el.querySelector('header');
  const g = c => svg.querySelector('.' + c);
  const add = (parent, tag, attrs) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); parent.appendChild(n); return n; };

  const coast = data.land.map(r => path(r.pts) + 'Z').join('');
  for (const c of ['w3', 'p3', 'w2', 'p2']) add(g('shore'), 'path', { d: coast, class: c }); // waterlines, as a chart draws them
  add(g('land'), 'path', { d: coast });
  const [gx, gy] = [full[0], full[1]].map(v => Math.floor(v / GRID) - 6);
  for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) add(g('grid'), 'path', { d: 'M-5 0H5M0-5V5', style: `transform:translate(${(gx + i) * GRID}px,${(gy + j) * GRID}px) scale(var(--k))` });
  for (const c of ['case', 'line']) for (const r of data.routes) for (const l of r.lines) add(g('routes'), 'path', { d: path(l), class: c, ...(c === 'line' && { stroke: r.color }) });
  const marks = new Map(st.map(s => [s.id, add(g('stops'), 'g', { 'data-id': s.id, style: `transform:translate(${s.x}px,${-s.y}px) scale(var(--k))` })]));
  // one name a place, not one a platform
  const labels = [], named = new Set();
  for (const s of st) { const key = s.complex + s.name; if (named.has(key)) continue; named.add(key); labels.push({ s, x: s.x, y: s.y, t: s.name, el: add(g('names'), 'text', { x: s.x, y: -s.y }) }); }
  for (const l of labels) l.el.textContent = l.t;

  // how much of what is laid on each stop has; `only` keeps one step of the spectrum
  let has = null, only = null; const score = new Map();
  function rate() {
    const n = [0, 0, 0, 0], top = on.size;
    for (const s of st) {
      const k = has ? [...on].filter(l => has[l].has(s.id)).length : 0; n[k]++;
      const m = k === top && top > 1 ? 3 : k; // everything asked for: the crosshairs, whichever layers are on
      score.set(s.id, m); const e = marks.get(s.id); if (e.dataset.m !== String(m)) { e.dataset.m = m; e.innerHTML = MARK[m]; }
      e.classList.toggle('off', only !== null && only !== m);
    }
    const c = [0, 0, 0, 0]; for (const m of score.values()) c[m]++;
    [...marks].sort((a, b) => score.get(a[0]) - score.get(b[0])).forEach(([, e]) => g('stops').append(e)); // the strongest on top
    labels.sort((a, b) => score.get(b.s.id) - score.get(a.s.id));
    for (const b of el.querySelectorAll('[data-layer]')) { const k = b.dataset.layer, v = has ? has[k].size : 0; b.setAttribute('aria-pressed', String(on.has(k))); b.querySelector('em').textContent = v; b.style.setProperty('--share', v / st.length); }
    for (const b of el.querySelectorAll('[data-n]')) { const k = +b.dataset.n; b.setAttribute('aria-pressed', String(only === k)); b.querySelector('em').textContent = c[k]; b.disabled = !c[k]; b.style.setProperty('--n', c[k]); }
    place();
  }
  el.querySelector('.layers').addEventListener('click', e => { const k = e.target.closest('[data-layer]')?.dataset.layer; if (!k) return; if (!on.delete(k)) on.add(k); only = null; rate(); });
  el.querySelector('.spectrum').addEventListener('click', e => { const n = e.target.closest('[data-n]')?.dataset.n; if (n === undefined) return; only = only === +n ? null : +n; rate(); });
  const load = async () => { if (has) return; const r = await fetch('./data/record.json').then(r => r.json()).catch(() => null); if (r) { has = Object.fromEntries(LAYERS.map(([k]) => [k, new Set(r[k])])); rate(); } };

  // greedy placement in screen space: a name shows only where it doesn't collide with one already placed. Far out only the
  // best recorded are named, or the ones you asked for
  function place() {
    const k = vb[2] / (svg.clientWidth || 1), near = k < 45, H = head.getBoundingClientRect(), B = svg.getBoundingClientRect(), boxes = [[H.left - B.left, H.top - B.top, H.right - B.left, H.bottom - B.top]];
    for (const l of labels) {
      const m = score.get(l.s.id), best = m === 3; let show = (only !== null ? m === only : best) || (near && only === null);
      if (show) {
        const fs = best ? 13 : 11, x = (l.x - vb[0]) / k + (best ? 11 : 7), y = (-l.y - vb[1]) / k - fs * 0.6, w = l.t.length * fs * 0.52, h = fs * 1.2;
        show = x + w < svg.clientWidth && y + h < svg.clientHeight && x > 0 && y > 0 && !boxes.some(b => x < b[2] && x + w > b[0] && y < b[3] && y + h > b[1]);
        if (show) boxes.push([x - 2, y - 2, x + w + 4, y + h + 2]);
      }
      l.el.style.display = show ? 'block' : 'none'; l.el.classList.toggle('best', best);
    }
  }

  // view box pan/zoom; strokes and marks keep their screen size
  let vb = full.slice();
  // all of it, in the space the title block leaves
  const fit = (b = full) => {
    const w = svg.clientWidth || 1, h = svg.clientHeight || 1, tall = w < h, r = head.getBoundingClientRect(), x0 = tall ? 0 : r.width, y0 = tall ? r.height : 0;
    const k = Math.max(b[2] / (w - x0), b[3] / (h - y0));
    vb = [b[0] + b[2] / 2 - k * (x0 + (w - x0) / 2), b[1] + b[3] / 2 - k * (y0 + (h - y0) / 2), k * w, k * h]; apply();
  };
  const apply = () => {
    svg.setAttribute('viewBox', vb.join(' '));
    const k = vb[2] / (svg.clientWidth || 1), sea = g('sea'); // ft per px
    svg.style.setProperty('--k', k); svg.dataset.near = k < 25 ? '2' : k < 45 ? '1' : '0';
    svg.querySelector('#net-dots').setAttribute('patternTransform', `scale(${k})`); ['x', 'y', 'width', 'height'].forEach((a, i) => sea.setAttribute(a, vb[i]));
    if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; place(); }); }
  };
  let queued = false;
  // where the buttons zoom: the middle of the stops in view, so never into open water
  const heart = () => {
    const p = st.map(s => [(s.x - vb[0]) / vb[2], (-s.y - vb[1]) / vb[3]]).filter(([x, y]) => x > 0 && x < 1 && y > 0 && y < 1); if (!p.length) return [0.5, 0.5];
    return [0, 1].map(i => p.map(q => q[i]).sort((a, b) => a - b)[p.length >> 1]);
  };
  const zoom = (f, cx = 0.5, cy = 0.5) => {
    const nw = Math.min(full[2] * 1.5, Math.max(1500, vb[2] * f)), r = nw / vb[2];
    vb = [vb[0] + vb[2] * cx * (1 - r), vb[1] + vb[3] * cy * (1 - r), nw, vb[3] * r]; apply();
  };
  el.querySelectorAll('[data-z]').forEach(b => b.addEventListener('click', () => (+b.dataset.z ? zoom(+b.dataset.z, ...heart()) : fit())));
  svg.addEventListener('wheel', e => { e.preventDefault(); const b = svg.getBoundingClientRect(); zoom(Math.exp(e.deltaY * 0.0015), (e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height); }, { passive: false });
  const pts = new Map(); let pinch = 0, moved = 0;
  svg.addEventListener('pointerdown', e => { pts.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; svg.setPointerCapture(e.pointerId); });
  svg.addEventListener('pointermove', e => {
    const p = pts.get(e.pointerId); if (!p) return;
    const b = svg.getBoundingClientRect();
    if (pts.size === 2) {
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      const [a, c] = [...pts.values()], d = Math.hypot(a[0] - c[0], a[1] - c[1]);
      if (pinch) zoom(pinch / d, ((a[0] + c[0]) / 2 - b.left) / b.width, ((a[1] + c[1]) / 2 - b.top) / b.height);
      pinch = d; moved = 9; return;
    }
    const dx = e.clientX - p[0], dy = e.clientY - p[1]; moved += Math.abs(dx) + Math.abs(dy);
    vb[0] -= dx * vb[2] / b.width; vb[1] -= dy * vb[3] / b.height; pts.set(e.pointerId, [e.clientX, e.clientY]); apply();
  });
  const up = e => {
    pts.delete(e.pointerId); pinch = 0;
    if (e.type !== 'pointerup' || moved > 6) return;
    // a tap: nearest stop within 14 px
    const b = svg.getBoundingClientRect(), k = vb[2] / b.width, ux = vb[0] + (e.clientX - b.left) * k, uy = -(vb[1] + (e.clientY - b.top) * k);
    let best = null, bd = 14 * k;
    for (const s of st) { const d = Math.hypot(s.x - ux, s.y - uy); if (d < bd) { bd = d; best = s; } }
    if (best) pick(best); else pop.hidden = true;
  };
  svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);

  function pick(s) {
    const cx = mapped[s.id], depth = s.z === 0 ? 'at street level' : `${Math.abs(s.z)} ft ${s.z < 0 ? 'down' : 'up'}`;
    const status = LAYERS.map(([k, name]) => `<span class="${has?.[k].has(s.id) ? 'yes' : ''}">${name}</span>`).join('');
    pop.innerHTML = `<button class="x" aria-label="Close">×</button><b>${esc(s.name)}</b>
      <div>${s.routes.map(r => `<span class="chip" style="background:${esc(colorFor(r))}">${esc(r)}</span>`).join('')}</div>
      <div>${esc(s.structure)}, ${depth} (${depthOf(s).word})</div><div class="k">${status}</div>
      ${cx ? `<button class="btn pri" data-open="${esc(cx)}">Open the station</button>` : ''}`;
    pop.hidden = false;
    pop.querySelector('.x').onclick = () => { pop.hidden = true; };
    pop.querySelector('[data-open]')?.addEventListener('click', () => onOpen(cx));
  }
  const m = modal(el, { onClose: () => { pop.hidden = true; } });
  el.querySelector('.x').addEventListener('click', m.close);
  return { open() { m.open(); fit(innerWidth < innerHeight ? core : full); load(); }, close: m.close, fit };
}
