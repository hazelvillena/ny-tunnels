// The core: the ground under the station as one column, its levels stacked from the street down, each with its lines and
// depth. A red knife lies where the drawing is cut: slide it, with a finger or the mouse, and the station opens level by
// level; let go and it settles on one. Its tab reads how deep you are, in every drawing. Press a level to go there; on a
// wide screen each is a small plan too, and a press goes to that spot. In Section the red line on the plans is the cut.
// On a phone it rests as one small control, the level you are on with one up and one down: press the middle, or slide on
// it, and the column opens over the drawing, each level by name; choose one and it folds away.
// There the platforms of the stations this one joins are in the list too: choose one and you change to that station.
import { PHONE } from '../core/phone.js';
import { esc } from '../core/html.js';
import { DARK_TEXT } from '../theme.js';
import { levelTick, levelShort } from '../data/level.js';
import { column } from '../nav/levels.js';
import { createPlates, plateSvg } from './keyplan.js';

const WIDTH = 128, GAP = 44, SLOP = 5, DWELL = 160; // px: a plate's width; from one level to the next; what a press may wander; ms a thumb rests on a level before the drawing goes there

export function createLift(el, { onView, onSection }) {
  let fx = null, rows = [], col = null, gap = GAP, y0 = 0, shown = '', drag = null, held = null;
  el.innerHTML = `<div class="stack"><div class="earth"></div><div class="stops"></div><div class="knife" role="slider" tabindex="0" aria-orientation="vertical" aria-label="Cut through the levels"><span class="flag"></span></div></div><div class="mini"><button data-d="-1" aria-label="Level above"></button><button class="now" aria-expanded="false"></button><button data-d="1" aria-label="Level below"></button></div>`;
  const q = s => el.querySelector(s), stops = q('.stops'), stack = q('.stack'), knife = q('.knife'), flag = q('.flag'), mini = q('.mini'), now = q('.now'), svg = plateSvg(); stack.prepend(svg);
  const plates = createPlates(svg, { width: WIDTH, gap: GAP });

  function draw() {
    rows = PHONE.matches ? [...fx.levels, ...fx.others].sort((a, b) => b.z - a.z) : fx.levels;
    const n = rows.length; gap = PHONE.matches ? Math.max(30, Math.min(GAP, Math.floor((innerHeight - 230) / n))) : GAP;
    y0 = PHONE.matches ? 0 : plates.y(0) - GAP / 2; col = column(rows, fx.top, gap);
    stops.innerHTML = rows.map((l, i) => {
      let room = 3; const many = l.lines.filter(x => (room -= x.pill ? 2 : 1) >= 0); // what the row has space for
      const tag = l.street ? 'Street' : many.length ? many.map(x => (x.pill ? `<b class="pill" style="background:${esc(x.color)}">${esc(x.n)}</b>` : `<b style="background:${esc(x.color)}"${DARK_TEXT.has(x.n) ? ' class="dark"' : ''}>${esc(x.n)}</b>`)).join('') + (many.length < l.lines.length ? `<em>+${l.lines.length - many.length}</em>` : '') : PHONE.matches ? `<u>${esc(l.name)}</u>` : 'Hall';
      return `<button data-i="${i}"${l.stop ? ' class="other"' : ` data-level="${fx.levels.indexOf(l)}"`} style="top:${(y0 + i * gap).toFixed(1)}px;height:${gap}px" title="${l.stop ? 'Change to ' : ''}${esc(l.name)}"><span>${tag}</span>${l.street ? '' : `<small>${levelTick(l.z)} ft</small>`}</button>`;
    }).join('');
    const s = rows.findIndex(l => l.street); // the ground starts under the street
    q('.earth').style.top = `${y0 + (s + 1) * gap}px`; el.style.setProperty('--core-h', `${n * gap}px`);
    knife.setAttribute('aria-valuemin', String(Math.round(rows.at(-1).z))); knife.setAttribute('aria-valuemax', String(Math.round(rows[0].z)));
    sync(true);
  }
  const nearest = z => rows.indexOf(fx.levels.reduce((b, l) => (Math.abs(l.z - z) < Math.abs(b.z - z) ? l : b)));
  // the level the drawing is open at; -1: none (Section). Nothing cut, you are on the street, looking at the whole
  function current() {
    if (fx.view === 'walk') return nearest(fx.playerZ());
    if (fx.view === 'section' && fx.cutZ === null) return -1; // else the level you came with, or looked at there
    if (fx.focusZ !== null) return nearest(fx.focusZ);
    return fx.cutZ === null ? rows.findIndex(l => l.street) : rows.findIndex(l => !l.stop && l.z <= fx.cutZ - 2);
  }
  function sync(force = false) {
    if (!fx) return;
    const { right } = fx.axes(), walk = fx.view === 'walk', spot = walk ? fx.playerAt() : fx.lookingAt();
    const key = `${fx.view}|${fx.focusZ}|${fx.cutZ?.toFixed(1)}|${walk ? fx.playerZ().toFixed(1) : ''}|${right.map(n => n.toFixed(2))}|${spot.map(n => Math.round(n / 4))}|${fx.sec.axis}${Math.round(fx.sec.at)}|${fx.near}`;
    if (!force && key === shown) return; shown = key;
    const c = current(), z = walk ? fx.playerZ() : c < 0 ? 0 : rows[c].z; if (!PHONE.matches) plates.draw(c);
    // walking, the tab rides beside you, stairs and all; else the knife lies on top of what is open
    const y = walk ? col.at(z) : fx.focusZ !== null ? c * gap : col.edge(fx.cutZ);
    knife.style.top = `${(y0 + y).toFixed(1)}px`; knife.classList.toggle('me', walk);
    flag.innerHTML = Math.abs(z) < 0.5 ? (walk ? '' : '<i></i>') : `<strong>${PHONE.matches ? levelTick(z) : Math.round(Math.abs(z))} ft</strong> ${PHONE.matches ? esc(rows[c]?.name || '') : `${z < 0 ? 'below' : 'above'} street`}`;
    knife.setAttribute('aria-valuenow', String(Math.round(z))); knife.setAttribute('aria-valuetext', levelShort(z));
    stops.querySelectorAll('button').forEach((b, i) => { b.setAttribute('aria-pressed', String(i === c)); b.classList.toggle('off', !walk && fx.view !== 'section' && (i + 0.5) * gap < y); });
    const [up, , down] = mini.children, b = stops.children[c], l = rows[c]; up.disabled = c === 0; down.disabled = c === rows.length - 1;
    now.innerHTML = !l ? 'Levels' : l.street ? 'Street' : `<span>${l.lines.length ? b.querySelector('span').innerHTML : ''}</span><strong>${levelTick(z)}</strong> ft`; now.setAttribute('aria-label', `${l ? `${l.name}, ${levelShort(z)}. ` : ''}Show all levels`);
  }
  function to(i) { const l = rows[i]; if (!l) return; if (l.stop) { fx.change(l.stop); return; } const was = fx.view; fx.goLevel(l); if (fx.view !== was) onView(fx.view); else if (was === 'section') onSection(); sync(true); }
  // one level up or down: this station's own while it has one that way, then the next platform of the stations it joins
  function step(d) { const c = current(), way = d > 0 ? rows.slice(c + 1) : rows.slice(0, Math.max(0, c)).reverse(), l = c < 0 ? fx.levels[d > 0 && fx.levels[0].street ? 1 : 0] : way.find(x => !x.stop) || way[0]; if (l) to(rows.indexOf(l)); }
  const open = on => { el.classList.toggle('open', on); now.setAttribute('aria-expanded', String(on)); };
  stops.addEventListener('click', e => { const b = e.target.closest('button'); if (b && !el.classList.contains('cutting')) { to(Number(b.dataset.i)); open(false); } });
  mini.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || el.classList.contains('cutting')) return; if (b === now) open(true); else step(Number(b.dataset.d)); });
  addEventListener('pointerdown', e => { if (!el.contains(e.target)) open(false); }, true);
  knife.addEventListener('keydown', e => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); step(d); } });

  // anywhere on the column, a slide up or down moves the knife; the drawing opens as it goes
  const slides = () => fx.view === 'axon' || fx.view === 'plan';
  const row = () => Math.round((parseFloat(knife.style.top) - y0) / gap); // the level the knife is nearest
  for (const on of [stack, mini]) on.addEventListener('pointerdown', e => { if (slides() && !e.button) held = { id: e.pointerId, y: e.clientY, from: parseFloat(knife.style.top) - y0, on: false }; });
  for (const on of [stack, mini]) on.addEventListener('pointermove', e => {
    if (held?.id !== e.pointerId) return; const d = e.clientY - held.y;
    if (held.on && PHONE.matches) { point(e.clientY); return; }
    if (!held.on) { if (Math.abs(d) < SLOP) return; held.on = true; held.y = e.clientY; drag = null; on.setPointerCapture(e.pointerId); el.classList.add('cutting'); held.at = fx.lookingAt(); open(true); return; }
    fx.setCut(col.cut(held.from + d) ?? fx.top); sync(); const i = row(); if (i !== held.row) { held.row = i; fx.bringIn(rows[i]); }
  });
  // on a phone the column is a list under the thumb: the row it lies on opens, and a thumb that rests there is taken to it
  let dwell = 0;
  function point(y) {
    const i = Math.max(0, Math.min(rows.length - 1, Math.floor((y - stack.getBoundingClientRect().top) / gap))); if (i === held.row) return;
    const l = rows[i], { at } = held; held.row = i; clearTimeout(dwell); mark(i); if (l.stop) return; fx.setLevel(l.street ? null : l.z); sync(true); dwell = setTimeout(() => fx.goLevel(l, at), DWELL);
  }
  const mark = n => stops.querySelectorAll('.other').forEach(b => b.classList.toggle('aim', Number(b.dataset.i) === n)); // another station's platform under the thumb: let go, and you change to it
  const drop = e => {
    if (held?.id !== e.pointerId) return; const { on, row: i = row(), at } = held; held = null; if (!on) return; clearTimeout(dwell);
    mark(-1); if (rows[i].stop) { if (e.type === 'pointerup') to(i); } else if (PHONE.matches) fx.goLevel(rows[i], at); else { fx.setLevel(rows[i].street ? null : rows[i].z); fx.bringIn(rows[i], true); }
    sync(true);
    setTimeout(() => { el.classList.remove('cutting'); open(false); }, 60); // the click that ends a slide is not a press
  };
  for (const on of [stack, mini]) { on.addEventListener('pointerup', drop); on.addEventListener('pointercancel', drop); }
  // on the plates: a press goes to that spot; in Section a drag carries the cut
  const carry = e => { const p = plates.under(e); fx.moveSection(fx.sec.axis === 'v' ? p.v : p.u); onSection(); sync(); };
  svg.addEventListener('pointerdown', e => { drag = plates.under(e); if (fx.view === 'section') { e.preventDefault(); svg.setPointerCapture(e.pointerId); carry(e); } });
  svg.addEventListener('pointermove', e => { if (drag && fx.view === 'section') carry(e); });
  svg.addEventListener('pointerup', () => {
    const p = drag; drag = null; if (!p || fx.view === 'section') return;
    const l = rows[p.i];
    if (l.street || fx.view === 'walk') to(p.i); else { fx.setLevel(l.z); fx.goTo(p.u, p.v); sync(true); }
  });
  svg.addEventListener('pointercancel', () => { drag = null; });
  const again = () => fx && draw(); PHONE.addEventListener('change', again); addEventListener('resize', again);
  return { bind(next) { fx = next; open(false); plates.bind(fx); plates.draw(-1); draw(); }, sync, step };
}
