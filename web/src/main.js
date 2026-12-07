// NY Tunnels prototype: city map, walkable Fulton complex, ride mode, train library, sources.
import * as THREE from 'three';
import { T, DARK_TEXT } from './theme.js';
import { esc, classLabel } from './core/html.js';
import { createRig } from './core/camera.js';
import { createHalftone } from './render/halftone.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { P, L, lineMats, Kit, applyTruth } from './ink.js';
import { createComplex } from './complex.js';
import { inkLOD, setHot, setScreenOutlines } from './station/build.js';
import { createOutline } from './render/outline.js';
import { updatePeople } from './people/sprites.js';
import { createStationUI } from './ui/station.js';
import { createPin } from './ui/pins.js';
import { createInput } from './core/input.js';
import { DT, MAX_STEPS } from './core/loop.js';
import { buildCity, ROUTE_ALIAS, MAPPED, IN_PROGRESS } from './city.js';
import { SRC } from './sources.js';
import { CARS, DIV, TRAIN_SOURCES } from './trains.js';
import { buildNetwork } from './ui/network.js';
import { modal } from './ui/modal.js';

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
// screen-space outlines (detail system); ?lines=mesh switches back to per-mesh edges for comparison
const outline = createOutline(renderer, { ink: T.ink, accent: T.accent }), SS_LINES = !location.search.includes('lines=mesh');
setScreenOutlines(SS_LINES);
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
const routeColor = id => (data.routes.find(r => r.id === id) || {}).color || '#808183';
const colorFor = name => {
  const r = data.routes.find(r => (ROUTE_ALIAS[r.id] || r.id) === name || r.name === name);
  return name === 'SIR' ? '#08179C' : name === 'S' ? '#808183' : r ? r.color : '#808183';
};

// the complex drawn in this page: the one the hash names (#fulton), else the first in the registry
const here = registry.complexes.find(c => c.id === location.hash.slice(1)) || registry.complexes[0];
document.querySelector('[data-mode=station]').textContent = here.short;
// one complex is drawn per page; another opens by its hash
const openComplex = id => { if (id === here.id) go('station'); else { location.hash = id; location.reload(); } };
const net = buildNetwork(document.getElementById('net'), data, { mapped: MAPPED, complexes: registry.complexes, colorFor, onOpen: id => { net.close(); openComplex(id); } });

// ---------- Fulton complex, placed at its real spot ----------
const input = createInput(window);
const fx = await createComplex(`./data/complexes/${here.file}`, { scene, camera, rig, renderer, input, bubble: (...a) => bubble(...a), highlight: it => outline.select(it?.object, it?.instance) });
const chunk = fx.root;
if (import.meta.env.DEV || location.search.includes('debug')) window.__nyt = { fx, rig, scene, camera, halftone, setSpan: sp => rig.cc.zoomTo(H0 / sp, false) };

