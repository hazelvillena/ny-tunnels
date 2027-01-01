// One way to lay out what a thing is: its name, where it is, one line about it, the trains due, two facts worth a glance.
// Everything else, and how it is known, waits under "Details and sources".
import { esc, classLabel } from '../core/html.js';
import { DARK_TEXT } from '../theme.js';

const DEEP = new Set(['Height', 'Size', 'Riders here', 'Room holds', 'Type', 'Floor finish', 'Waiting for', 'Lines', 'Lines here', 'Layout', 'Cars', 'Material', 'Look']); // true, but not what you came to read
export const bullet = (r, color) => `<i class="bu${DARK_TEXT.has(r) ? ' dark' : ''}" style="background:${esc(color)}">${esc(r)}</i>`;
export const known = v => v && !/^unknown$/i.test(v);

// "R · now, R · 4 min" as bullets with their minutes
export function times(text, colorFor) {
  const due = text.split(', ').map(t => t.match(/^(\S+) · (.+)$/));
  return due.every(Boolean) ? `<span class="due">${due.map(([, r, t]) => `<span>${bullet(r, colorFor(r))}${esc(t)}</span>`).join('')}</span>` : esc(text);
}
export const direction = k => k.replace(/^Next (to )?/, (m, to) => to || '').replace(/^./, c => c.toUpperCase()); // "Next uptown" -> "Uptown"
export const board = (rows, colorFor) => `<div class="board">${rows.map(([k, v]) => `<span>${esc(direction(k))}</span>${times(v, colorFor)}`).join('')}</div>`;
const list = l => (l.length ? `<dl>${l.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : '');

export function sheet({ title, sub = '', routes = [], color, text = '', aside = '', facts = [], cls, refs = '', acts = '', pic = '', cheer = '' }, colorFor) {
  const ok = facts.filter(([, v]) => known(v) && v !== title && !text.includes(v)) // what the name or the line already says is not said again
  const where = ok.find(([k]) => k === 'In'), trains = ok.filter(([k]) => /^Next /.test(k));
  const rest = ok.filter(f => f !== where && !trains.includes(f)), main = rest.filter(([k]) => !DEEP.has(k)).slice(0, 2), deep = rest.filter(f => !main.includes(f));
  return `${pic}<header>${routes.length ? `<div class="bul">${routes.map(r => bullet(r, color || colorFor(r))).join('')}</div>` : ''}${cheer ? `<p class="cheer">${esc(cheer)}</p>` : ''}<h3>${esc(title)}</h3>${sub || where ? `<p class="sub">${esc(sub || where[1])}</p>` : ''}</header>
    ${text ? `<p>${esc(text)}</p>` : ''}${trains.length ? board(trains, colorFor) : ''}${list(main)}${acts}
    <details><summary>Details and sources</summary><span class="cls ${esc(cls)}">${classLabel(cls)}</span>${aside ? `<p>${esc(aside)}</p>` : ''}${list(deep)}${refs ? `<p class="refs">${refs}</p>` : ''}</details>`;
}
