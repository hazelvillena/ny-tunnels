// Below Ground: the city map, a walkable drawing of every station, ride mode, the Library, sources.
import { PHONE } from './core/phone.js';
import * as THREE from 'three';
import { T, DARK_TEXT } from './theme.js';
import { esc } from './core/html.js';
import { createRig } from './core/camera.js';
import { createHalftone } from './render/halftone.js';
import { createGlide, bare } from './render/glide.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { lineMats } from './ink.js';
import { createComplex } from './complex.js';
import { inkLOD, setHot } from './station/build.js';
import { createOutline } from './render/outline.js';
import { kindOf } from './render/wash.js';
import { createItem } from './render/item.js';
import { updatePeople } from './people/sprites.js';
import { dress } from './people/cast.js';
import { createHunt, near as nearGuest, randFrom } from './people/guest.js';
import { createProvenance } from './ui/provenance.js';
import { bullet } from './ui/facts.js';
import { createStationUI } from './ui/station.js';
import { createPeeks } from './ui/pins.js';
import { steer, homeward } from './nav/steer.js';
import { createLift } from './ui/lift.js';
import { createSlice } from './ui/slice.js';
import { createPlace } from './ui/place.js';
import { createMonitor } from './ui/monitor.js';
import { createChrome } from './ui/chrome.js';
import { createSearch } from './ui/search.js';
import { createNear } from './ui/near.js';
import { createNames } from './ui/names.js';
import { createLines } from './data/lines.js';
import { stationIndex, placesOf } from './data/find.js';
import { createInput } from './core/input.js';
import { DT, MAX_STEPS } from './core/loop.js';
import { createPace } from './core/pace.js';
import { MAP, INSIDE, nextStop, rest } from './core/stops.js';
import { load } from './data/load.js';
import { buildCity, MAPPED, ROUTE_ALIAS } from './city.js';
import { buildNetwork } from './ui/network.js';
import { createCards } from './ui/cards.js';
import { createSources } from './ui/sources.js';
import { landing, opening } from './core/landing.js';
import { createLibrary } from './ui/library.js';
import { createRide } from './modes/ride.js';
import { depthOf } from './data/depth.js';

const $ = id => document.getElementById(id);

// ---------- renderer ----------
const stage = $('stage');
const TOUCH = matchMedia('(pointer:coarse)').matches;
if (TOUCH) document.body.classList.add('touch');
// every scene pass renders into its own MSAA target; the canvas only gets full-screen quads, so no canvas MSAA. Keep the
// drawing buffer only for ?debug screenshots: both cost a lot of GPU memory on phones.
const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, preserveDrawingBuffer: location.search.includes('debug') });
renderer.localClippingEnabled = true; // the level cut and train ends clip per material (complex.js)
stage.appendChild(renderer.domElement);
const halftone = createHalftone(renderer, { paper: T.bg, samples: TOUCH && devicePixelRatio > 2 ? 2 : 4 });
const glide = TOUCH ? createGlide(renderer, { paper: T.bg }) : null; // under fingers, the last picture moves while the next is drawn
// screen-space outlines (detail system, render/outline.js)
const outline = createOutline(renderer, { ink: T.ink, accent: T.accent, shade: T.shade });
const labelRenderer = new CSS2DRenderer({ element: $('labels') });
const scene = new THREE.Scene();
scene.matrixWorldAutoUpdate = false; // once a frame (below), not once for each of its passes
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const H0 = 150000;                     // frustum height (ft) at zoom 1
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1e6, 1e6);
const rig = createRig(camera, renderer.domElement, H0);
const span = rig.span;

const CITY_DIR = new THREE.Vector3(0.9, 1.25, 1.1).normalize();
function setCamera(target, dir, sp) { rig.view(target, dir, sp, false); }

// ---------- data ----------
const [data, registry] = await Promise.all(['system.json', 'complexes/index.json'].map(load));
for (const c of registry.complexes) for (const st of c.stops) MAPPED[st] = c.id;
const city = buildCity(data);
scene.add(city.root);
// a route bullet's colour, by GTFS id, alias or bullet name (SIR, S) as system.json records them
const routeOf = name => data.routes.find(r => (ROUTE_ALIAS[r.id] || r.id) === name || r.name === name);
// (one the schedule leaves out, such as the W at weekends, takes the colour of a route it shares a station with)
const colorFor = name => (routeOf(name) || data.stations.filter(s => s.routes.includes(name)).flatMap(s => s.routes).map(routeOf).find(Boolean) || routeOf('S')).color;

// every MTA track, for the tunnels on from a station (station/approach.js); a station still draws without it
const tracks = fetch('./data/tracks.json').then(r => r.json()).then(d => d.tracks).catch(() => null);
const lines = createLines(data), index = stationIndex(data, MAPPED, registry.complexes);
const DRAWN = registry.complexes.map(c => c.id);
// the complex on the drawing board: the one the hash names (#fulton), else the first in the registry
let here = registry.complexes.find(c => c.id === location.hash.slice(1)) || registry.complexes[0], fx = null;
const net = buildNetwork(document.getElementById('net'), data, { mapped: MAPPED, complexes: registry.complexes, colorFor, onOpen: id => { net.close(); openComplex(id); } });
const cards = createCards($('card'), { colorFor, place: id => drawnPlaces.find(p => p.ids.some(s => MAPPED[s] === id)).id, onOpen: id => openComplex(id), onNext: visit });
const sources = createSources($('drawer'));
const library = createLibrary($('lib'), { colorFor, srcLinks: cards.srcLinks, stations: registry.complexes, routesOf: c => [...new Set(c.stops.flatMap(id => data.stations.find(s => s.id === id)?.routes || []))], onOpen: id => openComplex(id) });
const ride = createRide({ scene, city, data, rig, flyTo, cityDir: CITY_DIR, enter: id => (mode === 'ride' ? ride.start(id) : go('ride', id)) });

// ---------- the complex, placed at its real spot ----------
const input = createInput(window);
const mates = c => registry.complexes.filter(x => c.hub && x.hub?.id === c.hub.id);
const PLATE = location.search.includes('plate'); // a station on its own, for its picture in the Library (tools/plates.mjs)
const draw = c => createComplex(`./data/complexes/${c.file}`, { hub: !PLATE && c.hub && { url: `./data/complexes/hub-${c.hub.id}.json`, others: mates(c).filter(x => x !== c).map(x => ({ id: x.id, url: `./data/complexes/${x.file}` })) },
  scene, camera, rig, renderer, input, lines, tracks: PLATE ? null : tracks, colorFor, onNext: visit, bubble: (...a) => bubble(...a), highlight: it => outline.select(it?.object, it?.instance) });

