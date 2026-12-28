// The knife laid on its side, for Section on a phone: the station from end to end, its platforms in their lines' colours,
// and the red line where it is cut. Slide a finger along it and the cut follows. A wide screen has the plans for this
// (ui/lift.js).
import { esc } from '../core/html.js';

export function createSlice(el, { onMove }) {
  let fx = null, axis = '', on = null;
  el.innerHTML = '<div class="bands"></div><div class="bands"><div class="knife"></div></div>';
  const bands = el.children[0], knife = el.querySelector('.knife');
  const ends = () => { const [a, b, c, d] = fx.plate; return fx.sec.axis === 'v' ? [b, d] : [a, c]; };
  const pct = x => { const [lo, hi] = ends(); return Math.max(0, Math.min(100, (x - lo) / (hi - lo) * 100)); };
  function sync() {
    if (!fx || fx.view !== 'section') return;
    if (axis !== fx.sec.axis) {
      axis = fx.sec.axis; const k = axis === 'v' ? 1 : 0;
      bands.innerHTML = fx.levels.flatMap((l, i) => l.rooms.filter(r => r.kind === 'platform').map(r => `<i style="left:${pct(r.rect[k]).toFixed(1)}%;right:${(100 - pct(r.rect[k + 2])).toFixed(1)}%;top:${((i + 0.5) / fx.levels.length * 100).toFixed(0)}%;background:${esc(fx.spec.lines[r.line]?.color || 'var(--quiet)')}"></i>`)).join('');
    }
    knife.style.left = `${pct(fx.sec.at).toFixed(2)}%`; el.setAttribute('aria-valuenow', String(Math.round(pct(fx.sec.at))));
  }
  const to = e => { const r = bands.getBoundingClientRect(), [lo, hi] = ends(); fx.moveSection(lo + Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (hi - lo)); sync(); onMove(); };
  el.addEventListener('pointerdown', e => { on = e.pointerId; el.setPointerCapture(on); to(e); });
  el.addEventListener('pointermove', e => { if (on === e.pointerId) to(e); });
  for (const ev of ['pointerup', 'pointercancel']) el.addEventListener(ev, () => { on = null; });
  return { bind(next) { fx = next; axis = ''; sync(); }, sync };
}
