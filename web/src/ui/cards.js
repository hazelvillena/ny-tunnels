// Info cards on the map: a station's depth and its source, or any picked object's record.
import { DARK_TEXT } from '../theme.js';
import { esc, classLabel } from '../core/html.js';
import { SRC } from '../sources.js';
import { MAPPED, IN_PROGRESS } from '../city.js';
import { depthOf, depthKnown } from '../data/depth.js';

export function createCards(c, { colorFor, onOpen, onNext }) {
  c.addEventListener('click', e => { const b = e.target.closest('[data-open]'); if (b) onOpen(b.dataset.open); const n = e.target.closest('[data-next]'); if (n) onNext(n.dataset.next); });
  function srcLinks(ids) {
    return ids.filter(id => SRC[id]).map(id => `<a href="${esc(SRC[id].url)}" target="_blank" rel="noopener">${esc(SRC[id].t)}</a>`).join(' · ');
  }
  function showCard(html) {
    c.innerHTML = `<button class="x" aria-label="Close">×</button>${html}`;
    c.querySelector('.x').addEventListener('click', () => { c.style.display = 'none'; });
    c.style.display = 'block';
  }
  function stationCard(s, near = []) {
    const next = near.length ? `<div class="nexts">Next stops ${near.slice(0, 5).map(n => `<button data-next="${esc(n.stop.id)}">${esc(n.stop.name)} →</button>`).join('')}</div>` : '';
    const chips = s.routes.map(r => `<span class="chip${DARK_TEXT.has(r) ? ' dark' : ''}" style="background:${esc(colorFor(r))}">${esc(r)}</span>`).join('');
    const depthTxt = `${s.z > 0 ? '+' : s.z < 0 ? '−' : ''}${Math.abs(s.z)} ft`;
    const { cls } = depthOf(s);
    const why = depthKnown(s) ? esc(s.depth_note)
      : s.depth_src === 'estimated' ? `${esc(s.depth_note)}. Informed guess; no published figure found yet.`
      : `Default rule for a ${esc(s.structure.toLowerCase())} station on the ${esc(s.division)} division.`;
    const docLink = s.depth_url ? ` <a href="${esc(s.depth_url)}" target="_blank" rel="noopener">source</a>` : '';
    const status = MAPPED[s.id] ? 'Drawn in detail' : IN_PROGRESS.has(s.id) ? 'In progress' : 'Not mapped in detail yet';
    showCard(`<b>${esc(s.name)}</b> ${chips}<br>
      <span>${esc(s.line)} · ${esc(s.structure)} · ${esc(status)}</span><br>
      Depth ${depthTxt}<span class="cls ${cls}">${classLabel(cls)}</span><br><span>${why}${docLink}</span><br>
      ${next}<span style="color:var(--quiet)">Position: MTA GTFS stop ${esc(s.id)} · structure: MTA Stations.</span><br>${srcLinks(['mta-gtfs', 'mta-stations'])}${MAPPED[s.id] ? `<br><button class="btn pri" data-open="${esc(MAPPED[s.id])}">Go down →</button>` : ''}`);
  }
  function refLinks(refs) {
    return refs.map(r => SRC[r.id] ? `<a href="${esc(SRC[r.id].url)}" target="_blank" rel="noopener">${esc(SRC[r.id].t)}</a>`
      : r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.title || r.id)}</a>` : `<span>${esc(r.note || r.title || r.id)}</span>`).join(' · ');
  }
  function infoCard(info) {
    const refs = info.refs ? refLinks(info.refs) : info.src && info.src.length ? srcLinks(info.src) : '';
    showCard(`<b>${esc(info.t)}</b><span class="cls ${info.cls}">${classLabel(info.cls)}</span><div>${esc(info.s)}</div>${refs ? '<div>' + refs + '</div>' : ''}`);
  }
  const hide = () => { c.style.display = 'none'; };
  return { srcLinks, refLinks, stationCard, infoCard, hide };
}
