// Reference sheet (docs/typology-protocol.md): every typology type, drawn alone by the station's own kit
// (station/specimens.js), beside its reference photo, with its size, confidence, sources and review status.
import * as THREE from 'three';
import { T } from './theme.js';
import { esc, classLabel } from './core/html.js';
import { ISO } from './kit/geom.js';
import { lineMats } from './ink.js';
import { createOutline } from './render/outline.js';
import { SPECIMEN } from './station/specimens.js';
import { typeInfo } from './station/types.js';

const W = 480, H = 360, PAD = 1.12; // card image px (4:3) and margin around the drawing
const $ = id => document.getElementById(id);
const title = key => key[0].toUpperCase() + key.slice(1).replace(/_/g, ' ');

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(2); renderer.setSize(W, H);
const outline = createOutline(renderer, { ink: T.ink, accent: T.accent });
for (const m of lineMats) m.resolution.set(W * 2, H * 2);
const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1e4);

// frame `obj` in an isometric view, as the station is seen, and return the picture
function draw(obj) {
  obj.traverse(o => o.layers.enable(1));
  scene.add(obj); obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj), c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length();
  cam.position.copy(c).addScaledVector(ISO.clone().normalize(), r * 2); cam.lookAt(c); cam.updateMatrixWorld(true);
  const lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate(), p = new THREE.Vector3();
  for (let i = 0; i < 8; i++) {
    p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(cam.matrixWorldInverse);
    lo.min(p); hi.max(p);
  }
  const cx = (lo.x + hi.x) / 2, cy = (lo.y + hi.y) / 2, half = Math.max((hi.x - lo.x) / 2, (hi.y - lo.y) / 2 * W / H) * PAD;
  Object.assign(cam, { left: cx - half, right: cx + half, top: cy + half * H / W, bottom: cy - half * H / W, near: -hi.z - r, far: -lo.z + r });
  cam.updateProjectionMatrix();
  renderer.setClearColor(T.bg, 1); renderer.render(scene, cam);
  outline.render(scene, cam, 1, H / (2 * half * H / W));
  const url = renderer.domElement.toDataURL('image/png');
  scene.remove(obj);
  return url;
}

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
renderer.dispose();