const label = c => { $('again').hidden = false; $('again').textContent = c.short; }; // the way back into the station you were in
// put a drawn complex on the board: every control acts on it from here on
function mount(c, next) {
  const old = fx; here = c; fx = next; pace.fresh();
  old?.dispose();
  label(c); met = false; if (hunt?.at === c.id) fx.host(dress('zohran'), randFrom(hunt.at, hunt.wins));
  fx.near = near.spot && [near.spot.x, near.spot.y];
  ui.bind(fx); lift.bind(fx); slice.bind(fx); place.bind(fx); monitor.bind(fx); hubBar(c);
  if (window.__nyt) window.__nyt.fx = fx;
  outline.join(fx.root);
}
// on a phone they are in the station's panel, off the drawing
const seatHub = () => { const el = $('hub'); if (PHONE.matches) $('place').querySelector('.in').before(el); else $('monitor').before(el); };
seatHub(); PHONE.addEventListener('change', seatHub);
// the lines of a transfer complex, as one row of bullets: press one to change to it
function hubBar(c) {
  const all = mates(c), el = $('hub'); el.hidden = all.length < 2; document.body.classList.toggle('hubbed', all.length > 1);
  el.replaceChildren(...all.map(x => {
    const s = data.stations.find(y => y.id === x.anchor_stop), b = document.createElement('button'); b.type = 'button';
    b.setAttribute('aria-pressed', String(x === c)); b.title = x === c ? `${x.short}: you are here` : `Change to ${x.short}`;
    b.innerHTML = s.routes.map(r => `<i style="background:${esc(colorFor(r))}"${DARK_TEXT.has(r) ? ' class="dark"' : ''}>${esc(r)}</i>`).join('');
    b.onclick = () => { if (x !== here) openComplex(x.id, { stop: x.anchor_stop }); };
    return b;
  }));
}
// a station's drawing, made ahead of need as you near it on the map (below): one at a time
let kept = null;
function make(c) {
  if (kept?.c === c) return kept.fx;
  drop(); kept = { c, fx: draw(c) }; return kept.fx;
}
function drop() { const k = kept; kept = null; k?.fx.then(x => { if (x !== fx) x.dispose(); }); }
// open a station without leaving the page. From the map it is one flight, from where you are down to the platform;
// `whole`: to all of it, not one platform; `there`: you zoomed in on it yourself, and it appears under your hand, the camera untouched
let trip = 0, warm = false;
async function openComplex(id, { stop = null, quiet = false, there = false, whole = false } = {}) {
  const c = registry.complexes.find(x => x.id === id); if (!c) return;
  const mine = ++trip, from = mode;
  if (c.id !== here.id || !fx) {
    const a = data.stations.find(s => s.id === (stop || c.anchor_stop)) || data.stations.find(s => c.stops.includes(s.id)), change = from === 'station' && mates(c).includes(here); // a transfer: the same drawing, seen from the other station
    const shown = there ? null : onItsWay(c, change), slow = there && setTimeout(() => onItsWay(c), 1200); await shown;
    // from another station: up over the city's tracks to this one, while its drawing is made
    if (from !== 'map' && !change) { go('map', null, { target: new THREE.Vector3(a.x, 0, -a.y), span: 3600 }); await flown(); }
    const next = await make(c).catch(e => { clearTimeout(slow); if (mine === trip) arrived(); throw e; }); clearTimeout(slow);
    if (mine !== trip) return;
    kept = null; mount(c, next); $('toast').hidden = true;
  }
  if (!quiet) history.pushState(null, '', `#${c.id}`);
  if (there) { go('station', null, { stay: true }); arrived(); return; }
  if (from === 'map' && !whole) { warm = stale = true; await painted(); if (mine !== trip) return; go('station', null, { inside: stop, turnBy: Math.log(span() / 9000) / Math.log(span() / 90) }); }
  else { go('station'); if (stop) fx.arrive(stop); }
  lift.sync(); arrived();
}
// its first picture, which readies everything in it, is drawn before the flight and not during it
const painted = () => new Promise(done => { const t0 = performance.now(), wait = () => (warm && performance.now() - t0 < 1500 ? setTimeout(wait, 16) : done()); wait(); });
const flown = () => new Promise(done => { const t0 = performance.now(), wait = () => (rig.flying && performance.now() - t0 < 4000 ? setTimeout(wait, 60) : done()); setTimeout(wait, 60); });
// a stop anywhere in the city: its drawing if there is one, else its place on the map and what is known about it
function visit(stopId) {
  const s = data.stations.find(x => x.id === stopId); if (!s) return;
  if (MAPPED[s.id]) { openComplex(MAPPED[s.id], { stop: s.id }); return; }
  trip++; arrived(); go('map', null, { target: new THREE.Vector3(s.x, 0, -s.y), span: 9000 }); cards.stationCard(s, lines.neighbours(s.id));
}
addEventListener('popstate', () => { const id = location.hash.slice(1) || 'map'; if (registry.complexes.some(c => c.id === id)) openComplex(id, { quiet: true }); else go(landing(id, DRAWN)); });
// pressed, a station answers at once: a card in the middle of the screen, there before the work of drawing it begins, that
// clears as the way in opens
const painting = () => new Promise(done => requestAnimationFrame(() => setTimeout(done, 0)));
async function onItsWay(c, change = false) {
  const el = $('opening'), p = drawnPlaces.find(x => x.id === c.id), [verb, name, bul] = el.children; clearTimeout(onItsWay.t); onItsWay.at = performance.now();
  verb.textContent = change ? 'Changing to' : 'Opening'; name.textContent = p?.name || c.short; bul.innerHTML = (p?.routes || []).map(r => bullet(r, colorFor(r))).join('');
  el.hidden = false; await painting(); el.classList.add('on'); await painting();
}
function arrived() { const el = $('opening'); if (el.hidden) return; clearTimeout(onItsWay.t); onItsWay.t = setTimeout(() => { el.classList.remove('on'); onItsWay.t = setTimeout(() => { el.hidden = true; }, 300); }, Math.max(0, 500 - (performance.now() - onItsWay.at))); }
function say(text, ms = 4200) { const t = $('toast'); t.textContent = text; t.hidden = false; clearTimeout(say.t); say.t = setTimeout(() => { t.hidden = true; }, ms); }