// ---------- silhouette: bold ink only where the chunk meets the paper, recomputed every frame ----------
const maskRT = new THREE.WebGLRenderTarget(2, 2);
const maskMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
const silScene = new THREE.Scene();
const silCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const silMat = new THREE.ShaderMaterial({
  uniforms: { tMask: { value: maskRT.texture }, texel: { value: new THREE.Vector2() }, radius: { value: 2.2 }, ink: { value: new THREE.Color(T.ink).convertLinearToSRGB() } },
  transparent: true, depthTest: false, depthWrite: false,
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `uniform sampler2D tMask; uniform vec2 texel; uniform float radius; uniform vec3 ink; varying vec2 vUv;
    void main(){
      float c = texture2D(tMask, vUv).a;
      if (c > 0.5) discard;
      float m = 0.0;
      for (int i = 0; i < 16; i++) {
        float a = float(i) * 0.3927;
        vec2 d = vec2(cos(a), sin(a)) * texel;
        m = max(m, texture2D(tMask, vUv + d * radius).a);
        m = max(m, texture2D(tMask, vUv + d * radius * 0.5).a);
      }
      if (m < 0.5) discard;
      gl_FragColor = vec4(ink, 1.0);
    }`,
});
silScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), silMat));
function renderSilhouette() {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  if (maskRT.width !== size.x || maskRT.height !== size.y) maskRT.setSize(size.x, size.y);
  silMat.uniforms.texel.value.set(1 / size.x, 1 / size.y);
  silMat.uniforms.radius.value = 1.3 * renderer.getPixelRatio();
  const bg = scene.background;
  scene.overrideMaterial = maskMat;
  camera.layers.set(1);
  renderer.setRenderTarget(maskRT);
  renderer.setClearColor(0x000000, 0); renderer.clear();
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  camera.layers.set(0);
  scene.overrideMaterial = null; scene.background = bg;
  renderer.autoClear = false;
  renderer.render(silScene, silCam);
  renderer.autoClear = true;
}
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
    facts: [['Stations', `${stops} subway${routes.some(r => r.wide) ? ', plus PATH' : ''}`], ['Depth', `street to ${Math.round(Math.abs(fx.deepest))} ft down`], ['Walkable', `${fx.nav.rooms.length} rooms and passages`]],
    onOpen: () => go('station'),
  });
  scene.add(pin.obj);
  return pin;
})();

// ---------- layout + HUD ----------
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight, a = w / h;
  renderer.setSize(w, h); labelRenderer.setSize(w, h);
  const s = a < 1 ? H0 / a : H0;
  camera.left = -s * a / 2; camera.right = s * a / 2; camera.top = s / 2; camera.bottom = -s / 2;
  camera.updateProjectionMatrix();
  for (const m of lineMats) m.resolution.set(w, h);
  if (ride.route) drawProfile();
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
let fly = null; // kept for ride mode checks
function flyTo(target, dir, sp, ms = 1600) {
  rig.cc.smoothTime = reduce ? 0 : Math.min(0.6, ms / 3000);
  rig.view(target, dir, sp, !reduce);
  setTimeout(() => { rig.cc.smoothTime = 0.35; }, ms);
}
const CITY_TARGET = new THREE.Vector3(12000, 0, -1000); // centres the five boroughs on screen
const CITY_SPAN = () => 100000 * (innerWidth < innerHeight ? 1.5 : 1);

