// NY Tunnels prototype: city map, walkable Fulton complex, ride mode, train library, sources.
import * as THREE from 'three';
import { T, DARK_TEXT } from './theme.js';
import { esc } from './core/html.js';
import { createRig } from './core/camera.js';
import { createHalftone } from './render/halftone.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { lineMats } from './ink.js';
import { createComplex } from './complex.js';
import { inkLOD, setHot } from './station/build.js';
import { createOutline } from './render/outline.js';
import { updatePeople } from './people/sprites.js';
import { createProvenance } from './ui/provenance.js';
import { createStationUI } from './ui/station.js';
import { createPin } from './ui/pins.js';
import { createInput } from './core/input.js';
import { DT, MAX_STEPS } from './core/loop.js';
import { buildCity, MAPPED, ROUTE_ALIAS } from './city.js';
import { buildNetwork } from './ui/network.js';
import { createCards } from './ui/cards.js';
import { createSources } from './ui/sources.js';
import { createLibrary } from './ui/library.js';
import { createRide } from './modes/ride.js';
import { levelShort, levelTick } from './data/level.js';
import { depthOf } from './data/depth.js';
// the platform farthest from the street, up or down: what a station's level range runs to
function farPlatform(spec) { return spec.rooms.filter(r => r.kind === 'platform').reduce((a, r) => (Math.abs(r.z) > Math.abs(a.z) ? r : a)); }
const farLevel = spec => farPlatform(spec).z;

const $ = id => document.getElementById(id);

// ---------- renderer ----------
const stage = $('stage');
if (matchMedia('(pointer:coarse)').matches) document.body.classList.add('touch');
// every scene pass renders into its own MSAA target; the canvas only gets full-screen quads, so no canvas MSAA. Keep the
// drawing buffer only for ?debug screenshots: both cost a lot of GPU memory on phones.
const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, preserveDrawingBuffer: location.search.includes('debug') });
renderer.localClippingEnabled = true; // the level cut and train ends clip per material (complex.js)
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
stage.appendChild(renderer.domElement);
const halftone = createHalftone(renderer, { paper: T.bg, grain: T.ink });
// screen-space outlines (detail system, render/outline.js)
const outline = createOutline(renderer, { ink: T.ink, accent: T.accent });
const labelRenderer = new CSS2DRenderer({ element: $('labels') });
const scene = new THREE.Scene();
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const H0 = 150000;                     // frustum height (ft) at zoom 1
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1e6, 1e6);
const rig = createRig(camera, renderer.domElement, H0);
const span = rig.span;

const CITY_DIR = new THREE.Vector3(0.9, 1.25, 1.1).normalize();
function setCamera(target, dir, sp) { rig.view(target, dir, sp, false); }

// ---------- data ----------
const [data, registry] = await Promise.all(['./data/system.json', './data/complexes/index.json'].map(u => fetch(u).then(r => r.json())));
for (const c of registry.complexes) for (const st of c.stops) MAPPED[st] = c.id;
$('loading').remove();
const city = buildCity(data);
scene.add(city.root);
// a route bullet's colour, by GTFS id, alias or bullet name (SIR, S) as system.json records them
const colorFor = name => (data.routes.find(r => (ROUTE_ALIAS[r.id] || r.id) === name || r.name === name) || data.routes.find(r => r.name === 'S')).color;

// the complex drawn in this page: the one the hash names (#fulton), else the first in the registry
const here = registry.complexes.find(c => c.id === location.hash.slice(1)) || registry.complexes[0];
document.querySelector('[data-mode=station]').textContent = here.short;
// one complex is drawn per page; another opens by its hash
const openComplex = id => { if (id === here.id) go('station'); else { location.hash = id; location.reload(); } };
const net = buildNetwork(document.getElementById('net'), data, { mapped: MAPPED, complexes: registry.complexes, colorFor, onOpen: id => { net.close(); openComplex(id); } });
const cards = createCards($('card'), { colorFor, onOpen: id => openComplex(id) });
const sources = createSources($('drawer'));
const library = createLibrary($('lib'), { colorFor, srcLinks: cards.srcLinks });
const ride = createRide({ scene, city, data, rig, flyTo, cityDir: CITY_DIR, enter: id => (mode === 'ride' ? ride.start(id) : go('ride', id)) });

