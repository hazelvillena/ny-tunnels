// The way up, down and across: the station's levels stacked as small plans, each with its lines and depth. Press a level to
// open the drawing there, or a spot on one to go to it. In Section the red line crosses every level: drag it to move the cut.
import { esc } from '../core/html.js';
import { DARK_TEXT } from '../theme.js';
import { levelTick } from '../data/level.js';
import { createPlates, plateSvg } from './keyplan.js';

const PHONE = matchMedia('(max-width:700px)'), WIDTH = 128, GAP = 44; // px: a plate's width; from one level to the next

export function createLift(el, { onView, onSection }) {
  let fx = null, shown = '', drag = null;
  el.innerHTML = `<button class="now" aria-expanded="false" aria-label="Pick a level"></button><button class="step" data-step="-1" aria-label="Up a level">▲</button>
    <div class="stack"><div class="stops"></div></div><button class="step" data-step="1" aria-label="Down a level">▼</button>`;
  const stops = el.querySelector('.stops'), stack = el.querySelector('.stack'), now = el.querySelector('.now'), svg = plateSvg(); stack.prepend(svg);
  const plates = createPlates(svg, { width: WIDTH, gap: GAP });
  const fold = on => { el.classList.toggle('open', on); now.setAttribute('aria-expanded', String(on)); }; // on a phone the stack opens from one button

  function draw() {
    stops.innerHTML = fx.levels.map((l, i) => {
      let room = 3; const many = l.lines.filter(x => (room -= x.pill ? 2 : 1) >= 0); // what the row has space for
      const tag = l.street ? 'Street' : many.length ? many.map(x => (x.pill ? `<b class="pill" style="background:${esc(x.color)}">${esc(x.n)}</b>` : `<b style="background:${esc(x.color)}"${DARK_TEXT.has(x.n) ? ' class="dark"' : ''}>${esc(x.n)}</b>`)).join('') + (many.length < l.lines.length ? `<em>+${l.lines.length - many.length}</em>` : '') : 'Hall';
      return `<button data-i="${i}" style="top:${(plates.y(i) - GAP / 2 + 1).toFixed(1)}px;height:${GAP - 2}px" title="${esc(l.name)}"><span>${tag}</span>${l.street ? '' : `<small>${levelTick(l.z)} ft</small>`}</button>`;
    }).join('');
    sync(true);
  }
  // the level the drawing is open at
  function current() {
    if (fx.view === 'walk') return nearest(fx.playerZ());
    if (fx.view === 'section') return -1;
    if (fx.focusZ !== null) return nearest(fx.focusZ);
    return fx.cutZ === null ? fx.levels.findIndex(l => l.street) : fx.levels.findIndex(l => l.z <= fx.cutZ - 2);
  }
  const nearest = z => fx.levels.reduce((b, l, i) => (Math.abs(l.z - z) < Math.abs(fx.levels[b].z - z) ? i : b), 0);
  function sync(force = false) {
    if (!fx) return;
    const { right } = fx.axes(), spot = fx.view === 'walk' ? fx.playerAt() : fx.lookingAt();
    const key = `${fx.view}|${fx.focusZ}|${fx.cutZ}|${fx.view === 'walk' ? Math.round(fx.playerZ()) : ''}|${right.map(n => n.toFixed(2))}|${spot.map(n => Math.round(n / 4))}|${fx.sec.axis}${Math.round(fx.sec.at)}|${fx.near}`;
    if (!force && key === shown) return; shown = key;
    const c = current(); plates.draw(c);
    stops.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === c)));
    const row = stops.children[c]; now.innerHTML = row ? row.innerHTML : 'Levels';
    el.querySelector('[data-step="-1"]').disabled = c === 0; el.querySelector('[data-step="1"]').disabled = c === fx.levels.length - 1;
  }
  function to(i) { const l = fx.levels[i]; if (!l) return; const was = fx.view; fx.goLevel(l); if (fx.view !== was) onView(fx.view); sync(true); }
  const step = d => { const c = current(); to(c < 0 ? (d > 0 ? 1 : 0) : Math.min(fx.levels.length - 1, Math.max(0, c + d))); };
  el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b === now) { fold(!el.classList.contains('open')); return; }
    fold(false);
    if (b.dataset.step) step(Number(b.dataset.step)); else to(Number(b.dataset.i));
  });
  // on the plates: a press goes to that spot; in Section a drag carries the cut
  const carry = e => { const p = plates.under(e); fx.moveSection(fx.sec.axis === 'v' ? p.v : p.u); onSection(); sync(); };
  svg.addEventListener('pointerdown', e => { e.preventDefault(); svg.setPointerCapture(e.pointerId); drag = plates.under(e); if (fx.view === 'section') carry(e); });
  svg.addEventListener('pointermove', e => { if (drag && fx.view === 'section') carry(e); });
  svg.addEventListener('pointerup', () => {
    const p = drag; drag = null; if (!p || fx.view === 'section') return;
    const l = fx.levels[p.i]; fold(false);
    if (l.street || fx.view === 'walk') to(p.i); else { fx.setLevel(l.z); fx.goTo(p.u, p.v); sync(true); }
  });
  svg.addEventListener('pointercancel', () => { drag = null; });
  addEventListener('pointerdown', e => { if (!el.contains(e.target)) fold(false); }, true);
  PHONE.addEventListener('change', () => fold(false));
  return { bind(next) { fx = next; fold(false); plates.bind(fx); draw(); }, sync, step };
}