// ---------- the map up close ----------
// a look inside the busiest places on screen (ui/pins.js)
const MAP_CLOSEST = 1200, DIVE = 3600, AHEAD = 9000, HALO = 42000; // (HALO: where his ring shows) ft of view height: the closest the map goes; where it turns into the station under it; where that station's drawing is made
const onMap = (s, cam, ex = city.exag.scale.y) => new THREE.Vector3(s.x, s.z * ex, -s.y).project(cam);
const stationBoxes = (cam, ex) => data.stations.map(s => { const p = onMap(s, cam, ex); return [p.x, p.y, p.x, p.y]; });
// (stations a passage joins into one drawing are one place)
const drawnPlaces = index.filter((e, i) => e.id && index.findIndex(x => x.id === e.id) === i).map(e => ({ id: e.id, name: e.name, ...(all => ({ routes: [...new Set(all.flatMap(x => x.routes))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })), ids: all.flatMap(x => x.stops.map(s => s.id)) }))(index.filter(x => x.id === e.id)), at: e.stops.find(s => MAPPED[s.id] === e.id), rank: registry.complexes.find(c => c.id === e.id).riders || 0 }));
const peeks = createPeeks({ places: drawnPlaces, colorFor, onOpen: p => openComplex(p.id),
  project: p => { const q = onMap(p.at, camera); return [(q.x + 1) / 2 * innerWidth, (1 - q.y) / 2 * innerHeight]; },
  panels: () => [...document.querySelectorAll('#top>*,#tools>*,#hud>*,#place,#compass,#navc,#hint,#card,#bar,#welcome')].map(el => el.getBoundingClientRect()).filter(r => r.width).map(r => [r.left, r.top, r.right, r.bottom]) });
for (const id of ['labels', 'peeks']) rig.through($(id));
const over = (p, sp) => { const t = rig.over(); return Math.hypot(p.x - t.x, p.z - t.z) < sp; };
// the drawn station nearest the middle of the screen, and how far off it is
function nearestPlace() { const t = rig.over(), d = p => Math.hypot(p.at.x - t.x, -p.at.y - t.z), p = drawnPlaces.reduce((a, b) => (d(b) < d(a) ? b : a)); return { ...p, d: d(p) }; }
// zooming in goes in: close over a drawn station, the map becomes its drawing
let diving = null, diveAt = 0;
function dive(sp) {
  if (mode !== 'map' || rig.flying) return;
  if (sp > DIVE) diving = null;
  if (sp > AHEAD) return;
  const p = nearestPlace();
  if (p.d > sp * (TOUCH ? 0.9 : 0.45) || diving === p.id) return;
  // its drawing is made while your hand is off the map, so nothing stalls under it
  const c = registry.complexes.find(x => x.id === p.id), ready = c === here && fx || kept?.c === c;
  if (!ready && !rig.held) make(c);
  if (sp < DIVE && (ready || !rig.held)) { diving = p.id; openComplex(p.id, { there: true }); }
}
// and zooming out comes back up: far enough over a station, you are on the map again, where you are
const SURFACE = 6500;
const overStation = () => mode === 'station' && !rig.flying && fx.view !== 'walk' && fx.view !== 'section';
// not on the way in: a press or a touch cuts the flight short while it is still high up, and the move finishes (settle)
function surface(sp) { if (overStation() && !(rig.zoomed > 0) && Math.min(sp, rig.heading()) > SURFACE) leave({ stay: true }); }
function leave(at) { diving = null; history.pushState(null, '', '#map'); go('map', null, at); }
const upFrom = () => leave({ target: rig.over(), span: SURFACE });
// let go between the two, the drawing finishes the move: in to the whole station, or out to the map
let calm = 0, was = 0;
function settle(now, sp) {
  if (!rig.zoomed || rig.held || rig.flying || Math.abs(sp / was - 1) > 0.002) { was = sp; calm = now; return; }
  if (now - calm < 160) return;
  const dir = rig.zoomed; rig.zoomed = 0; if (!overStation()) return;
  const all = fx.whole(), to = rest(sp, all.span, dir);
  if (to === 'map') upFrom(); else if (to) rig.view(all.target, rig.dir(), all.span);
}
// a press of + or −, or a double tap, goes to the next framing (core/stops.js) about a point of the screen
rig.pace = (dir, x = 0, y = 0) => {
  const sp = rig.heading();
  if (mode === 'map') {
    const to = nextStop([wholeCity().span, ...MAP], sp, dir);
    if (to === null && dir > 0) { const p = nearestPlace(); if (p.d < sp) openComplex(p.id, { whole: true }); }
    else if (to === null || to === wholeCity().span) showCity(1200);
    else rig.zoomAt(sp / to, x, y);
    rig.zoomed = 0; return true;
  }
  if (!overStation()) return false;
  const all = fx.whole(), to = nextStop([all.span, ...INSIDE.filter(s => s < all.span / 1.6)], sp, dir);
  if (to === null && dir < 0) upFrom(); else if (to === null) return false; else if (to === all.span) rig.view(all.target, rig.dir(), all.span);
  else { rig.zoomAt(sp / to, x, y); rig.zoomed = 0; }
  return true;
};
// a zoom leans towards what is drawn, so it never ends on blank paper
rig.steer = (f, x, y, cam) => (mode === 'station' && fx.view === 'walk' ? [x, y] : steer(mode === 'station' ? fx.boxesOn(cam) : stationBoxes(cam, exagFor(H0 / cam.zoom / f)), f, x, y)); // the map flattens to true depth on the way in

rig.onIdle = () => { if (mode === 'station' && fx.view === 'walk') return; camera.updateMatrixWorld(); const by = homeward(mode === 'station' ? fx.boxesOn(camera) : stationBoxes(camera)); if (by) rig.slideBy(...by); };