function go(m) {
  if (m === 'network') { net.open(); return; }
  if (m === 'trains') { openLibrary(); return; }
  if (m === 'sources') { openSources(); return; }
  mode = m;
  document.body.className = document.body.className.replace(/mode-\w+/, '') + ' mode-' + m;
  document.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
  $('hud').hidden = m !== 'station'; $('cut').hidden = m !== 'station'; syncNav(); $('emotes').hidden = m !== 'station' || fx.view !== 'walk'; $('ridebox').hidden = m !== 'ride';
  if (typeof rider !== 'undefined') rider.visible = m === 'ride';
  $('card').style.display = 'none';
  if (m !== 'station') { fx.clearClip(); ui.close(); delete document.body.dataset.view; }
  if (m === 'map') {
    ride.on = false;
    flyTo(CITY_TARGET, CITY_DIR, CITY_SPAN(), 1800);
    titleBlock('New York, underground', `${city.stats.routes} routes, ${city.stats.stations} stations, at estimated depth`, [
      ['Drawn in detail', `${registry.complexes.map(c => c.short).join(', ')} (${Object.keys(MAPPED).length} stations)`],
      ['Depth', `${city.stats.doc} documented, the rest estimated`],
      ['Track and stations', 'MTA GTFS, MTA Stations'],
      ['Drawn', 'Dec 5, 2026'],
    ]);
    $('hint').textContent = document.body.classList.contains('touch') ? `Tap the red ring for ${here.short} · pinch to zoom · tap any station for its depth` : `Hover the red ring to preview ${here.short} · scroll to zoom · click any station for its depth source`;
  } else if (m === 'station') {
    ride.on = false;
    fx.setView('axon'); ui.showView('axon'); setTimeout(() => { if ($('intro').hidden) ui.onboard(); }, 2200); // never over the intro
    const plats = fx.spec.rooms.filter(r => r.kind === 'platform'), deep = plats.reduce((a, r) => r.z < a.z ? r : a, plats[0]);
    titleBlock(fx.spec.name, fx.spec.blurb || '', [
      ['Levels', `Street to ${Math.round(-deep.z)} ft down${deep.src?.class === 'estimated' ? ' (est.)' : ''}`], ['Entrances', `${fx.spec.entrances.length} from MTA data`],
      ['Depths', 'MTA escalator and elevator records; gaps estimated'], ['Drawn', fx.spec.built || ''],
    ]);
    // the hint is the current view's (ui.showView)
  } else if (m === 'ride') {
    startRide(ride.route ? ride.route.id : '1');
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
let truth = false;
$('t-truth').addEventListener('click', e => {
  truth = !truth; e.currentTarget.setAttribute('aria-pressed', String(truth));
  document.body.classList.toggle('truth', truth);
  // city: in truth mode only documented stations stay bold
  city.markers[0].material.opacity = truth ? 0.35 : 1;
});
let labelsOn = true;

// ---------- info cards ----------
function srcLinks(ids) {
  return ids.filter(id => SRC[id]).map(id => `<a href="${esc(SRC[id].url)}" target="_blank" rel="noopener">${esc(SRC[id].t)}</a>`).join(' · ');
}
function showCard(html) {
  const c = $('card');
  c.innerHTML = `<button class="x" aria-label="Close">×</button>${html}`;
  c.querySelector('.x').addEventListener('click', () => { c.style.display = 'none'; });
  c.style.display = 'block';
}
function stationCard(s) {
  const chips = s.routes.map(r => `<span class="chip${DARK_TEXT.has(r) ? ' dark' : ''}" style="background:${esc(colorFor(r))}">${esc(r)}</span>`).join('');
  const depthTxt = `${s.z > 0 ? '+' : s.z < 0 ? '−' : ''}${Math.abs(s.z)} ft`;
  const cls = s.depth_src === 'documented' ? 'sourced' : 'estimated';
  const why = s.depth_src === 'documented' ? esc(s.depth_note)
    : s.depth_src === 'estimated' ? `${esc(s.depth_note)}. Informed guess; no published figure found yet.`
    : `Default rule for a ${esc(s.structure.toLowerCase())} station on the ${esc(s.division)} division.`;
  const docLink = s.depth_url ? ` <a href="${esc(s.depth_url)}" target="_blank" rel="noopener">source</a>` : '';
  const status = MAPPED[s.id] ? 'Drawn in detail' : IN_PROGRESS.has(s.id) ? 'In progress' : 'Not mapped in detail yet';
  showCard(`<b>${esc(s.name)}</b> ${chips}<br>
    <span>${esc(s.line)} · ${esc(s.structure)} · ${esc(status)}</span><br>
    Depth ${depthTxt}<span class="cls ${cls}">${classLabel(cls)}</span><br><span>${why}${docLink}</span><br>
    <span style="color:var(--quiet)">Position: MTA GTFS stop ${esc(s.id)} · structure: MTA Stations.</span><br>${srcLinks(['mta-gtfs', 'mta-stations'])}`);
}
function refLinks(refs) {
  return refs.map(r => SRC[r.id] ? `<a href="${esc(SRC[r.id].url)}" target="_blank" rel="noopener">${esc(SRC[r.id].t)}</a>`
    : r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.title || r.id)}</a>` : `<span>${esc(r.note || r.title || r.id)}</span>`).join(' · ');
}
function infoCard(info) {
  const refs = info.refs ? refLinks(info.refs) : info.src && info.src.length ? srcLinks(info.src) : '';
  showCard(`<b>${esc(info.t)}</b><span class="cls ${info.cls}">${classLabel(info.cls)}</span><div>${esc(info.s)}</div>${refs ? '<div>' + refs + '</div>' : ''}`);
}

// ---------- picking: stations (city), elements + walking (chunk) ----------
const ray = new THREE.Raycaster();
// first hit that isn't cut away by the section or level planes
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
    const hit = pick(ray);
    if (mode === 'station' && fx.click(ray, e.shiftKey)) { ui.close(); return; }
    if (mode === 'station') {
      const h = pick(ray), spot = fx.floorAt(ray);
      if (h || spot) { const d = h ? fx.describe(h.object) : fx.describe({ userData: { room: spot.room } }); d.spot = spot; fx.select(d.part, h && { object: h.object, instance: h.instanceId }); ui.open(d); } else ui.close();
      return;
    }
    if (hit) { infoCard(hit.object.userData.info); return; }
  }
  // stations: nearest marker within 10 px
  const ftPerPx = (camera.right - camera.left) / camera.zoom / r.width;
  let best = null;
  for (const pts of city.markers) {
    const ex = city.exag.scale.y;
    for (const s of pts.userData.list) {
      const p = new THREE.Vector3(s.x, s.z * ex, -s.y).project(camera);
      const dx = (p.x - ndc.x) * r.width / 2, dy = (p.y - ndc.y) * r.height / 2, d = Math.hypot(dx, dy);
      if (d < 12 && (!best || d < best.d)) best = { d, s };
    }
  }
  if (best) stationCard(best.s); else $('card').style.display = 'none';
  void ftPerPx;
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
const ui = createStationUI(fx, { refLinks: r => refLinks(r), onView: () => { showCut(); syncNav(); } });
// height cut slider
const cutR = $('cut-r'), cutV = $('cut-v');
cutR.max = -fx.deepest; // slider value is depth in ft
const snaps = [0, ...fx.levels.map(z => z + 6)];
let shownCut;
function showCut() { const z = fx.cutZ; shownCut = z; cutR.value = z === null ? 0 : -z; cutV.textContent = z === null ? 'street' : `${Math.round(-z)} ft`; }
cutR.addEventListener('input', () => {
  let z = -Number(cutR.value);
  const near = snaps.find(s => Math.abs(s - z) <= 1.5); // settle on platform cuts
  if (near !== undefined) z = near;
  if (fx.view === 'walk' || fx.view === 'section') ui.showView('axon');
  fx.setCut(z); showCut();
});
$('strip').addEventListener('click', e => {
  const row = e.target.closest('g[data-z]');
  const b = e.currentTarget.getBoundingClientRect(), y = e.clientY - b.top;
  const z = row ? Number(row.dataset.z) : fx.stripZ(y);
  const lv = [0, ...[...new Set(fx.nav.rooms.filter(r => r.kind === 'platform').map(r => r.z))]];
  const best = lv.reduce((a, c) => Math.abs(c - z) < Math.abs(a - z) ? c : a);
  if (fx.view === 'walk' || fx.view === 'section') { fx.setView('axon'); ui.showView('axon'); }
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

// ---------- ride mode ----------
const ride = { on: false, route: null, pts: [], cum: [], s: 0, stations: [], speed: 1, playing: true };
const rider = new THREE.Group();
{
  const k = new Kit(rider);
  for (let i = 0; i < 3; i++) k.B(-130 + i * 90, -50 + i * 90, 0, 60, -25, 25, P.steel, { line: L.BOLD, faces: { py: P.steelDark } });
  rider.userData.kit = k;
  rider.traverse(o => { o.renderOrder = 30; if (o.material) for (const m of [].concat(o.material)) { m.depthTest = false; } });
}
rider.visible = false;
scene.add(rider);

const routesBox = $('routes');
for (const r of data.routes) {
  const b = document.createElement('button');
  b.className = 'bullet' + (DARK_TEXT.has(r.name) ? ' dark' : '');
  b.style.background = r.color; b.textContent = r.id === 'SI' ? 'SIR' : r.id === 'H' ? 'S' : r.name;
  if (r.id === 'SI') b.style.fontSize = '11px';
  b.title = r.id === 'GS' ? '42 St Shuttle' : r.id === 'FS' ? 'Franklin Av Shuttle' : r.id === 'H' ? 'Rockaway Park Shuttle' : `${r.name} line`;
  b.setAttribute('aria-label', b.title);
  b.dataset.route = r.id;
  b.addEventListener('click', () => startRide(r.id));
  routesBox.appendChild(b);
}
$('r-play').addEventListener('click', e => { ride.playing = !ride.playing; e.currentTarget.textContent = ride.playing ? 'Pause' : 'Play'; });
$('r-speed').addEventListener('input', e => { ride.speed = Number(e.target.value); });

function startRide(id) {
  mode = 'ride';
  document.body.className = document.body.className.replace(/mode-\w+/, '') + ' mode-ride';
  document.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === 'ride')));
  $('hud').hidden = true; $('emotes').hidden = true; $('ridebox').hidden = false;
  const r = city.routeById[id];
  const line = r.lines.reduce((a, b) => (b.length > a.length ? b : a));
  ride.route = r; ride.pts = line; ride.cum = [0];
  for (let i = 1; i < line.length; i++) ride.cum.push(ride.cum[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const key = ROUTE_ALIAS[r.id] || r.id;
  ride.stations = data.stations.filter(s => s.routes.includes(key)).map(s => {
    let bi = 0, bd = Infinity;
    for (let i = 0; i < line.length; i++) { const d = (line[i][0] - s.x) ** 2 + (line[i][1] - s.y) ** 2; if (d < bd) { bd = d; bi = i; } }
    return { s, d: ride.cum[bi], ok: bd < 1500 ** 2 };
  }).filter(x => x.ok).sort((a, b) => a.d - b.d);
  ride.s = 0; ride.on = true; ride.playing = true; $('r-play').textContent = 'Pause';
  rider.visible = true;
  routesBox.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.route === id)));
  for (const m of rider.userData.kit.registry) for (const mt of m.material) { mt.color.set(r.color).multiplyScalar(0.92); mt.userData.base = mt.color.clone(); }
  const p = pointAt(0);
  flyTo(p, CITY_DIR, 9000, 1500);
  drawProfile();
  $('card').style.display = 'none';
}
function pointAt(s) {
  const { pts, cum } = ride;
  let i = 1; while (i < cum.length - 1 && cum[i] < s) i++;
  const t = THREE.MathUtils.clamp((s - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]), 0, 1);
  const a = pts[i - 1], b = pts[i];
  const ex = city.exag.scale.y;
  const v = new THREE.Vector3(a[0] + (b[0] - a[0]) * t, (a[2] + (b[2] - a[2]) * t) * ex, -(a[1] + (b[1] - a[1]) * t));
  v.userData = { z: a[2] + (b[2] - a[2]) * t, dir: new THREE.Vector3(b[0] - a[0], 0, -(b[1] - a[1])).normalize() };
  return v;
}
function drawProfile() {
  const svg = $('psvg'); const W = svg.clientWidth || 600, H = 120;
  const total = ride.cum.at(-1);
  const zs = ride.pts.map(p => p[2]);
  const zmin = Math.min(-60, ...zs), zmax = Math.max(40, ...zs);
  const X = d => 8 + (d / total) * (W - 16), Y = z => 10 + (zmax - z) / (zmax - zmin) * (H - 24);
  const path = ride.pts.map((p, i) => `${i ? 'L' : 'M'}${X(ride.cum[i]).toFixed(1)} ${Y(p[2]).toFixed(1)}`).join('');
  let s = `<rect x="0" y="${Y(0)}" width="${W}" height="${H - Y(0)}" fill="#e9dcc2"/><line x1="0" x2="${W}" y1="${Y(0)}" y2="${Y(0)}" stroke="${T.ink}" stroke-width="1.5"/>`;
  s += `<text x="${W - 6}" y="${Y(0) - 4}" text-anchor="end" font-family="Archivo Narrow" font-size="11" fill="${T.quiet}">street</text>`;
  for (const z of [-50, -100, -150]) if (z > zmin) s += `<line x1="0" x2="${W}" y1="${Y(z)}" y2="${Y(z)}" stroke="${T.rule}"/><text x="4" y="${Y(z) - 3}" font-family="Archivo Narrow" font-size="10.5" fill="${T.quiet}">−${-z} ft</text>`;
  s += `<path d="${path}" fill="none" stroke="${T.ink}" stroke-width="4.5" stroke-linejoin="round"/><path d="${path}" fill="none" stroke="${esc(ride.route.color)}" stroke-width="2.5" stroke-linejoin="round"/>`;
  for (const st of ride.stations) {
    const doc = st.s.depth_src === 'documented';
    s += `<circle cx="${X(st.d)}" cy="${Y(st.s.z)}" r="${doc ? 4.5 : 2.6}" fill="${doc ? T.ink : '#fff'}" stroke="${T.ink}" stroke-width="1.2"${doc ? '' : ' stroke-dasharray="2 1.5"'}/>`;
    if (doc) s += `<text x="${X(st.d) + 6}" y="${Y(st.s.z) + 4}" font-family="Archivo Narrow" font-weight="700" font-size="11" fill="${T.ink}">${esc(st.s.name)} ${st.s.z} ft (documented)</text>`;
  }
  s += `<line id="pcur" x1="0" x2="0" y1="4" y2="${H - 4}" stroke="${T.ink}" stroke-width="1.5" stroke-dasharray="3 3"/>`;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = s;
  ride.X = X;
}
function stepRide(dt) {
  if (!ride.on) return;
  const total = ride.cum.at(-1);
  if (ride.playing) ride.s = (ride.s + dt * 2200 * ride.speed) % total;
  const p = pointAt(ride.s);
  rider.position.copy(p);
  rider.rotation.y = Math.atan2(-p.userData.dir.z, p.userData.dir.x);
  const sc = span() / 9000; rider.scale.setScalar(Math.max(0.6, sc * 1.6));
  { const t = rig.target(); rig.moveBy(p.clone().sub(t).multiplyScalar(0.08)); }
  const cur = $('pcur'); if (cur) { const x = ride.X(ride.s); cur.setAttribute('x1', x); cur.setAttribute('x2', x); }
  // nearest station ahead
  const next = ride.stations.find(st => st.d >= ride.s) || ride.stations.at(-1);
  const prev = [...ride.stations].reverse().find(st => st.d <= ride.s) || ride.stations[0];
  const near = Math.abs(prev.d - ride.s) < Math.abs(next.d - ride.s) ? prev : next;
  const z = p.userData.z;
  const cls = near.s.depth_src === 'documented' && Math.abs(near.d - ride.s) < 600 ? 'documented' : 'estimated';
  const where = z < -80 && !near.s.routes ? '' : '';
  const label = ride.route.id === 'SI' ? 'SIR' : ride.route.name;
  $('readout').innerHTML = `<span><b>${esc(label)}</b> · ${(ride.s / 5280).toFixed(1)} of ${(total / 5280).toFixed(1)} mi</span>
    <span>Depth <b>${z >= 0 ? '+' : '−'}${Math.abs(Math.round(z))} ft</b> (${cls === 'documented' ? 'documented' : 'estimated'})</span>
    <span>Next: <b>${esc(next.s.name)}</b> ${next.s.z} ft${next.s.depth_src === 'documented' ? ' (documented)' : ''}</span>${where}`;
}

// ---------- sources drawer ----------
function openSources() {
  const dr = $('drawer');
  const groups = [['in use', 'In use in this prototype'], ['planned', 'Planned (Phase 1 and 2)'], ['reference', 'Visual reference only']];
  dr.innerHTML = `<button class="x" aria-label="Close sources">×</button><h2>Sources</h2>
    <p style="color:var(--quiet);margin:0">Every line in the drawing is either sourced, derived by a rule, estimated, or artistic. These are the records behind it.</p>
    <p><a class="btn sheet" href="./specimens.html">Reference sheet: every part beside its photo →</a></p>` +
    groups.map(([k, h]) => `<h3>${h}</h3>` + Object.values(SRC).filter(s => s.status === k).map(s =>
      `<div class="src"><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.t)}</a><div>${esc(s.pub)} · ${esc(s.lic)}</div><div>${esc(s.use)}</div></div>`).join('')).join('');
  dr.querySelector('.x').addEventListener('click', sources.close);
  sources.open();
}
const sources = modal($('drawer')), library = modal($('lib'));

// ---------- train library ----------
let libBuilt = false;
function openLibrary() {
  const lib = $('lib');
  if (!libBuilt) { buildLibrary(lib); libBuilt = true; }
  library.open();
}
function carModel(spec, color) {
  const g = new THREE.Group(); const k = new Kit(g);
  const { w, h } = DIV[spec.div]; const len = spec.len;
  const x0 = -len / 2, x1 = len / 2, z0 = -w / 2, z1 = w / 2, y0 = 1.2, y1 = y0 + h - 1.4;
  k.B(x0 + 3, x1 - 3, 0, y0, z0 + 1, z1 - 1, '#3c3c3c', { line: L.THIN });
  k.B(x0, x1, y0, y1, z0, z1, P.steel, { faces: { py: P.steelDark }, line: L.INK });
  if (spec.gangway) k.B(x1, x1 + 1.6, y0 + 0.6, y1 - 0.6, z0 + 0.6, z1 - 0.6, '#2b2d42', { line: L.THIN });
  const dw = spec.wide ? 4.8 : 4.2;
  for (let i = 0; i < spec.doors; i++) {
    const dx = x0 + len * (i + 0.5) / spec.doors;
    k.B(dx - dw / 2, dx + dw / 2, y0 + 0.5, y0 + 6.6, z1, z1 + 0.06, '#c4c9cc', { line: L.THIN, flat: true });
    k.B(dx - dw / 2 + 0.4, dx + dw / 2 - 0.4, y0 + 3.9, y0 + 6.0, z1 + 0.06, z1 + 0.1, P.glass, { outline: false, flat: true });
    if (i < spec.doors - 1) { const wx = x0 + len * (i + 1) / spec.doors; k.B(wx - 3.4, wx + 3.4, y0 + 4, y0 + 7, z1, z1 + 0.08, P.glass, { line: L.THIN, flat: true }); }
  }
  k.B(x0, x1, y0 + 8.1, y0 + 8.6, z1, z1 + 0.06, color, { outline: false, flat: true });
  k.B(x1 - 0.06, x1, y0 + 3.6, y0 + 6.8, z0 + 0.8, z1 - 0.8, P.glass, { line: L.THIN, flat: true });
  for (const x of [x0 + 8, x1 - 16]) k.B(x, x + 8, y1, y1 + 0.8, z0 + 1.6, z1 - 1.6, P.steelDark, { line: L.THIN });
  return g;
}
function buildLibrary(lib) {
  const r2 = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  const W = 680, H = 300; r2.setSize(W, H); r2.setPixelRatio(1);
  const sc = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-48, 48, 48 * H / W, -48 * H / W, -500, 500);
  cam.position.set(1, 0.7, 1.15).normalize().multiplyScalar(100); cam.lookAt(0, 6, 0);
  const saved = lineMats.map(m => m.resolution.clone());
  for (const m of lineMats) m.resolution.set(W, H);
  const cards = CARS.map(spec => {
    const lines = [...(spec.lines.verified || []), ...(spec.lines.typical || [])];
    const g = carModel(spec, colorFor(lines[0] || 'S'));
    sc.add(g); r2.render(sc, cam); const url = r2.domElement.toDataURL('image/png'); sc.remove(g);
    const chip = (n, v) => `<span class="chip${v ? '' : ' todo'}${DARK_TEXT.has(n) ? ' dark' : ''}" style="background:${esc(colorFor(n))}" title="${v ? 'verified on a cited page' : 'typical assignment, to verify'}">${esc(n === 'SIR' ? 'SI' : n)}</span>`;
    const { w } = DIV[spec.div];
    return `<article class="car"><img src="${url}" alt="${esc(spec.id)} car drawn to scale"><div class="bd">
      <h3>${esc(spec.id)}</h3>
      <div>${(spec.lines.verified || []).map(n => chip(n, true)).join('')}${(spec.lines.typical || []).map(n => chip(n, false)).join('')}</div>
      <dl><dt>Division</dt><dd>${spec.div === 'A' ? 'A (numbered lines, narrower cars)' : 'B (lettered lines, wider cars)'}</dd>
      <dt>Size</dt><dd>${spec.len} ft long, ${w === 10 ? '10 ft' : '8 ft 9 in'} wide</dd>
      <dt>Builder</dt><dd>${esc(spec.builder)}</dd><dt>Built</dt><dd>${esc(spec.years)}</dd>
      <dt>In service</dt><dd>${spec.count.toLocaleString()} cars</dd></dl>
      ${spec.note ? `<div>${esc(spec.note)}</div>` : ''}</div></article>`;
  });
  lineMats.forEach((m, i) => m.resolution.copy(saved[i]));
  r2.dispose();
  lib.innerHTML = `<button class="x" aria-label="Close library">×</button>
    <h2>Every train running under New York</h2>
    <p class="sub">The ${CARS.length} car classes in active service, all drawn at the same scale so you can compare them. Solid bullets are line assignments confirmed on a cited page. Dashed bullets are typical assignments still to verify, since they change often.</p>
    <div class="grid">${cards.join('')}</div>
    <p class="foot">Sources: ${srcLinks(TRAIN_SOURCES)}. Car bodies are drawn simplified from published dimensions, not traced from drawings.</p>`;
  lib.querySelector('.x').addEventListener('click', library.close);
}
onKey('back', () => { ui.close(); $('card').style.display = 'none'; $('help').hidden = true; }); // open modals close themselves on Esc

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
  // fixed 60 Hz simulation for walking (ADR 0005), rendering interpolates
  acc += dt; let n = 0;
  while (acc >= DT && n < MAX_STEPS) { if (mode === 'station') fx.tick(DT); acc -= DT; n++; }
  if (n === MAX_STEPS) acc = 0;
  if (chunk.visible) fx.frame(dt, acc / DT, sp, truth, labelsOn && !document.body.classList.contains('hide-labels'));
  if (chunk.visible && fx.cutZ !== shownCut) showCut();
  if (now - lostAt > 250) { lostAt = now; $('lost').hidden = !(mode === 'station' && chunk.visible && fx.view !== 'walk' && !rig.flying && !fx.anyOnScreen()); }
  if (chunk.visible) { inkLOD(stage.clientHeight / sp); updatePeople(camera, stage.clientHeight / sp, renderer.getPixelRatio()); }
  stepBubbles(); stepRide(dt);
  updateHud();
  halftone.render(scene, camera, mode === 'station' && chunk.visible); // in a station, dots only on earth
  if (chunk.visible) { if (SS_LINES) outline.render(scene, camera, 1, stage.clientHeight / sp); else renderSilhouette(); }
  labelRenderer.render(scene, camera);
  for (const b of bubbles) b.o.element.style.zIndex = BUBBLE_Z; // the label renderer depth-sorts; speech always on top
  requestAnimationFrame(frame);
}
resize();
setCamera(CITY_TARGET, CITY_DIR, CITY_SPAN());
const start = (location.hash || '#map').slice(1);
go(start === here.id || start === 'station' ? 'station' : ['map', 'ride'].includes(start) ? start : 'map');

if (start === 'network') net.open();
if (start === 'trains') openLibrary();
if (start === 'sources') openSources();
requestAnimationFrame(frame);