// ---------- the complex, placed at its real spot ----------
const input = createInput(window);
const fx = await createComplex(`./data/complexes/${here.file}`, { scene, camera, rig, renderer, input, bubble: (...a) => bubble(...a), highlight: it => outline.select(it?.object, it?.instance) });
const chunk = fx.root;
if (import.meta.env.DEV || location.search.includes('debug')) window.__nyt = { fx, rig, scene, camera, halftone, setSpan: sp => rig.cc.zoomTo(H0 / sp, false) };

// the drawn complex: a ring on the map that previews on hover and flies you down on click
const stationPin = (() => {
  const seen = new Set(), routes = [];
  for (const l of Object.values(fx.spec.lines)) for (const r of l.routes) if (!seen.has(r)) { seen.add(r); routes.push({ name: r, color: l.color, dark: DARK_TEXT.has(r) }); }
  routes.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
  for (const l of Object.values(fx.spec.lines)) if (!l.routes.length && /PATH/.test(l.name)) routes.push({ name: l.name, color: l.color, wide: true });
  const stops = Object.values(fx.spec.lines).filter(l => l.stop).length; // GTFS-stopped subway platforms
  const pin = createPin({
    pos: new THREE.Vector3(fx.spec.frame.origin[0], 0, -fx.spec.frame.origin[1]), name: fx.spec.name, short: fx.spec.view.short || fx.spec.name,
    routes, img: fx.spec.view.preview,
    facts: [['Stations', `${stops} subway${routes.some(r => r.wide) ? ', plus PATH' : ''}`], ['Levels', `street to ${levelShort(farLevel(fx.spec))}`], ['Walkable', `${fx.nav.rooms.length} rooms and passages`]],
    onOpen: () => go('station'),
  });
  scene.add(pin.obj);
  return pin;
})();

// every other drawn complex: a smaller ring at its anchor stop, its name on hover; going down loads it
const otherPins = registry.complexes.filter(c => c.id !== here.id).flatMap(c => {
  const st = data.stations.filter(s => c.stops.includes(s.id)), a = st.find(s => s.id === c.anchor_stop) || st[0];
  if (!a) return [];
  const routes = [...new Set(st.flatMap(s => s.routes))].sort((x, y) => x.localeCompare(y, 'en', { numeric: true }))
    .map(r => ({ name: r, color: colorFor(r), dark: DARK_TEXT.has(r) }));
  const pin = createPin({
    pos: new THREE.Vector3(a.x, 0, -a.y), name: c.name, short: c.short || c.name, routes, minor: true,
    facts: [['Stations', `${st.length} subway`], ['Drawn', c.built]],
    onOpen: () => openComplex(c.id),
  });
  scene.add(pin.obj);
  return [pin];
});

// ---------- layout + HUD ----------
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight, a = w / h;
  renderer.setSize(w, h); labelRenderer.setSize(w, h);
  const s = a < 1 ? H0 / a : H0;
  camera.left = -s * a / 2; camera.right = s * a / 2; camera.top = s / 2; camera.bottom = -s / 2;
  camera.updateProjectionMatrix();
  for (const m of lineMats) m.resolution.set(w, h);
  ride.drawProfile();
}
window.addEventListener('resize', resize);

