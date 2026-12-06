// The network skeleton: every route and stop in plain 2D, with what's drawn in detail marked.
// x east, y north, ft (system.json). Drag to pan, wheel or pinch to zoom, tap a stop for its status.
const NS = 'http://www.w3.org/2000/svg';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

export function buildNetwork(el, data, { mapped, complexes, colorFor, onOpen }) {
  const st = data.stations, drawn = st.filter(s => mapped[s.id]);
  const doc = st.filter(s => s.depth_src === 'documented' || mapped[s.id]).length;
  const xs = st.map(s => s.x), ys = st.map(s => -s.y), PAD = 3000;
  const full = [Math.min(...xs) - PAD, Math.min(...ys) - PAD, Math.max(...xs) - Math.min(...xs) + 2 * PAD, Math.max(...ys) - Math.min(...ys) + 2 * PAD];
  const path = pts => 'M' + pts.map(p => `${p[0]} ${-p[1]}`).join('L');

  el.innerHTML = `<button class="x" aria-label="Close network">×</button>
    <header><h2>The whole network</h2>
    <p class="sub">The skeleton everything else is built on: ${data.routes.length} routes and ${st.length} stops from MTA GTFS.
    ${drawn.length} stops in ${complexes.length} complex${complexes.length > 1 ? 'es are' : ' is'} drawn in detail so far. ${doc} have a documented depth; the rest are estimated.</p>
    <ul class="key"><li><i class="k-drawn"></i>Drawn in detail</li><li><i class="k-doc"></i>Depth documented</li><li><i class="k-est"></i>Depth estimated</li></ul></header>
    <svg role="img" aria-label="Plan of every subway route and stop in New York"><g class="land"></g><g class="routes"></g><g class="stops"></g><g class="names"></g></svg>
    <div class="zoom row"><button data-z="0.6" aria-label="Zoom in">+</button><button data-z="1.6" aria-label="Zoom out">−</button><button data-z="0" aria-label="Fit">⤢</button></div>
    <div class="pop panel" hidden></div>`;
  const svg = el.querySelector('svg'), pop = el.querySelector('.pop');
  const g = c => svg.querySelector('.' + c);
  const add = (parent, tag, attrs) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); parent.appendChild(n); return n; };

  for (const r of data.land) add(g('land'), 'path', { d: path(r.pts) + 'Z' });
  for (const r of data.routes) for (const l of r.lines) add(g('routes'), 'path', { d: path(l), stroke: r.color });
  for (const s of st) {
    const cls = mapped[s.id] ? 'drawn' : s.depth_src === 'documented' ? 'doc' : 'est';
    add(g('stops'), 'circle', { cx: s.x, cy: -s.y, r: 1, class: cls, 'data-id': s.id });
  }
  // one label per complex (shared stops don't stack names); drawn complexes by their short name first
  const byId = new Map(st.map(s => [s.id, s])), labels = [], named = new Set();
  for (const c of complexes) { const a = byId.get(c.anchor_stop); if (a) labels.push({ x: a.x, y: a.y, t: c.short, cls: 'cx' }); }
  for (const s of st) {
    const key = s.complex + s.name; if (named.has(key)) continue; named.add(key);
    labels.push({ x: s.x, y: s.y, t: s.name, cls: mapped[s.id] ? 'drawn' : '' });
  }
  for (const l of labels) { l.el = add(g('names'), 'text', { x: l.x, y: -l.y, class: l.cls }); l.el.textContent = l.t; }
  // greedy placement in screen space: a name shows only where it doesn't collide with one already placed
  function place() {
    const k = vb[2] / (svg.clientWidth || 1), near = k < 70, boxes = [];
    for (const l of labels) {
      let show = l.cls === 'cx' ? !near : near;
      if (show) {
        const fs = l.cls === 'cx' ? 14 : k < 25 ? 11 : 9, x = (l.x - vb[0]) / k + 7, y = (-l.y - vb[1]) / k - fs * 0.6, w = l.t.length * fs * 0.52, h = fs * 1.2;
        show = x < svg.clientWidth && y < svg.clientHeight && x + w > 0 && y + h > 0 && !boxes.some(b => x < b[2] && x + w > b[0] && y < b[3] && y + h > b[1]);
        if (show) boxes.push([x - 2, y - 1, x + w + 2, y + h + 1]);
      }
      l.el.style.display = show ? 'block' : 'none';
    }
  }

  // view box pan/zoom; strokes and dots keep their screen size
  let vb = full.slice();
  const fit = () => {
    const w = svg.clientWidth || 1, h = svg.clientHeight || 1, a = w / h;
    vb = full.slice(); if (vb[2] / vb[3] < a) { const nw = vb[3] * a; vb[0] -= (nw - vb[2]) / 2; vb[2] = nw; } else { const nh = vb[2] / a; vb[1] -= (nh - vb[3]) / 2; vb[3] = nh; }
    apply();
  };
  const apply = () => {
    svg.setAttribute('viewBox', vb.join(' '));
    const k = vb[2] / (svg.clientWidth || 1); // ft per px
    svg.style.setProperty('--k', k);
    svg.dataset.near = k < 25 ? '2' : k < 70 ? '1' : '0';
    if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; place(); }); }
  };
  let queued = false;
  const zoom = (f, cx = 0.5, cy = 0.5) => {
    const nw = Math.min(full[2] * 1.5, Math.max(1500, vb[2] * f)), r = nw / vb[2];
    vb = [vb[0] + vb[2] * cx * (1 - r), vb[1] + vb[3] * cy * (1 - r), nw, vb[3] * r]; apply();
  };
  el.querySelectorAll('[data-z]').forEach(b => b.addEventListener('click', () => +b.dataset.z ? zoom(+b.dataset.z) : fit()));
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
    const status = cx ? 'Drawn in detail' : s.depth_src === 'documented' ? 'Depth documented, not drawn yet' : 'Depth estimated, not drawn yet';
    pop.innerHTML = `<button class="x" aria-label="Close">×</button><b>${esc(s.name)}</b>
      <div>${s.routes.map(r => `<span class="chip" style="background:${esc(colorFor(r))}">${esc(r)}</span>`).join('')}</div>
      <div>${esc(s.structure)}, ${depth}</div><div class="k">${status}</div>
      ${cx ? `<button class="btn pri" data-open="${esc(cx)}">Open the station</button>` : ''}`;
    pop.hidden = false;
    pop.querySelector('.x').onclick = () => { pop.hidden = true; };
    pop.querySelector('[data-open]')?.addEventListener('click', () => onOpen(cx));
  }
  el.querySelector('.x').addEventListener('click', () => close());
  const close = () => { el.style.display = 'none'; pop.hidden = true; };
  return { open() { el.style.display = 'grid'; fit(); el.querySelector('.x').focus(); }, close, fit };
}
