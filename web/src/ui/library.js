// The Library: what the app draws and what it draws with, each kind in one grid on one sheet of paper. Illustrations,
// hung like prints: press one to see it large, keep it or go inside (pictures from tools/illustrate.mjs). Trains at one scale;
// stations at one scale (pictures from tools/plates.mjs); New Yorkers, who walk when you point at them; and the parts,
// drawn by the station's own kit. Press a thing to see it large with its facts; press a station to go there.
import { DARK_TEXT } from '../theme.js';
import { esc, classLabel } from '../core/html.js';
import { CARS, TRAIN_SOURCES } from '../trains.js';
import { ROUTE_ALIAS } from '../data/routes.js';
import { PERSONAS, dress } from '../people/cast.js';
import { drawFrame, W as PW, H as PH, PX_PER_FT, GROUND, FACINGS } from '../people/pixel.js';
import { modal } from './modal.js';
import '../styles/library.css';

const CAR_SPAN = 72, STEP = 150; // ft across a car's picture; ms a walking frame lasts
// what the real side sign shows, where ours always has the bullet
const SIGN = { roll: 'the coloured bullet, on a roll', colour: 'the coloured bullet, on a screen', led: 'the letter or number in lights of one colour', lcd: 'the letter or number in one colour' };
const ftIn = h => `${Math.floor(h)} ft ${Math.round((h % 1) * 12)} in`;

