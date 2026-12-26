// Find a station: type a name, a street or a line; arrows and Enter pick, "/" opens it from anywhere.
import { esc } from '../core/html.js';
import { DARK_TEXT } from '../theme.js';
import { findStations } from '../data/find.js';

export function createSearch(input, list, { index, colorFor, suggest, onPick }) {
  let found = [], at = 0;
  const chip = r => `<i class="${DARK_TEXT.has(r) ? 'dark' : ''}" style="background:${esc(colorFor(r))}">${esc(r)}</i>`;
  function show() {
    const q = input.value.trim(); found = q ? findStations(index, q) : suggest(); at = 0;
    list.innerHTML = found.length ? (q ? '' : '<li class="k" role="presentation">Drawn stations to start with</li>') + found.map((e, i) => `<li role="option" id="find-${i}" data-i="${i}" aria-selected="${i === 0}">
      <span><b>${esc(e.name)}</b><small>${esc([...e.also.slice(0, 1), e.boro].join(' · '))}${e.id ? '' : ' · on the map'}</small></span><span class="bul">${e.routes.slice(0, 6).map(chip).join('')}${e.routes.length > 6 ? `<em>+${e.routes.length - 6}</em>` : ''}</span></li>`).join('')
      : `<li class="k" role="presentation">No station matches “${esc(q)}”</li>`;
    list.hidden = false; input.setAttribute('aria-expanded', 'true'); mark();
  }
  function mark() {
    list.querySelectorAll('[role=option]').forEach((o, i) => o.setAttribute('aria-selected', String(i === at)));
    const o = list.querySelector(`#find-${at}`); o?.scrollIntoView({ block: 'nearest' });
    if (o) input.setAttribute('aria-activedescendant', o.id); else input.removeAttribute('aria-activedescendant');
  }
  const hide = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); };
  function pick(i) { const e = found[i]; if (!e) return; input.value = ''; hide(); input.blur(); onPick(e); }
  input.addEventListener('focus', show); input.addEventListener('input', show); input.addEventListener('blur', hide);
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (found.length) { at = (at + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length; mark(); } }
    else if (e.key === 'Enter') pick(at);
    else if (e.key === 'Escape') { input.value = ''; hide(); input.blur(); e.stopPropagation(); }
  });
  list.addEventListener('pointerdown', e => e.preventDefault()); // keep the field focused until the click lands
  list.addEventListener('click', e => { const o = e.target.closest('[role=option]'); if (o) pick(Number(o.dataset.i)); });
  return { focus: () => input.focus() };
}
