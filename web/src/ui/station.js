// Station UI: drawing modes, section controls, detail panel, hover tooltip, onboarding.
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CLS = { sourced: 'Sourced', derived: 'Derived', estimated: 'Estimated', artistic: 'Artistic', planned: 'Planned' };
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
export function createStationUI(fx, { refLinks, onView }) {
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
  function open(d) {
    const facts = d.facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
    const refs = d.refs.length ? `<div class="refs"><span>Sources</span> ${refLinks(d.refs)}</div>` : '';
    // where "Teleport here" lands: the clicked floor, else the room, else a station box's platform
    const land = d.room || (d.part?.rooms || []).map(id => fx.nav.byId.get(id)).find(r => r?.kind === 'platform');
    const tp = d.spot || land ? '<button data-act="walk">Teleport here</button>' : '';
    const acts = tp || d.room ? `<div class="acts">${tp}${d.room ? `<button data-act="secv">Section across</button><button data-act="secu">Section along</button>${d.room.ramp ? '' : '<button data-act="plan">Plan of this level</button>'}` : ''}</div>` : '';
    panel.innerHTML = `<button class="x" aria-label="Close">×</button>
      ${d.line?.routes?.length ? `<div class="bul">${d.line.routes.map(r => `<span class="chip" style="background:${esc(d.line.color)}">${esc(r)}</span>`).join('')}</div>` : ''}
      <h3>${esc(d.title)}</h3><span class="cls ${esc(d.cls)}">${CLS[d.cls] || esc(d.cls)}</span>${acts}
      ${d.text ? `<p>${esc(d.text)}</p>` : ''}${facts ? `<dl>${facts}</dl>` : ''}${refs}`;
    panel.hidden = false;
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
  function close() { panel.hidden = true; fx.select(null); }

  // hover tooltip
  const tip = $('tip');
  function hover(d, x, y) {
    if (!d) { tip.hidden = true; return; }
    tip.innerHTML = `<b>${esc(d.title)}</b>${d.facts[0] ? ` <span>${esc(d.facts[0][1])}</span>` : ''}`;
    tip.style.left = `${x + 14}px`; tip.style.top = `${y + 14}px`; tip.hidden = false;
  }

  // onboarding: four short steps, once (v2: the cut slider)
  const STEPS = [
    ['views', 'Four drawings of one place', 'Axon to see it all, Section to cut through the ground, Plan for one level, Walk to go inside.'],
    ['cut', 'Cut through the ground', 'Slide the cut down from the street to the deepest tunnel. It settles on each platform level.'],
    TOUCH ? ['stage', 'Tap anything', 'You’ll see what it is, how deep it is and where the data comes from. Pinch to zoom in on it.']
      : ['stage', 'Click anything', 'You’ll see what it is, how deep it is and where the data comes from. Double-click to zoom to it.'],
    ['t-truth', 'What’s real?', 'Truth mode dashes everything we estimated and fades what we added for atmosphere.'],
  ];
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
      const r = id === 'stage' ? { left: innerWidth / 2 - 160, bottom: innerHeight / 2, top: innerHeight / 2 } : el.getBoundingClientRect();
      box.innerHTML = `<div class="n">${i + 1} of ${STEPS.length}</div><b>${h}</b><p>${t}</p><div class="acts"><button data-k="skip">Skip</button><button data-k="next" class="pri">${i === STEPS.length - 1 ? 'Start exploring' : 'Next'}</button></div>`;
      box.hidden = false;
      const top = r.bottom + 12 + 200 > innerHeight ? Math.max(12, r.top - 190) : r.bottom + 12;
      box.style.left = `${Math.min(innerWidth - 300 - 64, Math.max(12, r.left))}px`; // clear of the nav rail box.style.top = `${top}px`;
      box.querySelector('[data-k=next]').onclick = () => { i++; show(); };
      box.querySelector('[data-k=skip]').onclick = () => { i = STEPS.length; show(); };
      onEsc = () => { i = STEPS.length; show(); };
    };
    show();
  }
  return { showView, open, close, hover, onboard };
}