export function createLibrary(el, { colorFor, srcLinks, stations, routesOf, onOpen }) {
  const m = modal(el), built = new Map(); let plates = null, spec = null, tab = 'art', walking = null, art = [], shown = 0;
  const chip = n => `<i class="chip${DARK_TEXT.has(n) ? ' dark' : ''}" style="background:${esc(colorFor(n))}">${esc(n)}</i>`;
  const item = ({ pic, name, line = '', facts = [], note = '', id = '', under = '' }) => `<button type="button" class="it" aria-expanded="false" data-id="${esc(id)}"><span class="pic">${pic}</span><b>${esc(name)}</b><span class="by">${line}</span>${under ? `<span class="under">${esc(under)}</span>` : ''}
    ${facts.length || note ? `<span class="more">${note ? `<em>${esc(note)}</em>` : ''}${facts.map(([k, v]) => `<span><u>${esc(k)}</u>${esc(v)}</span>`).join('')}</span>` : ''}</button>`;
  const drawer = async () => (plates ??= (await import('../render/plate.js')).createPlates(480, 340));

  const TABS = {
    art: { name: 'Illustrations', sub: 'Stations drawn large, each in its own floor, walls and columns. Press one to look closer or keep it.', async fill(put) {
      art = await fetch('./data/illustrations.json').then(r => r.json());
      for (const a of art) await put(item({ id: a.id, pic: `<img src="./img/illustrations/small/${esc(a.id)}.webp" alt="" loading="lazy" width="640" height="640">`, name: a.name, line: a.routes.map(n => chip(n)).join(''), under: a.shows }));
      return 'Drawn by the app from each station’s record. Floors, walls and columns are as read from a photo or article; the people are made up.';
    } },
    trains: { name: 'Trains', sub: `The ${CARS.length} kinds of car in service, all at one scale, each checked against a photo. The coloured bullet is on every car, also where the real train shows its line in lights.`, async fill(put) {
      const [{ cars }, { draw }] = await Promise.all([import('../kit/parts.js'), drawer()]);
      for (const c of CARS) {
        const line = c.lines[0], k = cars({ ...c, n: 1, doorW: c.door_in / 24, route: colorFor(line), label: ROUTE_ALIAS[line] || line }, { axis: 'u', at: 0, rail: 0, dir: 1, range: [0, c.len] }).cars[0];
        if (k.badge) k.mesh.add(k.badge);
        await put(item({ pic: `<img src="${draw(k.mesh, { span: CAR_SPAN })}" alt="">`, name: c.id, line: c.lines.map(n => chip(n)).join(''), note: c.note,
          facts: [['Built', `${c.years}, ${c.builder}`], ['Size', `${ftIn(c.len)} long, ${ftIn(c.w)} wide, ${ftIn(c.h)} high`], ['In service', `${c.count.toLocaleString('en-US')} cars`], ['Doors', `${c.doors} a side, ${ftIn(c.door_in / 12)} wide`], ['Line sign', SIGN[c.look.sign]]] }));
      }
      return `Sources: ${srcLinks(TRAIN_SOURCES)}, and a photo of each: ${CARS.map(c => `<a href="${esc(c.photo.page)}" target="_blank" rel="noopener">${esc(c.id)}</a>`).join(', ')}. Original drawings from published dimensions.`;
    } },
    stations: { name: 'Stations', sub: 'Every station drawn so far, all at one scale. Press one to go inside.', find: 'Find a station', async fill(put) {
      for (const s of stations) await put(item({ id: s.id, pic: `<img src="./img/stations/${esc(s.id)}.webp" alt="" loading="lazy">`, name: s.short, line: routesOf(s).map(n => chip(n)).join('') }));
    } },
    people: { name: 'New Yorkers', sub: 'The people you pass, at one scale. Made up, every one of them. Point at someone and they walk.', async fill(put) {
      for (const [i, p] of PERSONAS.entries()) await put(item({ id: `p${i}`, pic: `<canvas width="${PW}" height="${PH}"></canvas>`, name: p.name, line: ftIn(p.h), note: p.note }));
      el.querySelectorAll('#lib-people canvas').forEach((c, i) => stand(c, i));
    } },
    parts: { name: 'Parts', sub: 'What a station is built from, drawn by the same hand that draws the stations.', async fill(put) {
      const [{ draw }, { SPECIMEN }, { typeInfo }] = await Promise.all([drawer(), import('../station/specimens.js'), import('../station/types.js')]);
      spec ??= await fetch(`./data/complexes/${stations[0].file}`).then(r => r.json());
      for (const [fam, types] of Object.entries(spec.types)) for (const t of Object.values(types)) {
        const obj = SPECIMEN[fam]?.(t, spec); if (!obj) continue;
        const info = typeInfo(t);
        await put(item({ pic: `<img src="${draw(obj)}" alt="">`, name: t.name, line: esc(classLabel(info.cls)), note: t.note, facts: info.facts.filter(([k]) => k !== 'Type') }));
      }
      return '<a href="./specimens.html">See each part beside its photo and sources</a>';
    } },
  };

  // ----- people -----
  const looks = PERSONAS.map((p, i) => dress(p.id, i + 1));
  function stand(c, i, facing = 'se', frame = 'idle') { c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(drawFrame(looks[i], facing, frame)), PW, PH), 0, 0); }
  function walk(it) {
    if (walking?.it === it) return;
    if (walking) { clearInterval(walking.t); stand(walking.c, walking.i); walking = null; }
    const i = it?.dataset.id?.startsWith('p') ? +it.dataset.id.slice(1) : -1; if (i < 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const c = it.querySelector('canvas'); let n = 0;
    walking = { it, c, i, t: setInterval(() => { n++; stand(c, i, FACINGS[[0, 1, 3, 2][Math.floor(n / 12) % 4]], `w${n % 4}`); }, STEP) }; // once round, a few steps each way
  }

  // ----- one illustration, large -----
  const big = document.createElement('dialog'), b = modal(big); el.after(big);
  big.className = 'print';
  big.innerHTML = `<img alt=""><div class="cap"><b></b><span class="by"></span><p></p><div class="acts"><button type="button" class="btn pri" data-do="go">Go inside</button><button type="button" class="btn" data-do="save">Save the picture</button></div></div>
    <button type="button" class="turn" data-do="-1" aria-label="The one before">‹</button><button type="button" class="turn" data-do="1" aria-label="The next one">›</button><button type="button" class="x" data-do="x" aria-label="Close">×</button>`;
  function hang(i) {
    const a = art[shown = (i + art.length) % art.length], pic = big.querySelector('img'), full = `./img/illustrations/${a.id}.webp`;
    pic.src = `./img/illustrations/small/${a.id}.webp`; pic.alt = `${a.name}: ${a.shows}`; // at once, then sharp
    const large = new Image(); large.src = full; large.decode().then(() => { if (art[shown] === a) pic.src = full; }, () => {});
    big.querySelector('b').textContent = a.name; big.querySelector('.by').innerHTML = a.routes.map(n => chip(n)).join(''); big.querySelector('p').textContent = a.shows;
    b.open();
  }
  async function save() {
    const a = art[shown], k = await (await import('../render/print.js')).print(`./img/illustrations/${a.id}.webp`, a, colorFor);
    const url = URL.createObjectURL(await new Promise(r => k.toBlob(r, 'image/png')));
    Object.assign(document.createElement('a'), { href: url, download: `${a.id}.png` }).click(); setTimeout(() => URL.revokeObjectURL(url), 1e4);
  }
  big.addEventListener('click', e => {
    const d = e.target.closest('[data-do]')?.dataset.do; if (!d) return;
    if (d === 'x') b.close(); else if (d === 'save') save(); else if (d === 'go') { b.close(); m.close(); onOpen(art[shown].id); } else hang(shown + +d);
  });
  big.addEventListener('keydown', e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); hang(shown + d); } });

  // ----- the sheet -----
  el.classList.add('sheet');
  el.innerHTML = `<div class="tabs" role="tablist" aria-label="Library">${Object.entries(TABS).map(([k, t]) => `<button type="button" role="tab" data-tab="${k}" aria-controls="lib-${k}">${t.name}</button>`).join('')}<button class="x" aria-label="Close">×</button></div>
    ${Object.entries(TABS).map(([k, t]) => `<section id="lib-${k}" role="tabpanel" hidden><p class="sub">${esc(t.sub)}</p>${t.find ? `<input type="search" placeholder="${t.find}" aria-label="${t.find}">` : ''}<div class="plates"></div><p class="foot"></p></section>`).join('')}`;
  el.querySelector('.x').onclick = m.close;
  async function show(k) {
    tab = k; walk(null);
    el.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === k)));
    for (const s of el.querySelectorAll('section')) s.hidden = s.id !== `lib-${k}`;
    el.scrollTop = 0;
    if (built.has(k)) return; built.set(k, true);
    const grid = el.querySelector(`#lib-${k} .plates`), foot = el.querySelector(`#lib-${k} .foot`);
    let t0 = performance.now(); // drawn as they come, a frame's worth at a time, so the sheet fills in and never freezes
    foot.innerHTML = await TABS[k].fill(async html => { grid.insertAdjacentHTML('beforeend', html); if (performance.now() - t0 > 24) { await new Promise(r => setTimeout(r)); t0 = performance.now(); } }) || '';
  }
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-tab]'); if (b) { show(b.dataset.tab); return; }
    const it = e.target.closest('.it'); if (!it) return;
    if (tab === 'art') { hang(art.findIndex(a => a.id === it.dataset.id)); return; }
    if (tab === 'stations') { m.close(); onOpen(it.dataset.id); return; }
    const open = it.getAttribute('aria-expanded') === 'true';
    el.querySelectorAll('.it[aria-expanded=true]').forEach(x => x.setAttribute('aria-expanded', 'false'));
    it.setAttribute('aria-expanded', String(!open)); if (!open) it.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
  el.addEventListener('pointerover', e => walk(e.target.closest?.('.it')));
  el.addEventListener('focusin', e => walk(e.target.closest?.('.it')));
  el.addEventListener('close', () => walk(null));
  el.addEventListener('input', e => { const q = e.target.value.trim().toLowerCase(); el.querySelectorAll('#lib-stations .it').forEach(x => { x.hidden = !x.textContent.toLowerCase().includes(q); }); });
  return { open(k = tab) { m.open(); show(k); el.querySelector(`[data-tab=${k}]`).focus({ focusVisible: false }); }, close: m.close };
}
