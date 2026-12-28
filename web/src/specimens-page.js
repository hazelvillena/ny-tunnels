// Reference sheet (docs/typology-protocol.md): every typology type, drawn alone by the station's own kit
// (station/specimens.js), beside its reference photo, with its size, confidence, sources and review status.
import { esc, classLabel } from './core/html.js';
import { createPlates } from './render/plate.js';
import { SPECIMEN } from './station/specimens.js';
import { typeInfo } from './station/types.js';

const $ = id => document.getElementById(id);
const title = key => key[0].toUpperCase() + key.slice(1).replace(/_/g, ' ');
const { draw, dispose } = createPlates(480, 360); // card image px, 4:3

const links = refs => refs.map(s => s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title || s.id)}</a>` : esc(s.title || s.id)).join(' · ');

function card(fam, t, spec) {
  const obj = SPECIMEN[fam]?.(t, spec), info = typeInfo(t), p = t.photo?.license && t.photo;
  const drawing = obj ? `<img src="${draw(obj)}" alt="${esc(t.name)}, as drawn">` : '<div class="none">Not drawn yet</div>';
  const photo = p ? `<img src="./img/ref/${esc(fam)}/${esc(t.id)}.jpg" alt="${esc(t.name)}, photographed" loading="lazy">` : '<div class="none">No reference photo yet</div>';
  const facts = [...info.facts.filter(([k]) => k !== 'Type'), ['Confidence', classLabel(info.cls)],
    ['Checked', t.review ? `${esc(t.review.date)}, against ${p ? 'the photo' : 'its note'}: ${esc(t.review.found)}` : '<span class="flag">Not yet</span>']];
  return `<article class="card" id="${esc(fam)}-${esc(t.id)}">
    <div class="pair"><figure>${drawing}<figcaption>Drawing</figcaption></figure><figure class="photo">${photo}<figcaption>Photo</figcaption></figure></div>
    <div class="bd"><h3>${esc(t.name)}</h3>${t.note ? `<p class="note">${esc(t.note)}</p>` : ''}
      <dl>${facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${k === 'Checked' ? v : esc(v)}</dd>`).join('')}</dl>
      ${info.refs.length ? `<p class="refs">Sources: ${links(info.refs)}</p>` : ''}
      ${p ? `<p class="credit">Photo: ${esc(p.credit)}, ${esc(p.license)}, <a href="${esc(p.page)}" target="_blank" rel="noopener">Wikimedia Commons</a></p>` : ''}
    </div></article>`;
}

const registry = await fetch('./data/complexes/index.json').then(r => r.json());
const spec = await fetch(`./data/complexes/${registry.complexes[0].file}`).then(r => r.json());
const fams = Object.entries(spec.types).map(([fam, types]) => [fam, Object.values(types)]);
const all = fams.flatMap(([, ts]) => ts);
const photos = all.filter(t => t.photo?.license).length, checked = all.filter(t => t.review).length;
$('stats').innerHTML = `${all.length} types · ${checked} checked by eye · ${photos} of them against a photo` +
  (all.length - photos ? ` · <span class="todo">${all.length - photos} still need a photo</span>` : '');
$('index').innerHTML = fams.map(([fam, ts]) => `<a href="#${esc(fam)}">${esc(title(fam))}<span>${ts.length}</span></a>`).join('');
$('sheet').innerHTML = fams.map(([fam, ts]) => `<section id="${esc(fam)}"><h2>${esc(title(fam))}</h2><div class="grid">${ts.map(t => card(fam, t, spec)).join('')}</div></section>`).join('');
dispose();
