// The lift: every level of the station on one true-height ruler. Press a level to go there, step up or down, or drag
// the handle to cut the drawing at any height.
import { esc } from '../core/html.js';
import { DARK_TEXT } from '../theme.js';
import { levelTick } from '../data/level.js';
import { spread } from '../nav/levels.js';

const GAP = matchMedia('(pointer:coarse)').matches ? 40 : 26, R = GAP / 2;

const PHONE = matchMedia('(max-width:700px)'); // there the levels are a plain list

export function createLift(el, { onView }) {
  let fx = null, H = 0, shown;
  el.innerHTML = `<button class="now" aria-expanded="false" aria-label="Pick a level"></button><button class="step" data-step="-1" aria-label="Up a level" title="Up a level (Page Up)">▲</button>
    <div class="shaft"><svg aria-hidden="true"></svg><div class="stops"></div>
    <input id="cut-r" type="range" min="0" max="80" step="1" value="0" aria-label="Cut the drawing at a height"></div>
    <button class="step" data-step="1" aria-label="Down a level" title="Down a level (Page Down)">▼</button>`;
  const range = el.querySelector('input'), stops = el.querySelector('.stops'), svg = el.querySelector('svg'), shaft = el.querySelector('.shaft'), now = el.querySelector('.now');
  const fold = on => { el.classList.toggle('open', on); now.setAttribute('aria-expanded', String(on)); }; // on a phone the list opens from one button
  const at = z => R + (fx.top - z) / (fx.top - fx.deepest) * (H - 2 * R);

  function draw() {
    const L = fx.levels;
    H = Math.max(L.length * GAP, PHONE.matches ? 0 : Math.min(290, innerHeight - 570));
    const ys = spread(L.map(l => at(l.z)), GAP, H - R);
    shaft.style.height = `${H}px`;
    stops.innerHTML = L.map((l, i) => {
      let room = 3; const many = l.lines.filter(x => (room -= x.pill ? 2 : 1) >= 0); // what the row has space for
      const tag = l.street ? 'Street' : many.length ? many.map(x => (x.pill ? `<b class="pill" style="background:${esc(x.color)}">${esc(x.n)}</b>` : `<b style="background:${esc(x.color)}"${DARK_TEXT.has(x.n) ? ' class="dark"' : ''}>${esc(x.n)}</b>`)).join('') + (many.length < l.lines.length ? `<em>+${l.lines.length - many.length}</em>` : '') : 'Hall';
      return `<button data-i="${i}" style="top:${ys[i] - R}px;height:${GAP}px" title="${esc(l.name)}${l.street ? '' : `, ${levelTick(l.z)} ft`}"><span>${tag}</span><small>${l.street ? '' : levelTick(l.z)}</small></button>`;
    }).join('');
    svg.innerHTML = `<path d="M7 ${R}V${H - R}"/>` + L.map((l, i) => `<path d="M2 ${at(l.z)}H12L20 ${ys[i]}"/>`).join('');
    svg.setAttribute('height', H);
    range.max = fx.top - fx.deepest; range.style.height = `${H - 2 * R + 14}px`; range.style.top = `${R - 7}px`;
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
    const key = `${fx.view}|${fx.focusZ}|${fx.cutZ}|${fx.view === 'walk' ? Math.round(fx.playerZ()) : ''}`;
    if (!force && key === shown) return; shown = key;
    range.value = fx.cutZ === null ? 0 : fx.top - fx.cutZ;
    const c = current();
    stops.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === c)));
    const row = stops.children[c]; now.innerHTML = row ? row.innerHTML : 'Levels';
    el.querySelector('[data-step="-1"]').disabled = c === 0; el.querySelector('[data-step="1"]').disabled = c === fx.levels.length - 1;
  }
  function to(i) { const l = fx.levels[i]; if (!l) return; fx.goLevel(l); sync(true); }
  const step = d => { const c = current(); to(c < 0 ? (d > 0 ? 1 : 0) : Math.min(fx.levels.length - 1, Math.max(0, c + d))); };
  el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b === now) { fold(!el.classList.contains('open')); return; }
    fold(false);
    if (b.dataset.step) step(Number(b.dataset.step)); else to(Number(b.dataset.i));
  });
  range.addEventListener('input', () => {
    let z = fx.top - Number(range.value);
    const snap = [fx.top, ...fx.levels.filter(l => !l.street).map(l => l.z + 6)].find(s => Math.abs(s - z) <= 1.5); // settle on a level
    if (snap !== undefined) z = snap;
    const was = fx.view; fx.setCut(z); if (fx.view !== was) onView(fx.view); sync(true);
  });
  addEventListener('resize', () => fx && draw());
  addEventListener('pointerdown', e => { if (!el.contains(e.target)) fold(false); }, true);
  return { bind(next) { fx = next; fold(false); draw(); }, sync, step };
}