const narrow = $('narrow'), sbar = $('scalebar'), stxt = $('scaletxt');
function updateHud() {
  const tg = rig.target(), o = tg.clone().project(camera), n = tg.clone().add(new THREE.Vector3(0, 0, -100)).project(camera);
  narrow.setAttribute('transform', `rotate(${(Math.atan2(n.x - o.x, n.y - o.y) * 180 / Math.PI).toFixed(1)})`);
  const ftPerPx = (camera.right - camera.left) / camera.zoom / stage.clientWidth;
  const steps = [5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
  const ft = steps.find(f => f / ftPerPx >= 60) || 20000;
  const px = Math.round(ft / ftPerPx);
  sbar.setAttribute('width', px + 4);
  sbar.innerHTML = `<rect x="1" y="6" width="${px / 2}" height="6" fill="${T.ink}"/><rect x="${1 + px / 2}" y="6" width="${px / 2}" height="6" fill="#f6f3ec" stroke="${T.ink}"/><rect x="1" y="6" width="${px}" height="6" fill="none" stroke="${T.ink}" stroke-width="1.2"/>`;
  const ex = exagFor(span());
  stxt.textContent = `${ft >= 5280 ? (ft / 5280).toFixed(ft % 5280 ? 1 : 0) + ' mi' : ft + ' ft'}${ex > 1.05 ? ` · depth ×${ex.toFixed(0)}` : ' · true depth'}`;
}

// depth exaggeration eases to true scale as you zoom in
function exagFor(sp) {
  const e = THREE.MathUtils.clamp((Math.log(sp) - Math.log(1500)) / (Math.log(40000) - Math.log(1500)), 0, 1);
  return 1 + 14 * e * e * (3 - 2 * e);
}

function titleBlock(name, sub, kv) {
  $('title').innerHTML = `<div class="name">${esc(name)}<small>${esc(sub)}</small></div>` +
    kv.map(([k, v]) => `<div><span class="k">${esc(k)}</span><span class="v">${esc(v)}</span></div>`).join('');
}

// ---------- modes ----------
let mode = 'map';
function flyTo(target, dir, sp, ms = 1600) {
  rig.cc.smoothTime = reduce ? 0 : Math.min(0.6, ms / 3000);
  rig.view(target, dir, sp, !reduce);
  setTimeout(() => { rig.cc.smoothTime = 0.35; }, ms);
}
const CITY_TARGET = new THREE.Vector3(12000, 0, -1000); // centres the five boroughs on screen
const CITY_SPAN = () => 100000 * (innerWidth < innerHeight ? 1.5 : 1);

function go(m, route) {
  if (m === 'network') { net.open(); return; }
  if (m === 'trains') { library.open(); return; }
  if (m === 'sources') { sources.open(); return; }
  mode = m;
  document.body.className = document.body.className.replace(/mode-\w+/, '') + ' mode-' + m;
  // how the drawn platforms' depths are known, from each stop's depth source ("documented, from MTA records; the rest estimated")
function depthsOf(spec) {
  const byId = new Map(data.stations.map(s => [s.id, s]));
  const known = [...new Set(Object.values(spec.stops || {}).map(st => byId.get(st.stop)).filter(Boolean).map(depthOf).filter(d => d.cls !== 'estimated').map(d => d.word))];
  return known.length ? `${known.join(', ')}; the rest estimated` : 'Estimated';
}
document.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
  layer.count();
  $('hud').hidden = m !== 'station'; $('cut').hidden = m !== 'station'; syncNav(); $('emotes').hidden = m !== 'station' || fx.view !== 'walk'; $('ridebox').hidden = m !== 'ride';
  if (m !== 'ride') ride.stop();
  cards.hide();
  if (m !== 'station') { fx.clearClip(); ui.close(); delete document.body.dataset.view; }
  if (m === 'map') {
    flyTo(CITY_TARGET, CITY_DIR, CITY_SPAN(), 1800);
    titleBlock('New York, underground', `${city.stats.routes} routes, ${city.stats.stations} stations, at estimated depth`, [
      ['Drawn in detail', `${registry.complexes.length} complexes, ${Object.keys(MAPPED).length} stations`],
      ['Depth', `${city.stats.doc} documented, the rest estimated`],
      ['Track and stations', 'MTA GTFS, MTA Stations'],
      ['Drawn', registry.complexes.map(c => c.built).filter(Boolean).sort((a, b) => Date.parse(b) - Date.parse(a))[0] || ''],
    ]);
    $('hint').textContent = document.body.classList.contains('touch') ? `Tap the red ring for ${here.short} · pinch to zoom · tap any station for its depth` : `Hover the red ring to preview ${here.short} · scroll to zoom · click any station for its depth source`;
  } else if (m === 'station') {
    fx.setView('axon'); ui.showView('axon'); setTimeout(() => { if ($('intro').hidden) ui.onboard(); }, 2200); // never over the intro
    const far = farPlatform(fx.spec);
    titleBlock(fx.spec.name, fx.spec.blurb || '', [
      ['Levels', `Street to ${levelShort(far.z)}${far.src?.class === 'estimated' ? ' (est.)' : ''}`], ['Entrances', `${fx.spec.entrances.length} from MTA data`],
      ['Depths', depthsOf(fx.spec)], ['Drawn', fx.spec.built || ''],
    ]);
    // the hint is the current view's (ui.showView)
  } else if (m === 'ride') {
    ride.start(route ?? ride.route?.id ?? data.routes[0].id);
  }
}
document.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => go(b.dataset.mode)));