// ---------- layout + HUD ----------
// how sharp each level of the pace (core/pace.js) is: px drawn per css px, and the ink's finer grid over that
const SHARP = (TOUCH ? [[2.5, 1], [2, 1], [1.5, 1], [1.25, 1]] : [[2, 2], [2, 1], [1.5, 1], [1.25, 1]]).filter(([px], i, all) => !i || px < devicePixelRatio || all[i][1] < all[i - 1][1]);
const sharpen = i => { renderer.setPixelRatio(Math.min(devicePixelRatio, SHARP[i][0])); outline.fine = SHARP[i][1]; glide?.drop(); stale = true; };
const pace = createPace({ steps: SHARP.length, apply: sharpen });
const covered = () => $('lib').open || $('net').open; // a full page lies over the drawing: it waits
const everyFrame = /debug/.test(location.search) && !/pace/.test(location.search); // pictures taken for checks are always the full drawing
let stale = true; // the canvas was just resized, which clears it: draw now, whatever the pace says
function resize() {
  stale = true; glide?.drop();
  const w = stage.clientWidth, h = stage.clientHeight, a = w / h;
  renderer.setSize(w, h); labelRenderer.setSize(w, h);
  const s = a < 1 ? H0 / a : H0;
  camera.left = -s * a / 2; camera.right = s * a / 2; camera.top = s / 2; camera.bottom = -s / 2;
  camera.updateProjectionMatrix();
  for (const m of lineMats) m.resolution.set(w, h).divideScalar(outline.bold);
  if (TOUCH) rig.cc.minZoom = H0 / wholeCity().span / 1.3; // no farther out than the city with some sea round it
  ride.drawProfile();
}
window.addEventListener('resize', resize);

const narrow = $('narrow'), sbar = $('scalebar'), stxt = $('scaletxt');
function updateHud() {
  const tg = rig.target(), o = tg.clone().project(camera), n = tg.clone().add(new THREE.Vector3(0, 0, -100)).project(camera);
  narrow.setAttribute('transform', `rotate(${(Math.atan2(n.x - o.x, n.y - o.y) * 180 / Math.PI).toFixed(1)})`);
  const ftPerPx = (camera.right - camera.left) / camera.zoom / stage.clientWidth;
  city.bold(ftPerPx);
  const steps = [5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
  const ft = steps.find(f => f / ftPerPx >= 60) || 20000;
  const px = Math.round(ft / ftPerPx);
  sbar.setAttribute('width', px + 4);
  sbar.innerHTML = `<rect x="1" y="6" width="${px / 2}" height="6" fill="${T.ink}"/><rect x="${1 + px / 2}" y="6" width="${px / 2}" height="6" fill="#f6f3ec" stroke="${T.ink}"/><rect x="1" y="6" width="${px}" height="6" fill="none" stroke="${T.ink}" stroke-width="1.2"/>`;
  const ex = exagFor(span());
  stxt.textContent = `${ft >= 5280 ? (ft / 5280).toFixed(ft % 5280 ? 1 : 0) + ' mi' : ft + ' ft'}${ex > 1.5 ? ` · depth ×${ex.toFixed(0)}` : ' · true depth'}`;
}

// depth exaggeration eases to true scale as you zoom in
function exagFor(sp) {
  const e = THREE.MathUtils.clamp((Math.log(sp) - Math.log(1500)) / (Math.log(40000) - Math.log(1500)), 0, 1);
  return 1 + 14 * e * e * (3 - 2 * e);
}

// ---------- modes ----------
let mode = 'map';
const NONE = { visible: false, position: new THREE.Vector3() }; // the drawing while there is none
function flyTo(target, dir, sp, ms = 1600) {
  rig.cc.smoothTime = reduce ? 0 : Math.min(0.6, ms / 3000);
  rig.view(target, dir, sp, !reduce);
  setTimeout(() => { rig.cc.smoothTime = 0.35; }, ms);
}
const CITY_TARGET = new THREE.Vector3(12000, 0, -1000), CITY_WIDE = 100000; // centres the five boroughs on a wide screen
// a tall screen turns the city until it stands as tall as the screen does, north still up the page
const tall = () => innerWidth < innerHeight;
const upright = (() => {
  const at = data.stations.map(s => new THREE.Vector3(s.x, 0, -s.y)), tip = CITY_DIR.y, flat = Math.hypot(CITY_DIR.x, CITY_DIR.z), up = new THREE.Vector3(0, 1, 0); let best = null;
  for (let deg = -60; deg <= 60; deg += 5) {
    const a = deg * Math.PI / 180, dir = new THREE.Vector3(Math.sin(a) * flat, tip, Math.cos(a) * flat), R = new THREE.Vector3().crossVectors(up, dir).normalize(), U = new THREE.Vector3().crossVectors(dir, R);
    const x = at.map(p => p.dot(R)).sort((a, b) => a - b), y = at.map(p => p.dot(U)).sort((a, b) => a - b), w = x.at(-1) - x[0], h = y.at(-1) - y[0], ft = Math.max(w / 0.86, h / 1.5); // ft across a phone's width
    if (!best || ft < best.span) best = { dir, span: ft, target: R.multiplyScalar((x[0] + x.at(-1)) / 2).addScaledVector(U, (y[0] + y.at(-1)) / 2) };
  }
  return best;
})();
const wholeCity = () => (tall() ? upright : { target: CITY_TARGET, dir: CITY_DIR, span: CITY_WIDE });
const showCity = ms => { const c = wholeCity(); flyTo(c.target, c.dir, c.span, ms); };

// how the drawn platforms' depths are known, from each stop's depth source ("documented, from MTA records; the rest estimated")
function depthsOf(spec) {
  const byId = new Map(data.stations.map(s => [s.id, s]));
  const known = [...new Set(Object.values(spec.stops || {}).map(st => byId.get(st.stop)).filter(Boolean).map(depthOf).filter(d => d.cls !== 'estimated').map(d => d.word))];
  return known.length ? `${known.join(', ')}; the rest estimated` : 'Estimated';
}
function go(m, route, at = null) {
  if (m === 'network') { net.open(); return; }
  if (m === 'trains') { library.open(); return; }
  if (m === 'sources') { sources.open(); return; }
  if (m === 'station' && !fx) { openComplex(here.id); return; } // the map was landed on: nothing is drawn until it is asked for
  if (mode !== m) welcomed(); mode = m; rig.closest = m === 'station' ? 30 : MAP_CLOSEST;
  document.body.className = document.body.className.replace(/mode-\w+/, '') + ' mode-' + m;
  document.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
  layer.count();
  $('hud').hidden = m === 'ride'; $('where').hidden = m !== 'station'; $('where-city').hidden = m !== 'map'; $('hub').hidden = m !== 'station' || mates(here).length < 2; $('cut').hidden = m !== 'station'; syncNav(); $('ridebox').hidden = m !== 'ride';
  if (m !== 'ride') ride.stop();
  cards.hide(); place.close(); chrome.closeMenu();
  if (m !== 'station') { ui.close(); delete document.body.dataset.view; }
  if (m === 'map') {
    if (!at) showCity(1800); else if (!at.stay) flyTo(at.target, rig.dir(), at.span, 1800);
    $('hint').textContent = document.body.classList.contains('touch') ? 'Pinch to zoom · tap a station' : 'Drag to move · scroll to zoom · press a station to look inside'; chrome.hint('map');
  } else if (m === 'station') {
    if (at?.stay) fx.setView('axon', { stay: true }); else if (at) fx.goInside(at.inside, { pace: 1.25, turnBy: THREE.MathUtils.clamp(at.turnBy, 0.2, 1) }); else fx.setView('axon');
    ui.showView('axon');
    // the hint is the current view's (ui.showView)
  } else if (m === 'ride') {
    ride.start(route ?? ride.route?.id ?? data.routes[0].id);
  }
}
document.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => { if (mode === 'station' && b.dataset.mode === 'map') history.pushState(null, '', '#map'); go(b.dataset.mode); }));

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
  onChange: k => { truth = k; outline.kind(k && k !== 'all' ? o => kindOf(o, o.userData.part) === k : null); city.markers[0].material.opacity = k ? 0.35 : 1; }, // city: only documented stations stay bold
});
let labelsOn = true;

