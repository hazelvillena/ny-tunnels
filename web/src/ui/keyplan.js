// The station small, as a stack of its levels: each a plate at the same angle as the drawing, so depth and plan are one
// picture. It draws the plates; the lift (ui/lift.js) makes them the way around.
const NS = 'http://www.w3.org/2000/svg', FLAT = 0.45; // how far a plate leans back

export function createPlates(svg, { width, gap, pad = 10 }) {
  let fx = null, k = 1, mid = [0, 0], ax = null, rows = [], half = 0;
  const flat = (u, v) => { const du = u - mid[0], dv = v - mid[1]; return [width / 2 + (du * ax.right[0] + dv * ax.right[1]) * k, -(du * ax.up[0] + dv * ax.up[1]) * k * FLAT]; };
  const y = i => pad + half + i * gap;
  const at = (i, u, v) => { const p = flat(u, v); return [p[0], p[1] + y(i)]; };
  const path = (i, [a, b, c, d]) => `M${[[a, b], [c, b], [c, d], [a, d]].map(([u, v]) => at(i, u, v).map(n => n.toFixed(1)).join(' ')).join('L')}Z`;
  // a platform is too thin to show at this size: a stroke along it, in its line's colour, inked round
  const spine = (i, [a, b, c, d]) => { const m = c - a > d - b ? [[a, (b + d) / 2], [c, (b + d) / 2]] : [[(a + c) / 2, b], [(a + c) / 2, d]]; return `M${m.map(([u, v]) => at(i, u, v).map(n => n.toFixed(1)).join(' ')).join('L')}`; };
  function bind(next) {
    fx = next; rows = fx.levels;
    const R = fx.nav.rooms.filter(r => r.kind !== 'street').map(r => r.rect), lo = i => Math.min(...R.map(r => r[i])), hi = i => Math.max(...R.map(r => r[i]));
    const box = [lo(0), lo(1), hi(2), hi(3)], w = box[2] - box[0], h = box[3] - box[1];
    mid = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2]; k = (width - 12) / Math.hypot(w, h); half = Math.min(gap, Math.hypot(w, h) * k * FLAT / 2); fx.plate = box;
  }
  // `now` the open level; the cut line in Section; you, and where you look
  function draw(now) {
    ax = fx.axes(); const H = y(rows.length - 1) + half + pad; svg.setAttribute('width', width); svg.setAttribute('height', H); svg.setAttribute('viewBox', `0 0 ${width} ${H.toFixed(1)}`);
    const [a, b, c, d] = fx.plate, last = rows.length - 1, corner = [[a, b], [c, b], [c, d], [a, d]].map(p => [p, flat(...p)[0]]).sort((p, q) => p[1] - q[1]);
    const line = (p, q) => `M${p.map(n => n.toFixed(1)).join(' ')}L${q.map(n => n.toFixed(1)).join(' ')}`, cut = fx.view === 'section', { axis, at: s } = fx.sec;
    const spot = fx.view === 'walk' ? fx.playerAt() : fx.lookingAt(), dot = (i, [u, v], cls) => { const p = at(i, Math.min(c, Math.max(a, u)), Math.min(d, Math.max(b, v))); return `<circle class="${cls}" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="4"/>`; };
    svg.innerHTML = `<path class="drop" d="${[corner[0], corner[3]].map(([p]) => line(at(0, ...p), at(last, ...p))).join('')}"/>` + rows.map((l, i) => ({ l, i })).reverse().map(({ l, i }) => `<g data-l="${i}" class="${i === now ? 'on' : ''}"><path class="sheet" d="${path(i, fx.plate)}"/>${
      l.street ? fx.exits.map(e => { const p = at(i, Math.min(c, Math.max(a, e.u)), Math.min(d, Math.max(b, e.v))); return `<circle class="exit" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="1.8"/>`; }).join('')
        : l.rooms.filter(r => r.kind !== 'platform').map(r => `<path class="room" d="${path(i, r.rect)}"/>`).join('') + ['edge', 'plat'].map(cls => l.rooms.filter(r => r.kind === 'platform').map(r => `<path class="${cls}"${cls === 'plat' && fx.spec.lines[r.line] ? ` style="stroke:${fx.spec.lines[r.line].color}"` : ''} d="${spine(i, r.rect)}"/>`).join('')).join('')
    }${cut ? `<path class="cutline" d="${axis === 'v' ? line(at(i, a, s), at(i, c, s)) : line(at(i, s, b), at(i, s, d))}"/>` : ''}</g>`).join('')
      + (now >= 0 && !cut ? dot(now, spot, 'you') : '') + (fx.near ? dot(0, fx.near, 'near') : '');
  }
  // the level and the place on it under a pointer
  function under(e) {
    const r = svg.getBoundingClientRect(), x = e.clientX - r.left - width / 2, py = e.clientY - r.top, i = Math.max(0, Math.min(rows.length - 1, Number(e.target.closest?.('[data-l]')?.dataset.l ?? Math.round((py - pad - half) / gap))));
    const p = x / k, q = -(py - y(i)) / k / FLAT, { right: R, up: U } = ax, det = R[0] * U[1] - R[1] * U[0];
    return { i, u: mid[0] + (p * U[1] - q * R[1]) / det, v: mid[1] + (q * R[0] - p * U[0]) / det };
  }
  return { bind, draw, under, y };
}
export const plateSvg = () => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('aria-hidden', 'true'); return s; };