// ---------- labels + truth ----------
$('t-labels').addEventListener('click', e => {
  const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
  e.currentTarget.setAttribute('aria-pressed', String(on));
  document.body.classList.toggle('hide-labels', !on);
  labelsOn = on;
});
// the provenance layer: every part washed by how it is known; its legend picks one kind (ui/provenance.js)
let truth = null;
const layer = createProvenance({
  kinds: () => (mode === 'station' ? fx.kinds() : null),
  onChange: k => { truth = k; city.markers[0].material.opacity = k ? 0.35 : 1; }, // city: only documented stations stay bold
});
let labelsOn = true;

// ---------- picking: stations (city), elements + walking (chunk) ----------
const ray = new THREE.Raycaster();
// first hit that isn't cut away by the section or level planes
// where the card points: the picked spot on screen, followed as the view or a person moves; null when off screen
function anchorOf(h, spot) {
  const o = h?.object, local = !o ? null : o.userData.person ? new THREE.Vector3(0, 0.7, 0) : o.worldToLocal(h.point.clone());
  return () => {
    if (o) for (let q = o; q; q = q.parent) if (!q.visible) return null;
    const s = (o ? o.localToWorld(local.clone()) : fx.root.localToWorld(spot.at.clone())).project(camera), b = renderer.domElement.getBoundingClientRect();
    return Math.abs(s.x) > 1 || Math.abs(s.y) > 1 ? null : { x: b.left + (s.x + 1) / 2 * b.width, y: b.top + (1 - s.y) / 2 * b.height };
  };
}
function pick(r) {
  const kept = h => [...renderer.clippingPlanes, ...([].concat(h.object.material)[0].clippingPlanes || [])].every(p => p.distanceToPoint(h.point) >= -0.5);
  return r.intersectObjects(fx.pickables(), false).find(kept);
}
const ndcOf = e => { const b = renderer.domElement.getBoundingClientRect(); return new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1); };
renderer.domElement.addEventListener('dblclick', e => {
  if (mode !== 'station' || fx.view === 'walk') return;
  ray.setFromCamera(ndcOf(e), camera);
  const h = pick(ray); if (!h) return;
  const d = fx.describe(h.object);
  if (d.part && d.room !== null) { fx.select(d.part); rig.fit(fx.boxOf(d.part), true, 0.25); }
});
// hover: picked once per frame from the latest pointer position, so the tip always names what's under it
let hoverE = null, hoverQueued = false;
function hoverPick() {
  hoverQueued = false; const e = hoverE; if (!e || mode !== 'station') return;
  ray.setFromCamera(ndcOf(e), camera);
  const h = pick(ray);
  const d = h ? fx.describe(h.object) : null;
  ui.hover(d, e.clientX, e.clientY); setHot(d && d.part || null);
  renderer.domElement.style.cursor = h ? 'pointer' : '';
}
renderer.domElement.addEventListener('pointermove', e => {
  if (mode !== 'station' || e.buttons || e.pointerType === 'touch') return;
  hoverE = e; if (!hoverQueued) { hoverQueued = true; requestAnimationFrame(hoverPick); }
});
rig.cc.addEventListener('controlstart', () => { hoverE = null; ui.hover(null); setHot(null); });
renderer.domElement.addEventListener('pointerleave', () => { ui.hover(null); setHot(null); });
let down = null;
renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
  const r = renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  if (chunk.visible) {
    const h = pick(ray);
    if (mode === 'station' && !h?.object.userData.person && fx.click(ray, e.shiftKey)) { ui.close(); return; }
    if (mode === 'station') {
      const spot = fx.floorAt(ray);
      if (h || spot) { const d = h ? fx.describe(h.object) : fx.describe({ userData: { room: spot.room } }); d.spot = spot; fx.select(d.part, h && { object: h.object, instance: h.instanceId }); ui.open(d, anchorOf(h, spot)); } else ui.close();
      return;
    }
    if (h) { cards.infoCard(h.object.userData.info); return; }
  }
  // stations: nearest marker within 12 px
  let best = null;
  for (const pts of city.markers) {
    const ex = city.exag.scale.y;
    for (const s of pts.userData.list) {
      const p = new THREE.Vector3(s.x, s.z * ex, -s.y).project(camera);
      const dx = (p.x - ndc.x) * r.width / 2, dy = (p.y - ndc.y) * r.height / 2, d = Math.hypot(dx, dy);
      if (d < 12 && (!best || d < best.d)) best = { d, s };
    }
  }
  if (best) cards.stationCard(best.s); else cards.hide();
});

