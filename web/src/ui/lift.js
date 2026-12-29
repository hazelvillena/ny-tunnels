// The core: the ground under the station as one column, its levels stacked from the street down, each with its lines and
// depth. A red knife lies where the drawing is cut: slide it, with a finger or the mouse, and the station opens level by
// level; let go and it settles on one. Its tab reads how deep you are, in every drawing. Press a level to go there; on a
// wide screen each is a small plan too, and a press goes to that spot. In Section the red line on the plans is the cut.
import { esc } from '../core/html.js';
import { DARK_TEXT } from '../theme.js';
import { levelTick, levelShort } from '../data/level.js';
import { column } from '../nav/levels.js';
import { createPlates, plateSvg } from './keyplan.js';

const PHONE = matchMedia('(max-width:700px)'), WIDTH = 128, GAP = 44, SLOP = 5; // px: a plate's width; from one level to the next; what a press may wander

export function createLift(el, { onView, onSection }) {
  let fx = null, col = null, gap = GAP, y0 = 0, shown = '', drag = null, held = null;
  el.innerHTML = `<div class="stack"><div class="earth"></div><div class="stops"></div><div class="knife" role="slider" tabindex="0" aria-orientation="vertical" aria-label="Cut through the levels"><span class="flag"></span></div></div>`;
  const q = s => el.querySelector(s), stops = q('.stops'), stack = q('.stack'), knife = q('.knife'), flag = q('.flag'), svg = plateSvg(); stack.prepend(svg);
  const plates = createPlates(svg, { width: WIDTH, gap: GAP });

  function draw() {
    const n = fx.levels.length; gap = PHONE.matches ? Math.max(30, Math.min(GAP, Math.floor((innerHeight - 330) / n))) : GAP;
    y0 = PHONE.matches ? 0 : plates.y(0) - GAP / 2; col = column(fx.levels, fx.top, gap);
    stops.innerHTML = fx.levels.map((l, i) => {
      let room = 3; const many = l.lines.filter(x => (room -= x.pill ? 2 : 1) >= 0); // what the row has space for
      const tag = l.street ? 'Street' : many.length ? many.map(x => (x.pill ? `<b class="pill" style="background:${esc(x.color)}">${esc(x.n)}</b>` : `<b style="background:${esc(x.color)}"${DARK_TEXT.has(x.n) ? ' class="dark"' : ''}>${esc(x.n)}</b>`)).join('') + (many.length < l.lines.length ? `<em>+${l.lines.length - many.length}</em>` : '') : 'Hall';
      return `<button data-i="${i}" style="top:${(y0 + i * gap).toFixed(1)}px;height:${gap}px" title="${esc(l.name)}"><span>${tag}</span>${l.street ? '' : `<small>${levelTick(l.z)} ft</small>`}</button>`;
    }).join('');
    const s = fx.levels.findIndex(l => l.street); // the ground starts under the street
    q('.earth').style.top = `${y0 + (s + 1) * gap}px`; el.style.setProperty('--core-h', `${n * gap}px`);
    knife.setAttribute('aria-valuemin', String(Math.round(fx.levels.at(-1).z))); knife.setAttribute('aria-valuemax', String(Math.round(fx.levels[0].z)));
    sync(true);
  }
  const nearest = z => fx.levels.reduce((b, l, i) => (Math.abs(l.z - z) < Math.abs(fx.levels[b].z - z) ? i : b), 0);
  // the level the drawing is open at; -1: none (Section, or a viaduct nothing is cut from)
  function current() {
    if (fx.view === 'walk') return nearest(fx.playerZ());
    if (fx.view === 'section') return -1;
    if (fx.focusZ !== null) return nearest(fx.focusZ);
    return fx.cutZ === null ? (fx.levels[0].street ? 0 : -1) : fx.levels.findIndex(l => l.z <= fx.cutZ - 2);
  }
  function sync(force = false) {
    if (!fx) return;
    const { right } = fx.axes(), walk = fx.view === 'walk', spot = walk ? fx.playerAt() : fx.lookingAt();
    const key = `${fx.view}|${fx.focusZ}|${fx.cutZ?.toFixed(1)}|${walk ? fx.playerZ().toFixed(1) : ''}|${right.map(n => n.toFixed(2))}|${spot.map(n => Math.round(n / 4))}|${fx.sec.axis}${Math.round(fx.sec.at)}|${fx.near}`;
    if (!force && key === shown) return; shown = key;
    const c = current(), z = walk ? fx.playerZ() : c < 0 ? 0 : fx.levels[c].z; if (!PHONE.matches) plates.draw(c);
    // walking, the tab rides beside you, stairs and all; else the knife lies on top of what is open
    const y = walk ? col.at(z) : fx.focusZ !== null ? c * gap : col.edge(fx.cutZ);
    knife.style.top = `${(y0 + y).toFixed(1)}px`; knife.classList.toggle('me', walk);
    flag.innerHTML = Math.abs(z) < 0.5 ? (walk ? '' : '<i></i>') : `<strong>${Math.round(Math.abs(z))} ft</strong> ${z < 0 ? 'below' : 'above'} street`;
    knife.setAttribute('aria-valuenow', String(Math.round(z))); knife.setAttribute('aria-valuetext', levelShort(z));
    stops.querySelectorAll('button').forEach((b, i) => { b.setAttribute('aria-pressed', String(i === c)); b.classList.toggle('off', !walk && fx.view !== 'section' && (i + 0.5) * gap < y); });
  }
  function to(i) { const l = fx.levels[i]; if (!l) return; const was = fx.view; fx.goLevel(l); if (fx.view !== was) onView(fx.view); sync(true); }
  const step = d => { const c = current(); to(c < 0 ? (d > 0 && fx.levels[0].street ? 1 : 0) : Math.min(fx.levels.length - 1, Math.max(0, c + d))); };
  stops.addEventListener('click', e => { const b = e.target.closest('button'); if (b && !el.classList.contains('cutting')) to(Number(b.dataset.i)); });
  knife.addEventListener('keydown', e => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); step(d); } });

  // anywhere on the column, a slide up or down moves the knife; the drawing opens as it goes
  const slides = () => fx.view === 'axon' || fx.view === 'plan';
  const row = () => Math.round((parseFloat(knife.style.top) - y0) / gap); // the level the knife is nearest
  stack.addEventListener('pointerdown', e => { if (slides() && !e.button) held = { id: e.pointerId, y: e.clientY, from: parseFloat(knife.style.top) - y0, on: false }; });
  stack.addEventListener('pointermove', e => {
    if (held?.id !== e.pointerId) return; const d = e.clientY - held.y;
    if (!held.on) { if (Math.abs(d) < SLOP) return; held.on = true; held.y = e.clientY; drag = null; stack.setPointerCapture(e.pointerId); el.classList.add('cutting'); return; }
    fx.setCut(col.cut(held.from + d) ?? fx.top); sync(); const i = row(); if (i !== held.row) { held.row = i; fx.bringIn(fx.levels[i]); }
  });
  const drop = e => {
    if (held?.id !== e.pointerId) return; const { on } = held; held = null; if (!on) return;
    const i = row(); fx.setLevel(i ? fx.levels[i].z : null); fx.bringIn(fx.levels[i], true); sync(true);
    setTimeout(() => el.classList.remove('cutting'), 60); // the click that ends a slide is not a press
  };
  stack.addEventListener('pointerup', drop); stack.addEventListener('pointercancel', drop);
  // on the plates: a press goes to that spot; in Section a drag carries the cut
  const carry = e => { const p = plates.under(e); fx.moveSection(fx.sec.axis === 'v' ? p.v : p.u); onSection(); sync(); };
  svg.addEventListener('pointerdown', e => { drag = plates.under(e); if (fx.view === 'section') { e.preventDefault(); svg.setPointerCapture(e.pointerId); carry(e); } });
  svg.addEventListener('pointermove', e => { if (drag && fx.view === 'section') carry(e); });
  svg.addEventListener('pointerup', () => {
    const p = drag; drag = null; if (!p || fx.view === 'section') return;
    const l = fx.levels[p.i];
    if (l.street || fx.view === 'walk') to(p.i); else { fx.setLevel(l.z); fx.goTo(p.u, p.v); sync(true); }
  });
  svg.addEventListener('pointercancel', () => { drag = null; });
  const again = () => fx && draw(); PHONE.addEventListener('change', again); addEventListener('resize', again);
  return { bind(next) { fx = next; plates.bind(fx); plates.draw(-1); draw(); }, sync, step };
}
