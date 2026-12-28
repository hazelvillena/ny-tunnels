// Peeks: on the city map, a round lens over the busiest stations you can see, with a look inside each one. It grows out of
// the station's dot like a detail on a drawing. More open as you zoom in; pointing at any other drawn dot opens its own.
import { esc } from '../core/html.js';
import { bullet } from './facts.js';

const SPAN = [2600, 220000]; // ft of view height the peeks show between
const CLOSE = 340; // ms (app.css .closing)
const ANGLES = [-60, -120, -30, -150, 60, 120, 0, 180, 90, -90];
const TAILS = [26, 70, 120, 180]; // px from a dot to its lens: farther out only when there is no room close by
const hits = (a, b, m = 6) => a[0] < b[2] + m && b[0] < a[2] + m && a[1] < b[3] + m && b[1] < a[3] + m;

// does the line from a dot to its lens pass within `r` of a point?
const crosses = (p, x, y, q, r) => { const dx = x - p.x, dy = y - p.y, t = Math.min(1, Math.max(0, ((q.cx - p.x) * dx + (q.cy - p.y) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p.x + t * dx - q.cx, p.y + t * dy - q.cy) < r; };

// where each lens can stand clear of the controls, the other lenses and their dots. dots: [{ x, y, was }] best first
export function arrange(dots, { d, w, h, max, taken = [], cap = 40 }) {
  const out = [], boxes = [...taken];
  for (const p of dots) {
    if (out.length >= max) break;
    const spots = [...(p.was ? [p.was] : []), ...TAILS.flatMap(t => ANGLES.map(a => [a, t]))];
    for (const [a, tail, last] of [...spots, ...spots.map(s => [...s, true])]) { // a line through another lens only as a last resort
      const r = d / 2 + tail, x = p.x + Math.cos(a * Math.PI / 180) * r, y = p.y + Math.sin(a * Math.PI / 180) * r, box = [x - d / 2, y - d / 2, x + d / 2, y + d / 2 + cap];
      if (box[0] < 8 || box[1] < 8 || box[2] > w - 8 || box[3] > h - 8 || boxes.some(b => hits(box, b)) || out.some(o => hits(box, [o.x - 5, o.y - 5, o.x + 5, o.y + 5], 0) || !last && (crosses(p, x, y, o, d / 2) || crosses(o, o.cx, o.cy, { cx: x, cy: y }, d / 2)))) continue;
      out.push({ ...p, a, tail, cx: x, cy: y, box }); boxes.push(box); break;
    }
  }
  return out;
}

export function createPeeks({ places, colorFor, project, onOpen, panels }) {
  const root = document.createElement('div'); root.id = 'peeks'; root.hidden = true;
  root.innerHTML = '<svg aria-hidden="true"></svg>'; document.getElementById('labels').after(root);
  const svg = root.firstChild, open = new Map(); let last = 0, hot = null, left = 0;
  function make(p) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'peek'; b.setAttribute('aria-label', `Go inside ${p.name}`);
    b.innerHTML = `<span class="lens"><img src="./img/peek/${esc(p.id)}.webp" alt="" draggable="false"></span><span class="cap"><b>${esc(p.name)}</b><span class="bul">${p.routes.slice(0, 7).map(r => bullet(r, colorFor(r))).join('')}</span></span>`;
    b.addEventListener('click', () => { b.classList.add('going'); setTimeout(() => b.classList.remove('going'), 2500); onOpen(p); }); b.addEventListener('pointerleave', () => { if (hot === p) hot = null; });
    root.append(b); requestAnimationFrame(() => b.classList.add('on')); return b;
  }
  return {
    // point at a drawn dot and its peek opens, whatever its rank
    point(id) { const p = id && places.find(q => q.ids.includes(id)); if (p && p !== hot) { hot = p; last = 0; } },
    shows: id => !root.hidden && !!id && [...open.keys()].some(p => p.id === id),
    rects: () => (root.hidden ? [] : [...open.values()].map(o => o.box)),
    step(now, sp, on) {
      // going, a lens closes into its station: what you saw through it is where you are now
      if (on && sp >= SPAN[0] && sp <= SPAN[1]) { left = 0; root.hidden = false; } else left ||= now;
      root.classList.toggle('closing', !!left); if (left && now - left > CLOSE) root.hidden = true; if (root.hidden) return;
      const w = innerWidth, h = innerHeight, phone = w <= 700, near = 1 - Math.min(1, Math.max(0, Math.log(sp / 6000) / Math.log(100000 / 6000)));
      const d = Math.round((phone ? 92 : 118) + near * (phone ? 26 : 50));
      const at = new Map(places.map(p => [p, project(p)]));
      if (now - last > 260 && !left) { // settle who shows and on which side; in between they ride along with their dots
        last = now;
        const seen = places.filter(p => { const [x, y] = at.get(p); return x > 0 && y > 0 && x < w && y < h; }).sort((a, b) => (b === hot) - (a === hot) || open.has(b) - open.has(a) && Math.abs(a.rank - b.rank) < 3 && open.has(b) - open.has(a) || b.rank - a.rank);
        const set = arrange(seen.map(p => ({ p, x: at.get(p)[0], y: at.get(p)[1], was: open.has(p) ? [open.get(p).a, open.get(p).tail] : null })), { d, w, h, max: Math.round(5 + near * (phone ? 0 : 3)), taken: panels() });
        for (const [p, o] of open) if (!set.some(s => s.p === p)) { open.delete(p); o.el.classList.remove('on'); setTimeout(() => o.el.remove(), 200); }
        for (const s of set) { const o = open.get(s.p) || { el: make(s.p) }; open.set(s.p, Object.assign(o, s)); }
      }
      let lines = '';
      for (const [p, o] of open) {
        const [x, y] = at.get(p), r = d / 2, L = r + o.tail, t = o.a * Math.PI / 180, cx = x + Math.cos(t) * L, cy = y + Math.sin(t) * L;
        o.box = [cx - r, cy - r, cx + r, cy + r + 40]; o.el.style.width = `${d}px`; o.el.style.transform = `translate(${(cx - r).toFixed(1)}px,${(cy - r).toFixed(1)}px)`; o.el.style.setProperty('--d', `${d}px`); o.el.style.setProperty('--to', `${(x - cx).toFixed(1)}px ${(y - cy).toFixed(1)}px`);
        const s = Math.acos(r / L), q = k => `${(cx - Math.cos(t + k * s) * r).toFixed(1)} ${(cy - Math.sin(t + k * s) * r).toFixed(1)}`; // the two tangents from the dot
        lines += `<path d="M${q(1)}L${x.toFixed(1)} ${y.toFixed(1)}L${q(-1)}"/>`;
      }
      svg.innerHTML = lines;
    },
  };
}