// ---------- speech bubbles + emotes ----------
const bubbles = [], BUBBLE_Z = '1000000';
function bubble(obj, text, ms = 1400) {
  const d = document.createElement('div'); d.className = 'bubble'; d.textContent = text;
  const o = new CSS2DObject(d); o.position.set(0, 7.2, 0); obj.add(o);
  bubbles.push({ o, obj, until: performance.now() + ms });
}
function stepBubbles() {
  const now = performance.now();
  for (let i = bubbles.length - 1; i >= 0; i--) if (bubbles[i].until < now) { bubbles[i].obj.remove(bubbles[i].o); bubbles[i].o.element.remove(); bubbles.splice(i, 1); }
}
$('e-yell').addEventListener('click', () => fx.yell());
$('e-toss').addEventListener('click', () => fx.toss());
$('e-check').addEventListener('click', () => fx.shoulderCheck());
const ui = createStationUI(fx, { onPick: d => layer.mark(d?.cls), refLinks: r => cards.refLinks(r), onView: () => { showCut(); syncNav(); } });
// height cut slider
const cutR = $('cut-r'), cutV = $('cut-v');
cutR.max = fx.top - fx.deepest; // slider value is ft below the top of the drawing
const snaps = [fx.top, ...fx.levels.map(z => z + 6)];
let shownCut;
function showCut() { const z = fx.cutZ; shownCut = z; cutR.value = z === null ? 0 : fx.top - z; cutV.textContent = z === null ? (fx.top ? 'top' : 'street') : `${levelTick(z)} ft`; } // depth, or + above the street
cutR.addEventListener('input', () => {
  let z = fx.top - Number(cutR.value);
  const near = snaps.find(s => Math.abs(s - z) <= 1.5); // settle on platform cuts
  if (near !== undefined) z = near;
  if (fx.view === 'section') ui.showView('axon');
  fx.setCut(z); showCut();
});
$('strip').addEventListener('click', e => {
  const row = e.target.closest('g[data-z]');
  const b = e.currentTarget.getBoundingClientRect(), y = e.clientY - b.top;
  const z = row ? Number(row.dataset.z) : fx.stripZ(y);
  const lv = [0, ...[...new Set(fx.nav.rooms.filter(r => r.kind === 'platform').map(r => r.z))]];
  const best = lv.reduce((a, c) => Math.abs(c - z) < Math.abs(a - z) ? c : a);
  if (fx.view === 'section') { fx.setView('axon'); ui.showView('axon'); }
  fx.setLevel(best === 0 ? null : best); showCut();
});
onKey('v1', () => { if (mode === 'station') { fx.setView('axon'); ui.showView('axon'); } });
onKey('v2', () => { if (mode === 'station') { fx.setView('section'); ui.showView('section'); } });
onKey('v3', () => { if (mode === 'station') { fx.setView('plan'); ui.showView('plan'); } });
onKey('v4', () => { if (mode === 'station') { fx.setView('walk'); ui.showView('walk'); } });
// intro on the first visit
if (!localStorage.getItem('nyt-intro')) {
  $('intro').hidden = false;
  $('intro-go').onclick = () => { localStorage.setItem('nyt-intro', '1'); $('intro').hidden = true; go('station'); };
  $('intro-map').onclick = () => { localStorage.setItem('nyt-intro', '1'); $('intro').hidden = true; };
}
rig.cc.addEventListener('controlstart', () => { if (mode === 'station') fx.stopFollow(); });