// ---------- picking: stations (city), elements + walking (chunk) ----------
const ray = new THREE.Raycaster(), BODY = 2.5; // ft: half a person's width with their bag, which a card stands clear of
// first hit that isn't cut away by the section or level planes
// where the card points: the picked spot on screen, followed as the view or a person moves; null when off screen
function anchorOf(h, spot) {
  const o = h?.object, local = !o ? null : o.userData.person ? new THREE.Vector3(0, 0.7, 0) : o.worldToLocal(h.point.clone());
  return () => {
    if (o) for (let q = o; q; q = q.parent) if (!q.visible) return null;
    const s = (o ? o.localToWorld(local.clone()) : fx.root.localToWorld(spot.at.clone())).project(camera), b = renderer.domElement.getBoundingClientRect();
    return Math.abs(s.x) > 1 || Math.abs(s.y) > 1 ? null : { x: b.left + (s.x + 1) / 2 * b.width, y: b.top + (1 - s.y) / 2 * b.height, w: o?.userData.person ? BODY * b.height / span() : 0 };
  };
}
function pick(r) {
  const kept = h => ([].concat(h.object.material)[0].clippingPlanes || []).every(p => p.distanceToPoint(h.point) >= -0.5);
  return r.intersectObjects(fx.pickables(), false).find(kept);
}
const ndcOf = e => { const b = renderer.domElement.getBoundingClientRect(); return new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1); };
renderer.domElement.addEventListener('dblclick', e => {
  if (TOUCH) return; // two taps zoom (core/touch.js)
  if (mode !== 'station' || fx.view === 'walk') return;
  ray.setFromCamera(ndcOf(e), camera);
  const h = pick(ray); if (!h) return;
  const d = fx.describe(h.object);
  if (d.go) { d.go(); return; }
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
  if (e.buttons || e.pointerType === 'touch') return;
  if (mode === 'map') { const s = markerAt(e, 14); peeks.point(s?.id); renderer.domElement.style.cursor = s ? 'pointer' : ''; return; }
  if (mode !== 'station') return;
  hoverE = e; if (!hoverQueued) { hoverQueued = true; requestAnimationFrame(hoverPick); }
});
rig.cc.addEventListener('controlstart', () => { hoverE = null; ui.hover(null); setHot(null); });
renderer.domElement.addEventListener('pointerleave', () => { ui.hover(null); setHot(null); });
// the station marker nearest the pointer, within `px`
function markerAt(e, px) {
  const c = ndcOf(e); let best = null;
  for (const s of data.stations) { const p = onMap(s, camera), d = Math.hypot((p.x - c.x) * innerWidth / 2, (p.y - c.y) * innerHeight / 2); if (d < px && (!best || d < best.d)) best = { d, s }; }
  return best?.s;
}
let down = null;
renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', e => { if (e.pointerType !== 'touch' && down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) <= 5) press(e); });
rig.onTap = press;
rig.eager = () => mode === 'station' && fx.view === 'walk';
// the thing you pressed, live in its card (render/item.js); the next frame puts the drawing's own detail back
const item = createItem({ renderer, scene, still: reduce, detail: (cam, px) => { inkLOD(px, 'axon'); updatePeople(cam, px, 1); scene.updateMatrixWorld(); } });
const PIC = '<canvas class="item" role="img" tabindex="0" aria-label="What you pressed. Drag to turn it"></canvas>';
function look(hit) {
  glide?.drop(); stale = true;
  item.show($('detail').querySelector('.item'), hit, fx.alongAt(hit.point, hit.object.userData.station)); preview(performance.now());
}
function preview(now) {
  if (!item.live || glide?.drawing) return; // never in the middle of a picture drawn a pass at a time
  if ($('detail').hidden || mode !== 'station') { item.drop(); return; }
  item.draw(fx.view === 'axon' || fx.view === 'walk' ? rig.dir() : fx.overview.dir, now);
}
// what a click or a tap on the drawing does
function press(e) {
  const r = renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  if (fx?.root.visible) {
    const h = pick(ray);
    if (mode === 'station' && !h?.object.userData.person && fx.click(ray, e.shiftKey)) { ui.close(); return; }
    if (mode === 'station') {
      const spot = fx.floorAt(ray);
      if (spot) fx.wave(spot);
      const him = hunt && h?.object === fx.guest?.sprite; if (him) win(true);
      if (h || spot) { const d = h ? fx.describe(h.object) : fx.describe({ userData: { room: spot.room } }); d.spot = spot; d.pic = PIC; if (him) { d.cheer = FOUND; d.text += ` You have found him ${hunt.wins === 1 ? 'once' : `${hunt.wins} times`}. ${nextUp()}`; } fx.select(d.part, h && { object: h.object, instance: h.instanceId }); ui.open(d, anchorOf(h, spot)); look(h || spot.hit); } else { ui.close(); layer.clear(); }
      return;
    }
    if (h) { cards.infoCard(h.object.userData.info); return; }
  }
  const s = mode === 'map' && markerAt(e, TOUCH ? 24 : 12);
  if (s) cards.stationCard(s, lines.neighbours(s.id)); else cards.hide();
}

