// Station UI: drawing modes, section controls, detail panel, hover tooltip, onboarding.
import { esc, classLabel } from '../core/html.js';
const $ = id => document.getElementById(id);
const HINT = {
  axon: 'Drag to move · scroll to zoom · click anything to read it · double-click to zoom to it',
  section: 'A cut through the ground. Drag sideways to travel along it · switch the cut line above',
  plan: 'One level from above. Pick a level on the depth strip',
  walk: 'WASD or arrows to walk · Shift runs · click a floor to go there · Shift-click a found place to jump',
};

// touch: the same hints in finger verbs
const TOUCH = matchMedia('(pointer:coarse)').matches;
const HINT_TOUCH = {
  axon: 'Drag to move · pinch to zoom · two fingers to turn · tap anything to read it',
  section: 'Drag sideways to travel along the cut · pick another cut line below',
  plan: 'One level from above · pinch to zoom · tap a level on the strip',
  walk: 'Tap a floor to walk there',
};
export function createStationUI(fx, { refLinks, onView, onPick }) {
  const views = $('views');
  function showView(name) {
    hover(null);
    views.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === name)));
    $('secbar').hidden = name !== 'section';
    $('emotes').hidden = name !== 'walk';
    document.body.dataset.view = name;
    $('hint').textContent = (TOUCH ? HINT_TOUCH : HINT)[name];
    onView?.(name);
  }
  views.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; fx.setView(b.dataset.view); showView(b.dataset.view); });
  // cut lines come from the station's data (streets that cross its boxes, or the layout's own list)
  $('secbar').innerHTML = '<span>Cut along</span>' + fx.sections.map((c, i) => `<button data-axis="${esc(c.axis)}" data-at="${Number(c.at)}" aria-pressed="${i === 0}">${esc(c.name)}</button>`).join('');
  $('secbar').addEventListener('click', e => {
    const b = e.target.closest('button[data-axis]'); if (!b) return;
    $('secbar').querySelectorAll('button[data-axis]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    fx.setView('section', { axis: b.dataset.axis, at: Number(b.dataset.at) });
  });

  // detail panel
  const panel = $('detail');
  // `at` () => {x, y} | null: the picked spot on screen. The card is a callout beside it, its pointer on it, following
  // it while open; on a phone it is a sheet at the bottom that moves to the top when it would cover the spot
  const PHONE = matchMedia('(max-width:700px)');
  let anchor = null, picked = null;
  function open(d, at = null) {
    picked = d.cls; onPick?.(picked);
    const facts = d.facts.filter(([, v]) => v !== d.title).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join(''); // the title already names it
    const refs = d.refs.length ? `<div class="refs"><span>Sources</span> ${refLinks(d.refs)}</div>` : '';
    // where "Teleport here" lands: the clicked floor, else the room, else a station box's platform
    const land = d.room || (d.part?.rooms || []).map(id => fx.nav.byId.get(id)).find(r => r?.kind === 'platform');
    const tp = d.spot || land ? '<button data-act="walk">Teleport here</button>' : '';
    const acts = tp || d.room ? `<div class="acts">${tp}${d.room ? `<button data-act="secv">Section across</button><button data-act="secu">Section along</button>${d.room.ramp ? '' : '<button data-act="plan">Plan of this level</button>'}` : ''}</div>` : '';
    panel.innerHTML = `<div class="in"><button class="x" aria-label="Close">×</button>
      ${d.line?.routes?.length ? `<div class="bul">${d.line.routes.map(r => `<span class="chip" style="background:${esc(d.line.color)}">${esc(r)}</span>`).join('')}</div>` : ''}
      <h3>${esc(d.title)}</h3><span class="cls ${esc(d.cls)}">${classLabel(d.cls)}</span>
      ${d.text ? `<p>${esc(d.text)}</p>` : ''}${facts ? `<dl>${facts}</dl>` : ''}${refs}${acts}</div>`;
    panel.hidden = false; panel.classList.remove('flip', 'callout'); panel.style.left = panel.style.top = '';
    anchor = at;
    const p = at?.();
    if (PHONE.matches) { const r = panel.getBoundingClientRect(); if (p && p.y > r.top - 24) panel.classList.add('flip'); }
    else follow();
    panel.querySelector('.x').onclick = close;
    panel.querySelectorAll('[data-act]').forEach(b => b.onclick = () => {
      const a = b.dataset.act;
      if (a === 'walk') { if (d.spot) fx.teleportTo(d.spot); else fx.walkHere(land); showView('walk'); close(); }
      if (a === 'secv' || a === 'secu') {
        // "across" cuts perpendicular to the room's long side
        const r = d.room.rect, longU = r[2] - r[0] > r[3] - r[1];
        const axis = (a === 'secv') === longU ? 'u' : 'v';
        fx.sectionAt(d.room, axis); showView('section');
        $('secbar').querySelectorAll('button[data-axis]').forEach(x => x.setAttribute('aria-pressed', 'false'));
      }
      if (a === 'plan') { fx.setView('plan'); fx.setLevel(d.room.z); showView('plan'); }
      close();
    });
  }
  // the callout takes the free spot nearest the pick: beside it, else slid up or down, clear of every control
  const CONTROLS = '#top,#tools>*,#views,#secbar,#hud>*,#maps,#compass,#navc,#cut,#hint,#profile';
  let rects = [], rectsAt = -1e9;
  function follow() {
    if (panel.hidden || !anchor || PHONE.matches) return;
    const p = anchor(), G = 18, M = 12, clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    panel.classList.add('callout'); panel.classList.toggle('off', !p);
    if (!p) return;
    const now = performance.now();
    if (now - rectsAt > 250) {
      rectsAt = now;
      rects = [...document.querySelectorAll(CONTROLS)].filter(el => el.checkVisibility()).map(el => el.getBoundingClientRect()).filter(r => r.width);
    }
    const { width: w, height: h } = panel.getBoundingClientRect();
    const hit = (x, y) => rects.reduce((a, r) => a + Math.max(0, Math.min(x + w, r.right) - Math.max(x, r.left)) * Math.max(0, Math.min(y + h, r.bottom) - Math.max(y, r.top)), 0);
    let best = null;
    for (const right of [true, false]) {
      const fits = right ? p.x + G + w <= innerWidth - M : p.x - G - w >= M, x = clamp(right ? p.x + G : p.x - G - w, M, innerWidth - w - M);
      // the natural spot, then just clear of each control above or below it
      for (const y0 of [p.y - 36, ...rects.flatMap(r => [r.bottom + M, r.top - h - M])]) {
        const y = clamp(y0, M, innerHeight - h - M), cost = hit(x, y) * 4 + Math.abs(y - (p.y - 36)) + (right ? 0 : 40) + (fits ? 0 : 5000);
        if (!best || cost < best.cost) best = { x, y, right, cost };
      }
    }
    panel.style.left = `${best.x}px`; panel.style.top = `${best.y}px`;
    panel.classList.toggle('tail-r', !best.right); panel.style.setProperty('--ty', `${clamp(p.y - best.y, 14, h - 14)}px`);
  }
  function close() { panel.hidden = true; anchor = null; picked = null; onPick?.(null); fx.select(null); }

  // hover tooltip
  const tip = $('tip');
  function hover(d, x, y) {
    onPick?.(d ? d.cls : picked);
    if (!d) { tip.hidden = true; return; }
    const f = d.facts.find(([, v]) => v !== d.title);
    tip.innerHTML = `<b>${esc(d.title)}</b>${f ? ` <span>${esc(f[1])}</span>` : ''}`;
    tip.style.left = `${x + 14}px`; tip.style.top = `${y + 14}px`; tip.hidden = false;
  }

  // onboarding: four short steps, once (v2: the cut slider)
  const STEPS = [
    ['views', 'Four drawings of one place', 'Axon to see it all, Section to cut through the ground, Plan for one level, Walk to go inside.'],
    ['cut', 'Cut through the ground', 'Slide the cut down from the street to the deepest tunnel. It settles on each platform level.'],
    TOUCH ? ['stage', 'Tap anything', 'You’ll see what it is, how deep it is and where the data comes from. Pinch to zoom in on it.']
      : ['stage', 'Click anything', 'You’ll see what it is, how deep it is and where the data comes from. Double-click to zoom to it.'],
    ['t-truth', 'How do we know?', 'Colour every part by where it comes from: a public record, a rule, our guess or atmosphere. Pick a kind in its legend to find all of it.'],
  ];
  // a step sits beside its control, never over it or the drawing it explains: a tall control (the cut slider) gets it
  // to one side, a bar above or below; the first side that fits on screen wins. No control: the middle of the screen
  function beside(r, { width: w, height: h }) {
    const G = 12, clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    if (!r) return { left: (innerWidth - w) / 2, top: (innerHeight - h) / 2 };
    const sides = {
      right: { left: r.right + G, top: clamp(r.top + r.height / 2 - h / 2, G, innerHeight - h - G) },
      left: { left: r.left - G - w, top: clamp(r.top + r.height / 2 - h / 2, G, innerHeight - h - G) },
      below: { left: clamp(r.left + r.width / 2 - w / 2, G, innerWidth - w - G), top: r.bottom + G },
      above: { left: clamp(r.left + r.width / 2 - w / 2, G, innerWidth - w - G), top: r.top - G - h },
    };
    const order = r.height > r.width ? ['right', 'left', 'below', 'above'] : ['below', 'above', 'right', 'left'];
    const fits = ({ left, top }) => left >= G && top >= G && left + w <= innerWidth - G && top + h <= innerHeight - G;
    return sides[order.find(k => fits(sides[k])) || order[0]];
  }
  let onEsc = null;
  addEventListener('keydown', e => { if (e.key === 'Escape' && !$('coach').hidden && onEsc) onEsc(); });
  function onboard(force = false) {
    if (!force && localStorage.getItem('nyt-onboarded-2')) return;
    let i = 0;
    const box = $('coach');
    const show = () => {
      if (i >= STEPS.length) { box.hidden = true; document.querySelectorAll('.spot').forEach(e => e.classList.remove('spot')); localStorage.setItem('nyt-onboarded-2', '1'); return; }
      const [id, h, t] = STEPS[i];
      document.querySelectorAll('.spot').forEach(e => e.classList.remove('spot'));
      const el = $(id); if (id !== 'stage') el?.classList.add('spot');
      const r = id === 'stage' ? null : el.getBoundingClientRect();
      box.innerHTML = `<div class="n">${i + 1} of ${STEPS.length}</div><b>${h}</b><p>${t}</p><div class="acts"><button data-k="skip">Skip</button><button data-k="next" class="pri">${i === STEPS.length - 1 ? 'Start exploring' : 'Next'}</button></div>`;
      box.hidden = false;
      const { left, top } = beside(r, box.getBoundingClientRect());
      box.style.left = `${left}px`; box.style.top = `${top}px`;
      box.querySelector('[data-k=next]').onclick = () => { i++; show(); };
      box.querySelector('[data-k=skip]').onclick = () => { i = STEPS.length; show(); };
      onEsc = () => { i = STEPS.length; show(); };
    };
    show();
  }
  return { showView, open, close, follow, hover, onboard };
}