// keyboard
function onKey(a, fn) { input.on(a, fn); }
onKey('yell', () => mode === 'station' && fx.yell());
onKey('toss', () => mode === 'station' && fx.toss());
onKey('check', () => mode === 'station' && fx.shoulderCheck());
onKey('truth', () => $('t-truth').click());
onKey('labels', () => $('t-labels').click());
onKey('map', () => go('map'));
onKey('help', () => { if (mode === 'station') ui.onboard(true); else $('help').hidden = !$('help').hidden; });
// zoom buttons and keys: in a station, zoom about the nearest drawn place so you never zoom into blank paper
const zoomStep = f => { const c = mode === 'station' && f > 1 ? fx.contentNear() : null; if (c) rig.zoomAt(f, c.x, c.y); else rig.zoomBy(f); };
onKey('zoomIn', () => zoomStep(1.4));
onKey('zoomOut', () => zoomStep(1 / 1.4));
const fit = () => {
  if (mode === 'map') flyTo(CITY_TARGET, CITY_DIR, CITY_SPAN(), 1200);
  else if (mode === 'station' && fx.view === 'walk') { fx.follow(); flyTo(fx.playerWorld(), rig.dir(), 130, 800); }
  else if (mode === 'station') { if (fx.view !== 'section') fx.resetCut(); fx.setView(fx.view, { reset: true }); showCut(); }
};
onKey('reset', fit);
// Section looks square-on at the cut, so it can't turn; every other drawing turns in 90° steps
const canRotate = () => mode === 'station' && fx.view !== 'section';
const rotate = sgn => {
  if (canRotate()) rig.rotate90(sgn);
  else if (mode === 'station') bubbleHint('Section looks straight at the cut. Pick another cut line to see it from a new side.');
};
function bubbleHint(t) { const h = $('hint'), old = h.dataset.base || h.textContent; h.dataset.base = old; h.textContent = t; h.classList.add('flash'); clearTimeout(bubbleHint.t); bubbleHint.t = setTimeout(() => { h.textContent = old; h.classList.remove('flash'); delete h.dataset.base; }, 3200); }
$('n-in').onclick = () => zoomStep(1.4); $('n-out').onclick = () => zoomStep(1 / 1.4);
$('lost').onclick = () => { $('lost').hidden = true; fit(); };
$('n-rl').onclick = () => rotate(-1); $('n-rr').onclick = () => rotate(1); $('n-fit').onclick = fit;
const syncNav = () => { for (const b of document.querySelectorAll('#navc .rot')) { b.dataset.t ??= b.title; b.setAttribute('aria-disabled', String(!canRotate())); b.title = canRotate() ? b.dataset.t : mode === 'station' ? 'Section can’t turn: it looks straight at the cut' : 'Turning works inside a station'; } };
onKey('rotL', () => rotate(-1));
onKey('rotR', () => rotate(1));
$('help-x').addEventListener('click', () => { $('help').hidden = true; });

