// The provenance layer's switch and legend. The legend works both ways: pick a kind to find everything known that way
// (the rest of the drawing mutes), and pick a thing in the drawing to see its kind lit in the legend.
const $ = id => document.getElementById(id);

export function createProvenance({ kinds, onChange }) {
  const btn = $('t-truth'), legend = $('legend'), rows = new Map();
  let on = false, only = null;
  for (const b of legend.querySelectorAll('[data-kind]')) rows.set(b.dataset.kind, b);
  const key = () => (on ? only || 'all' : null);
  function sync() {
    btn.setAttribute('aria-pressed', String(on));
    document.body.classList.toggle('truth', on);
    legend.classList.toggle('picking', !!only);
    for (const [k, b] of rows) b.setAttribute('aria-pressed', String(only === k));
    onChange(key());
  }
  function count() {
    const n = kinds();
    for (const [k, b] of rows) b.querySelector('.n').textContent = n ? (n[k] || 0) : '';
  }
  btn.addEventListener('click', () => { on = !on; if (!on) only = null; else count(); sync(); });
  legend.addEventListener('click', e => {
    const b = e.target.closest('[data-kind]'); if (!b) return;
    only = only === b.dataset.kind ? null : b.dataset.kind; sync();
  });
  return {
    get key() { return key(); },
    count,
    // the kind of whatever is picked or hovered in the drawing, lit in the legend
    mark(kind) { for (const [k, b] of rows) b.classList.toggle('hit', k === kind); },
  };
}
