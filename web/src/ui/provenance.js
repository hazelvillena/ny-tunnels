// The provenance layer's switch and legend. It works both ways: point at a kind, or at a thing in the drawing, and
// everything known that way is ringed while the rest fades; press to keep it so, press again (or the paper) to let go.
const $ = id => document.getElementById(id);

export function createProvenance({ kinds, onChange }) {
  const btn = $('t-truth'), legend = $('legend'), rows = new Map();
  let on = false, only = null, over = null, wait = 0, held = false; // held: picked in the legend, so it outlives the card of a thing you pressed
  for (const b of legend.querySelectorAll('[data-kind]')) rows.set(b.dataset.kind, b);
  const key = () => (on ? over || only || 'all' : null);
  function sync() {
    btn.setAttribute('aria-pressed', String(on));
    document.body.classList.toggle('truth', on);
    legend.classList.toggle('picking', !!(over || only));
    for (const [k, b] of rows) { b.setAttribute('aria-pressed', String(only === k)); b.classList.toggle('hit', over === k); }
    onChange(key());
  }
  function count() {
    const n = kinds();
    for (const [k, b] of rows) b.querySelector('.n').textContent = n ? (n[k] || 0) : '';
  }
  btn.addEventListener('click', () => { on = !on; if (!on) only = over = null; else count(); sync(); });
  // a moment's wait, so crossing the drawing doesn't flash one kind after another
  function point(k) { clearTimeout(wait); if (!rows.has(k)) k = null; wait = setTimeout(() => { if (on && over !== k) { over = k; sync(); } }, 90); }
  for (const [k, b] of rows) for (const [ev, v] of [['pointerenter', k], ['pointerleave', null]]) b.addEventListener(ev, e => { if (e.pointerType !== 'touch') point(v); });
  legend.addEventListener('click', e => {
    const b = e.target.closest('[data-kind]'); if (!b) return;
    only = only === b.dataset.kind ? null : b.dataset.kind; held = !!only; clearTimeout(wait); over = null; sync();
  });
  return {
    get key() { return key(); },
    count, again: () => onChange(key()),
    point, // the kind of what the pointer is on in the drawing; null: none
    // the kind of what you pressed in the drawing; null: its card closed
    pick(kind) { if (!on || (!kind && held)) return; clearTimeout(wait); over = null; only = rows.has(kind) ? kind : null; held = false; sync(); },
    clear() { held = false; this.pick(null); }, // you pressed the paper
  };
}