onKey('back', () => { ui.close(); cards.hide(); $('help').hidden = true; }); // open modals close themselves on Esc

// ---------- frame loop ----------
let last = performance.now(), acc = 0, lostAt = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (mode === 'station' && fx.view !== 'walk') { const k = input.intent(); if (k.x || k.y) rig.cc.truck(k.x * span() * dt * (k.run ? 1.2 : 0.6), -k.y * span() * dt * (k.run ? 1.2 : 0.6), false); }
  rig.update(dt);
  const sp = span();
  const ex = exagFor(sp);
  city.exag.scale.y = ex;
  // what's visible at this scale
  // the station drawing stays up until you're well zoomed out (it used to vanish at 2,600 ft)
  const NEAR = mode === 'station' ? 9000 : 2600, close = sp < NEAR;
  chunk.visible = close;
  // the land veil fades out as you sink toward the complex instead of popping
  const landK = mode === 'station' ? THREE.MathUtils.clamp((sp - 0.7 * NEAR) / NEAR, 0, 1) : close ? 0 : 1;
  city.land.visible = landK > 0.01;
  city.fillMat.opacity = (mode === 'ride' ? 0.5 : 0.9) * landK; city.coastMat.opacity = landK;
  const fade = THREE.MathUtils.clamp((sp - (mode === 'station' ? NEAR : 500)) / 900, 0, 1);
  for (const m of city.trackMats) m.opacity = fade;
  city.exag.visible = fade > 0.01;
  // landing stays quiet: borough names and the pin; documented-depth labels join once you zoom in
  for (const o of city.labels) o.visible = !close && (!o.userData.detail || sp < 45000) && !document.body.classList.contains('hide-labels');
  stationPin.visible = !close && mode !== 'ride'; stationPin.follow();
  for (const p of otherPins) { p.visible = !close && mode !== 'ride'; p.follow(); }
  // fixed 60 Hz simulation for walking (ADR 0005), rendering interpolates
  acc += dt; let n = 0;
  while (acc >= DT && n < MAX_STEPS) { if (mode === 'station') fx.tick(DT); acc -= DT; n++; }
  if (n === MAX_STEPS) acc = 0;
  if (chunk.visible) fx.frame(dt, acc / DT, sp, truth, labelsOn && !document.body.classList.contains('hide-labels'));
  if (chunk.visible && fx.cutZ !== shownCut) showCut();
  if (now - lostAt > 250) { lostAt = now; $('lost').hidden = !(mode === 'station' && chunk.visible && fx.view !== 'walk' && !rig.flying && !fx.anyOnScreen()); }
  if (chunk.visible) { inkLOD(stage.clientHeight / sp); updatePeople(camera, stage.clientHeight / sp, renderer.getPixelRatio()); }
  stepBubbles(); ride.step(dt);
  updateHud();
  halftone.render(scene, camera, mode === 'station' && chunk.visible); // in a station, dots only on earth
  if (chunk.visible) outline.render(scene, camera, 1, stage.clientHeight / sp);
  labelRenderer.render(scene, camera);
  if (mode === 'station') ui.follow();
  for (const b of bubbles) b.o.element.style.zIndex = BUBBLE_Z; // the label renderer depth-sorts; speech always on top
  requestAnimationFrame(frame);
}
resize();
setCamera(CITY_TARGET, CITY_DIR, CITY_SPAN());
const start = (location.hash || '#map').slice(1);
go(start === here.id || start === 'station' ? 'station' : ['map', 'ride'].includes(start) ? start : 'map');

if (start === 'network') net.open();
if (start === 'trains') library.open();
if (start === 'sources') sources.open();
requestAnimationFrame(frame);