// ---------- the one guest: getting close to him is a win, and he moves on (people/guest.js) ----------
// `?zohran=<station id>` puts him there; pictures taken for checks leave him out
const WANT = new URLSearchParams(location.search).get('zohran'), chest = new THREE.Vector3();
const hunt = PLATE || /debug/.test(location.search) && !WANT ? null : createHunt({ stations: drawnPlaces.flatMap(p => { const c = registry.complexes.find(x => x.id === p.id); return [{ id: p.id, name: p.name, x: p.at.x, y: p.at.y, z: p.at.z, boro: index.find(e => e.id === p.id).boro, riders: c.riders || 0 }]; }), store: localStorage, want: WANT });
const halo = new CSS2DObject(Object.assign(document.createElement('div'), { className: 'halo' })); city.exag.add(halo);
let met = false, seekAt = 0;
function seek(now, sp) {
  if (!hunt || now - seekAt < 250) return; seekAt = now;
  const s = hunt.place; halo.position.set(s.x, s.z, -s.y); halo.visible = mode === 'map' && labelsOn && sp < HALO; // his trail: a glow of gold round his station
  const him = fx?.guest; if (met || mode !== 'station' || !him?.sprite.visible || rig.flying) return;
  const you = fx.playerAt(), p = him.g.localToWorld(chest.set(0, 4, 0)).project(camera);
  if (!nearGuest({ walk: fx.view === 'walk' && fx.started, ft: Math.hypot(you[0] - him.u, you[1] - him.v), rise: Math.abs(fx.playerZ() - him.z), span: sp, x: p.x, y: p.y })) return;
  if (fx.view !== 'walk') { ray.setFromCamera(new THREE.Vector2(p.x, p.y), camera); if (pick(ray)?.object !== him.sprite) return; } // behind a wall he is not found
  win();
}
const FOUND = 'You’ve found Zohran!', nextUp = () => `Next he’s in ${hunt.place.boro === 'Bronx' ? 'the Bronx' : hunt.place.boro}.`;
function win(pressed = false) { // pressed: his card says it
  if (met || !hunt) return; met = true;
  bubble(fx.guest.g, '+1', 2600);
  hunt.found(); if (!pressed) say(`${FOUND} ${hunt.wins} win${hunt.wins === 1 ? '' : 's'}. ${nextUp()}`, 6000);
}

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
const place = createPlace($('place'), { data, colorFor, neighbours: id => lines.neighbours(id), onNext: visit, onOpenPanel: () => { ui.close(); cards.hide(); chrome.closeMenu(); }, onView: v => ui.showView(v),
  city: () => ({ facts: [['Routes', String(city.stats.routes)], ['Stations', String(city.stats.stations)], ['Drawn inside', `${placesOf(registry.complexes).length} places, ${Object.keys(MAPPED).length} stations`], ['Depths', `${city.stats.doc} documented, the rest estimated`], ['Track and stations', 'MTA GTFS, MTA Stations']] }),
  station: () => [['Entrances', `${fx.spec.entrances.length} from MTA data`], ['Depths', depthsOf(fx.spec)]] });
const monitor = createMonitor($('monitor'), { colorFor, still: reduce, onOpen: () => place.open('trains') });
const chrome = createChrome({ onTour: () => { if (mode !== 'station') go('station'); ui.onboard(true); } });
const slice = createSlice($('slice'), { onMove: () => ui.syncSection() });
const lift = createLift($('cut'), { onView: v => ui.showView(v), onSection: () => ui.syncSection() });
const ui = createStationUI({ colorFor, onPick: c => layer.pick(c), onPoint: c => layer.point(c), onOpen: () => { place.close(); chrome.closeMenu(); }, refLinks: r => cards.refLinks(r), onView: () => { lift.sync(true); syncNav(); chrome.hint(fx.view); } });
const named = e => { if (e.id) openComplex(e.id); else visit(e.stops[0].id); };
const search = createSearch($('find-q'), $('find-list'), { index, colorFor, onPick: named, suggest: () => index.filter(e => e.id).sort((a, b) => b.routes.length - a.routes.length).slice(0, 7) });
const names = createNames(city.exag, { index, onPick: named, hoods: () => city.ground.hoods });
const near = createNear($('near'), { scene, data, index, say,
  onMove: p => { if (fx) fx.near = p && [p.x, p.y]; },
  onFound: async (e, p, there) => {
    if (!e.id || !there) { visit(e.stops[0].id); return; }
    await openComplex(e.id); fx.setView('axon', { target: new THREE.Vector3(p.x, 0, -p.y), span: 700 });
  } });
onKey('find', () => search.focus());
onKey('levelUp', () => mode === 'station' && lift.step(-1));
onKey('levelDown', () => mode === 'station' && lift.step(1));
onKey('cutBack', () => mode === 'station' && ui.slide(-4));
onKey('cutOn', () => mode === 'station' && ui.slide(4));
onKey('v1', () => { if (mode === 'station') { fx.setView('axon'); ui.showView('axon'); } });
onKey('v2', () => { if (mode === 'station') { fx.setView('section'); ui.showView('section'); } });
onKey('v3', () => { if (mode === 'station') { fx.setView('plan'); ui.showView('plan'); } });
onKey('v4', () => { if (mode === 'station') { fx.setView('walk'); ui.showView('walk'); } });
// first visit: what you can do here, once (index.html); any first move of your own closes it
const FIRST = ['nyt-welcome', 'nyt-intro', 'nyt-onboarded-2'], busiest = drawnPlaces.toSorted((a, b) => b.rank - a.rank).slice(0, 5);
const welcomed = () => { if ($('welcome').hidden) return; for (const k of FIRST) localStorage.setItem(k, '1'); $('welcome').hidden = $('intro').hidden = true; };
$('w-in').textContent = `Go inside ${busiest[0].name}`; $('w-in').onclick = () => { welcomed(); openComplex(busiest[0].id); };
for (const b of [$('w-look'), $('welcome').firstChild]) b.onclick = welcomed;
rig.cc.addEventListener('control', welcomed);
// the first picture: the five busiest stations, as large as the free part of the screen lets them stand
function firstPicture() {
  const { dir, target } = wholeCity(), R = new THREE.Vector3().crossVectors(camera.up, dir).normalize(), U = new THREE.Vector3().crossVectors(dir, R), w = innerWidth, h = innerHeight, phone = w <= 700;
  const box = id => { const r = $(id)?.getBoundingClientRect(); return r?.width ? r : null; }, card = box('welcome'), foot = box('bar');
  const free = [phone || !card ? 0 : card.right, (box('top')?.bottom || 60) + 8, w - (phone ? 0 : 64), phone ? Math.min(h, card?.top ?? h, foot?.top ?? h) - 8 : h - 24];
  const { span, at } = opening(busiest.map(p => new THREE.Vector3(p.at.x, 0, -p.at.y)).map(p => [p.dot(R), p.dot(U)]), { w, h, free, pad: phone ? 74 : 150 });
  return { span, target: R.multiplyScalar(at[0]).addScaledVector(U, at[1]).addScaledVector(dir, target.dot(dir)) };
}
// inside, a caption under the drawing, gone once you close it or start moving down
const introDone = () => { localStorage.setItem('nyt-intro', '1'); $('intro').hidden = true; };
$('intro-x').onclick = introDone; for (const id of ['cut', 'views', 'where']) $(id).addEventListener('click', introDone);
rig.cc.addEventListener('control', () => { if (!$('intro').hidden) introDone(); });
rig.cc.addEventListener('controlstart', () => { if (mode === 'station') fx.stopFollow(); });

