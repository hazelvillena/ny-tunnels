// Info cards on the map: a station's depth and its source, or any picked object's record.
import { esc } from '../core/html.js';
import { sheet } from './facts.js';
import { SRC } from '../sources.js';
import { MAPPED, IN_PROGRESS } from '../city.js';
import { depthOf, depthKnown } from '../data/depth.js';
import { levelLong } from '../data/level.js';

export function createCards(c, { colorFor, place, onOpen, onNext }) {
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
    const next = near.length ? `<div class="nexts">${near.slice(0, 5).map(n => `<button data-next="${esc(n.stop.id)}">${esc(n.stop.name)} →</button>`).join('')}</div>` : '';
    const why = depthKnown(s) ? s.depth_note
      : s.depth_src === 'estimated' ? `${s.depth_note}. Informed guess; no published figure found yet.`
      : `Depth by the default rule for a ${s.structure.toLowerCase()} station on the ${s.division} division.`;
    const in_ = MAPPED[s.id];
    showCard(sheet({ title: s.name, routes: s.routes, sub: `${levelLong(s.z)} · ${in_ ? 'drawn inside' : IN_PROGRESS.has(s.id) ? 'in progress' : 'not drawn inside yet'}`, cls: depthOf(s).cls, aside: why,
      pic: in_ ? `<img class="look" src="./img/peek/${esc(place(in_))}.webp" alt="">` : '',
      facts: [['Line', s.line], ['Type', s.structure], ['Position', `MTA GTFS stop ${s.id}`]],
      refs: [s.depth_url ? `<a href="${esc(s.depth_url)}" target="_blank" rel="noopener">Depth source</a>` : '', srcLinks(['mta-gtfs', 'mta-stations'])].filter(Boolean).join(' · '),
      acts: `${in_ ? `<div class="acts"><button data-open="${esc(in_)}">Go inside</button></div>` : ''}${next ? `<h4>Next stops</h4>${next}` : ''}` }, colorFor));
  }
  function refLinks(refs) {
    return refs.map(r => SRC[r.id] ? `<a href="${esc(SRC[r.id].url)}" target="_blank" rel="noopener">${esc(SRC[r.id].t)}</a>`
      : r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.title || r.id)}</a>` : `<span>${esc(r.note || r.title || r.id)}</span>`).join(' · ');
  }
  function infoCard(info) {
    const refs = info.refs ? refLinks(info.refs) : info.src && info.src.length ? srcLinks(info.src) : '';
    showCard(sheet({ title: info.t, text: info.s, cls: info.cls, refs, facts: info.facts }, colorFor));
  }
  const hide = () => { c.style.display = 'none'; };
  return { srcLinks, refLinks, stationCard, infoCard, hide };
}
