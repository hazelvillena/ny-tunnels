// Sources: every record behind the drawing, grouped by use, in a modal (ui/modal.js).
import { esc } from '../core/html.js';
import { SRC } from '../sources.js';
import { modal } from './modal.js';

const GROUPS = [['in use', 'In use in this prototype'], ['planned', 'Planned'], ['reference', 'Visual reference only']];

export function createSources(el) {
  const m = modal(el);
  el.innerHTML = `<button class="x" aria-label="Close sources">×</button><h2>Sources</h2>
    <p class="sub">Every line in the drawing is either sourced, derived by a rule, estimated, or artistic. These are the records behind it.</p>
    <p><a class="btn sheet" href="./specimens.html">Reference sheet: every part beside its photo →</a></p>` +
    GROUPS.map(([k, h]) => `<h3>${h}</h3>` + Object.values(SRC).filter(s => s.status === k).map(s =>
      `<div class="src"><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.t)}</a><div>${esc(s.pub)} · ${esc(s.lic)}</div><div>${esc(s.use)}</div></div>`).join('')).join('');
  el.querySelector('.x').addEventListener('click', m.close);
  return m;
}