// keyboard
function onKey(a, fn) { input.on(a, fn); }
onKey('truth', () => $('t-truth').click());
onKey('labels', () => $('t-labels').click());
onKey('map', () => go('map'));
onKey('help', () => { $('help').hidden = !$('help').hidden; });
// zoom buttons and keys: from one framing to the next; in a station, zoom about the nearest drawn place so you never zoom into blank paper
const zoomStep = f => { const c = mode === 'station' && f > 1 ? fx.contentNear() : null; if (rig.pace(f > 1 ? 1 : -1, c?.x, c?.y)) return; if (c) rig.zoomAt(f, c.x, c.y); else rig.zoomBy(f); };
onKey('zoomIn', () => zoomStep(1.4));
onKey('zoomOut', () => zoomStep(1 / 1.4));
const fit = () => {
  if (mode === 'map') showCity(1200);
  else if (mode === 'station' && fx.view === 'walk') { fx.follow(); flyTo(fx.playerWorld(), rig.dir(), 130, 800); }
  else if (mode === 'station') { if (fx.view !== 'section') fx.resetCut(); fx.setView(fx.view, { reset: true }); }
};
onKey('reset', fit);
// Section looks square-on at the cut, so it can't turn; every other drawing turns in 90° steps
const canRotate = () => mode === 'station' && fx.view !== 'section';
const rotate = sgn => {
  if (canRotate()) rig.rotate90(sgn);
  else if (mode === 'station') bubbleHint('Section looks straight at the cut. Pick another cut line to see it from a new side.');
};
function bubbleHint(t) { const h = $('hint'), old = h.dataset.base || h.textContent; h.dataset.base = old; h.textContent = t; h.classList.add('flash'); chrome.hint(); clearTimeout(bubbleHint.t); bubbleHint.t = setTimeout(() => { h.textContent = old; h.classList.remove('flash'); delete h.dataset.base; }, 3200); }
$('n-in').onclick = () => zoomStep(1.4); $('n-out').onclick = () => zoomStep(1 / 1.4);
$('lost').onclick = () => { $('lost').hidden = true; fit(); };
$('n-rl').onclick = () => rotate(-1); $('n-rr').onclick = () => rotate(1); $('n-fit').onclick = fit; $('m-turn').onclick = () => rotate(1);
const syncNav = () => { for (const b of document.querySelectorAll('#navc .rot')) { b.dataset.t ??= b.title; b.setAttribute('aria-disabled', String(!canRotate())); b.title = canRotate() ? b.dataset.t : mode === 'station' ? 'Section can’t turn: it looks straight at the cut' : 'Turning works inside a station'; } };
onKey('rotL', () => rotate(-1));
onKey('rotR', () => rotate(1));
$('help-x').addEventListener('click', () => { $('help').hidden = true; });

onKey('back', () => { place.close(); chrome.closeMenu(); ui.close(); cards.hide(); $('help').hidden = true; }); // open modals close themselves on Esc

