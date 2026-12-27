// The station panel: one press on the station's name for its next trains, next stops and exits. On the map it tells
// what the city drawing holds. A panel under the name on a desktop, a sheet you can flick away on a phone.
import { esc } from '../core/html.js';
import { DARK_TEXT } from '../theme.js';
import { exitsOf } from '../data/exits.js';

const TABS = [['trains', 'Trains'], ['stops', 'Next stops'], ['exits', 'Exits']];
const plain = k => k.replace(/^Next (to )?/, (m, to) => to || '').replace(/^./, c => c.toUpperCase()); // "Next uptown" -> "Uptown": the tab says next

export function createPlace(el, { data, colorFor, neighbours, onNext, onOpenPanel, onView, city, station }) {
  const box = el.querySelector('.in'), buttons = ['where', 'where-city'].map(id => document.getElementById(id));
  let fx = null, timer = 0, exits = [], next = [], tab = 'trains';
  const chip = r => `<i class="${DARK_TEXT.has(r) ? 'dark' : ''}" style="background:${esc(colorFor(r))}">${esc(r)}</i>`;
  const facts = l => `<dl>${l.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;

  const body = {
    trains() {
      const now = fx.departures(), many = new Set(fx.lines.map(l => l.station)).size > 1; // a complex of several stations names each
      return `<span id="live" class="note" hidden></span><ul class="trains">${now ? now.map(({ line, rows }) => `<li><span class="bul">${line.routes.slice(0, 4).map(chip).join('')}</span><span>${many && line.station ? `<em>${esc(line.station)}</em>` : ''}${rows.map(([k, v]) => `<small>${esc(plain(k))}</small> ${esc(v)}`).join('<br>')}</span></li>`).join('')
        : '<li><small>Times show here when the MTA’s live feed answers.</small></li>'}</ul>`;
    },
    stops: () => `<div class="stops">${next.map(n => `<button data-next="${esc(n.stop.id)}">${n.routes.slice(0, 4).map(r => chip(r.name)).join('')}<span>${esc(n.stop.name)}</span></button>`).join('')}</div>`,
    exits: () => `<ul class="ways">${exits.map((x, i) => `<li><button data-exit="${i}"><span>${esc(x.street || x.kind)}</span><small>${esc(x.street ? `${x.kind} · ${x.way}` : x.way)}</small></button></li>`).join('')}</ul>`,
  };
  function show(name) {
    tab = name;
    box.querySelectorAll('[role=tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    box.querySelector('.tab').innerHTML = body[tab](); if (tab === 'trains') fx.liveBadge();
  }
  function drawStation() {
    const s = fx.spec, seen = new Set(Object.values(s.lines).map(l => l.stop)); next = [];
    for (const l of fx.lines) for (const n of neighbours(l.stop)) if (!seen.has(n.stop.id)) { seen.add(n.stop.id); next.push(n); }
    exits = exitsOf(s);
    box.innerHTML = `<h2>${esc(s.name)}</h2>${s.blurb ? `<p>${esc(s.blurb)}</p>` : ''}
      <div class="tabs" role="tablist" aria-label="${esc(s.name)}">${TABS.filter(([k]) => k !== 'exits' || exits.length).map(([k, t]) => `<button role="tab" data-tab="${k}">${t}</button>`).join('')}</div><div class="tab" role="tabpanel"></div>${facts(station())}`;
    show(tab === 'exits' && !exits.length ? 'trains' : tab);
    timer = setInterval(() => { if (tab === 'trains') show('trains'); }, 10000);
  }
  function drawCity() {
    box.innerHTML = `<h2>New York, underground</h2><p>Every subway line at its estimated depth. Press a station: a red dot is drawn inside, a white one is not yet.</p>${facts(city().facts)}`;
  }
  function open() {
    onOpenPanel(); clearInterval(timer);
    if (document.body.classList.contains('mode-station')) drawStation(); else drawCity();
    el.hidden = false; el.style.transform = ''; box.scrollTop = 0; buttons.forEach(b => b.setAttribute('aria-expanded', 'true'));
  }
  function close() {
    clearInterval(timer); if (el.hidden) return;
    const back = el.contains(document.activeElement); el.hidden = true;
    buttons.forEach(b => b.setAttribute('aria-expanded', 'false'));
    if (back) buttons.find(b => !b.hidden)?.focus();
  }
  buttons.forEach(b => b.addEventListener('click', () => (el.hidden ? open() : close())));
  el.querySelector('.x').addEventListener('click', close);
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.next) { close(); onNext(b.dataset.next); }
    else if (b.dataset.tab) show(b.dataset.tab);
    else if (b.dataset.exit) { const x = exits[Number(b.dataset.exit)]; close(); fx.showExit(x.e, `${x.kind}${x.street ? `, ${x.street}` : ''}`); onView('axon'); }
  });
  // flick the sheet down to put it away
  let from = null;
  el.addEventListener('touchstart', e => { from = box.scrollTop <= 0 ? e.touches[0].clientY : null; }, { passive: true });
  el.addEventListener('touchmove', e => { if (from !== null) el.style.transform = `translateY(${Math.max(0, e.touches[0].clientY - from)}px)`; }, { passive: true });
  el.addEventListener('touchend', e => { if (from !== null && e.changedTouches[0].clientY - from > 70) close(); el.style.transform = ''; from = null; });
  return { bind(next) { fx = next; close(); }, open, close };
}