// ---------- frame loop ----------
// flying in from the map, a phone's ink comes with the station, not before: far off, parts are thinner than its lines and break into dashes
let bound = null, had = 1;
const inked = () => (glide && bound ? Math.max(had, 1 - THREE.MathUtils.smoothstep(Math.log(span() / bound), Math.log(3), Math.log(8))) : 1);
const SINK = 0.7; // s for the ground to open
let sunk = 0, aim = 0; const sinking = () => sunk !== aim || aim !== (mode === 'station' ? 1 : 0);
let last = performance.now(), moved = last, acc = 0, lostAt = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const step = Math.min(0.1, (now - moved) / 1000); moved = now;
  if (mode === 'station' && fx.view !== 'walk') { const k = input.intent(); if (k.x || k.y) rig.cc.truck(k.x * span() * step * (k.run ? 1.2 : 0.6), -k.y * span() * step * (k.run ? 1.2 : 0.6), false); }
  document.body.classList.toggle('moving', TOUCH && rig.down); // your hand is on the drawing: it has the screen
  const moving = rig.update(step) || sinking() || mode === 'ride' || input.active();
  // a flight is no measure of a device, nor, where the last picture slides, is rest: only late frames under your fingers cost sharpness
  const due = pace.due(now, moving, !rig.flying && (!glide || moving));
  if (!everyFrame && covered()) return;
  if (glide && !everyFrame && mode !== 'ride' && !(mode === 'station' && fx.view === 'walk') && slides(now, moving)) return;
  if (!everyFrame && !stale && !due) return;
  compose(now);
  if (glide) { glide.begin(camera, passes); glide.step(); glide.show(camera, scaled()); } else for (const _ of passes(camera));
  warm = false;
  overlay();
}
// On a phone, sliding and zooming only: true if the last picture serves for this refresh. The next one is drawn a pass at
// a time, so no refresh waits for a whole drawing; a map nobody touches is drawn now and then.
let nextAt = 0, begun = 0;
addEventListener('click', () => { stale = true; }, true); // a press may change the drawing
function slides(now, moving) {
  if (warm || !glide.fits(camera)) return false;
  // flying in, a picture is soon too small for the screen: the next is hurried, and never shown at much over its size
  const grown = rig.closing ? glide.stretch(camera) : 1; let fresh = false;
    if (item.held && !glide.drawing) { preview(now); return true; } // under your finger: the drawing waits
  if (!glide.drawing && (stale || grown > 1.1 || now >= nextAt || bare(glide.fits(camera)) && now > begun + 50)) { stale = false; begun = now; compose(now); glide.begin(camera, passes); }
  if (glide.drawing && glide.step(grown > 1.5 ? Infinity : moving && !rig.closing ? 1 : 2)) { const end = performance.now(); fresh = true; nextAt = moving ? end + Math.max(50, end - begun) : mode === 'map' ? end + 400 : 0; }
  if (moving || fresh) { glide.show(camera, scaled()); overlay(); peekStep(now); }
  return true;
}
// everything in the drawing moved to where it is now
function compose(now) {
  stale = false;
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const sp = span();
  const ex = exagFor(sp);
  city.exag.scale.y = ex;
  // what's visible at this scale
  // the ground opens over a station and closes again: `sunk` runs from the map to the drawing under it
  const chunk = fx?.root || NONE; aim = mode === 'station' || rig.flying && !!fx && sp < 2600 && over(fx.root.position, sp) ? 1 : 0;
  if (bound !== rig.closing) { bound = rig.closing; had = sunk; }
  sunk = THREE.MathUtils.clamp(sunk + Math.sign(aim - sunk) * (reduce || PLATE ? 1 : dt / SINK), 0, 1); if (Math.abs(aim - sunk) < 1e-3) sunk = aim;
  const NEAR = 9000, in_ = sunk * sunk * (3 - 2 * sunk), blend = (map, station) => map + (station - map) * in_; // ft: a station's drawing stays up until you're this far out
  const close = warm && !!fx || !!fx && sp < NEAR && in_ > 0.02; chunk.visible = close;
  const landK = blend(1, THREE.MathUtils.clamp((sp - 0.7 * NEAR) / NEAR, 0, 1));
  city.land.visible = landK > 0.01;
  city.fillMat.opacity = (mode === 'ride' ? 0.5 : 0.9) * landK; city.coastMat.opacity = landK;
  for (const m of city.farMats) m.opacity = landK;
  const ftPx = (camera.right - camera.left) / camera.zoom / stage.clientWidth;
  city.sea.set(ftPx, renderer.getPixelRatio(), landK * (mode === 'ride' ? 0.6 : 1));
  // the streets stay behind a station, faintly, and leave the paper to it as you come close
  city.ground.set(sp, ftPx, renderer.getPixelRatio(), blend(1, PLATE ? 0 : fx?.overStreet ? 1 : fx?.view === 'section' ? 0 : 0.6 * THREE.MathUtils.clamp((sp - 500) / 900, 0, 1)), close);
  const fade = blend(1, THREE.MathUtils.clamp((sp - NEAR) / 900, 0, 1));
  for (const m of city.trackMats) m.opacity = fade;
  city.exag.visible = fade > 0.01;
  // far out the map names boroughs; zoomed in, stations (ui/names.js)
  for (const o of city.labels) o.visible = !close && sp > 30000 && !document.body.classList.contains('hide-labels');
  // fixed 60 Hz simulation for walking (ADR 0005), rendering interpolates
  acc += dt; let n = 0;
  while (acc >= DT && n < MAX_STEPS) { if (mode === 'station') fx.tick(DT); acc -= DT; n++; }
  if (n === MAX_STEPS) acc = 0;
  if (chunk.visible) fx.frame(dt, acc / DT, sp, truth, labelsOn && !document.body.classList.contains('hide-labels'));
  if (mode === 'station') { lift.sync(); slice.sync(); }
  const map = !close && mode === 'map' && labelsOn;
  peekStep(now); names.step(now, sp, camera, (map || mode === 'ride' && labelsOn) && !rig.flying, ex, peeks, map);
  if (now - diveAt > 200) { diveAt = now; dive(sp); if (!rig.held) surface(sp); }
  settle(now, sp); seek(now, sp);
  if (now - lostAt > 250) { lostAt = now; $('lost').hidden = TOUCH || rig.flying || rig.held || !(mode === 'station' ? chunk.visible && fx.view !== 'walk' && !fx.anyOnScreen() : mode === 'map' && !stationBoxes(camera).some(([x, y]) => Math.abs(x) < 1 && Math.abs(y) < 1)); }
  if (chunk.visible) { inkLOD(stage.clientHeight / sp, fx.view); updatePeople(camera, stage.clientHeight / sp, renderer.getPixelRatio(), PLATE); }
  stepBubbles(); ride.step(dt);
  updateHud();
  if (fx) rig.ground = mode === 'station' ? fx.root.position.y + (fx.focusZ ?? fx.spec.view.overview.z) : 0; // the floor two fingers turn about
  scene.updateMatrixWorld();
}
const peekStep = now => peeks.step(now, span(), mode === 'map' && labelsOn && !(rig.flying && fx?.root.visible));
// what the hand-drawn patterns are pinned to, and the scale
const scaled = () => ({ origin: (fx?.root || NONE).position.clone(), pxPerFt: stage.clientHeight / span() });
// the drawing as `cam` sees it, a pass at a time, onto the canvas or the buffer `to`
function* passes(cam, to = null) {
  const inside = !!fx?.root.visible, { origin, pxPerFt } = scaled();
  halftone.scene(scene, cam, { masked: mode === 'station' && inside, marks: inside, origin, pxPerFt, to });
  if (inside) { yield; yield* outline.passes(scene, cam, { pxPerFt, target: rig.target(), origin, to, ...(to && { cast: true }) }); }
  yield; halftone.sheet(to); if (inside) outline.lay(to, warm ? 1 : sunk * inked());
}
// names, signs and cards over it
function overlay() {
  labelRenderer.render(scene, camera);
  if (mode === 'station') ui.follow();
  preview(performance.now());
  for (const b of bubbles) b.o.element.style.zIndex = BUBBLE_Z; // the label renderer depth-sorts; speech always on top
}
if (import.meta.env.DEV || location.search.includes('debug')) window.__nyt = { renderer, bold: k => { outline.bold = k; resize(); }, rig, ray, scene, camera, halftone, pick, item, setSpan: sp => rig.cc.zoomTo(H0 / sp, false), open: openComplex };
if (landing(location.hash, DRAWN) === 'station') mount(here, await draw(here));
$('loading').remove();
sharpen(0); resize();
{ const c = wholeCity(); setCamera(c.target, c.dir, c.span); }
// no address: you land on the whole city and close in on its five busiest stations, a look inside each (ui/pins.js)
const start = location.hash.slice(1);
if (!localStorage.getItem('nyt-intro') && start !== 'ride') $('intro').hidden = false;
{ const to = landing(start, DRAWN); if (to === 'map' && !localStorage.getItem('nyt-welcome')) $('welcome').hidden = false; go(to, undefined, to === 'map' ? firstPicture() : null); }

if (start === 'network') net.open();
if (start === 'trains') library.open('trains');
if (start === 'library') library.open();
if (start === 'sources') sources.open();
requestAnimationFrame(frame);
