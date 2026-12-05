// NY Tunnels end-to-end prototype: city map -> Fulton chunk, ride mode, walk mode, train library, sources.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { P, L, lineMats, Kit, applyTruth } from './ink.js';
import { buildFulton, INFO } from './fulton.js';
import { buildCity, ROUTE_ALIAS, MAPPED, IN_PROGRESS } from './city.js';
import { SRC } from './sources.js';
import { CARS, DIV, TRAIN_SOURCES } from './trains.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DARK_TEXT = new Set(['N', 'Q', 'R', 'W']);

// ---------- renderer ----------
const stage = $('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
stage.appendChild(renderer.domElement);
const labelRenderer = new CSS2DRenderer({ element: $('labels') });
const scene = new THREE.Scene();
const H0 = 150000;                     // frustum height (ft) at zoom 1
let D = 300000;                        // camera distance from target; follows zoom to keep float precision (fixes jitter)
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 2 * D);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minZoom = 0.6; controls.maxZoom = H0 / 40;
controls.maxPolarAngle = Math.PI / 2 + 0.05;
controls.zoomSpeed = 1.6;
const span = () => H0 / camera.zoom;

const CITY_DIR = new THREE.Vector3(0.9, 1.25, 1.1).normalize();
function setCamera(target, dir, sp) {
  controls.target.copy(target);
  camera.position.copy(target).add(dir.clone().normalize().multiplyScalar(D));
  camera.zoom = H0 / sp; camera.updateProjectionMatrix();
}

// ---------- data ----------
const data = await fetch('./data/system.json').then(r => r.json());
$('loading').remove();
const city = buildCity(data);
scene.add(city.root);
const routeColor = id => (data.routes.find(r => r.id === id) || {}).color || '#808183';
const colorFor = name => {
  const r = data.routes.find(r => (ROUTE_ALIAS[r.id] || r.id) === name || r.name === name);
  return name === 'SIR' ? '#08179C' : name === 'S' ? '#808183' : r ? r.color : '#808183';
};

// ---------- Fulton chunk, placed at its real spot under Broadway ----------
const ful = buildFulton();
const st418 = data.stations.find(s => s.id === '418');
const chunk = ful.group;
chunk.position.set(st418.x, 0, -st418.y);
chunk.rotation.y = Math.PI / 3;           // local +X -> bearing 30 deg (Broadway)
scene.add(chunk);
chunk.traverse(o => { if (o.isMesh) o.layers.enable(1); });

// ---------- silhouette: bold ink only where the chunk meets the paper, recomputed every frame ----------
const maskRT = new THREE.WebGLRenderTarget(2, 2);
const maskMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
const silScene = new THREE.Scene();
const silCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const silMat = new THREE.ShaderMaterial({
  uniforms: { tMask: { value: maskRT.texture }, texel: { value: new THREE.Vector2() }, radius: { value: 2.2 } },
  transparent: true, depthTest: false, depthWrite: false,
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `uniform sampler2D tMask; uniform vec2 texel; uniform float radius; varying vec2 vUv;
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
      gl_FragColor = vec4(0.114, 0.106, 0.098, 1.0);
    }`,
});
silScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), silMat));
function renderSilhouette() {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  if (maskRT.width !== size.x || maskRT.height !== size.y) maskRT.setSize(size.x, size.y);
  silMat.uniforms.texel.value.set(1 / size.x, 1 / size.y);
  silMat.uniforms.radius.value = 1.8 * renderer.getPixelRatio();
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
const FULTON_DIR = new THREE.Vector3(1, 0.82, 1.15).applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 3).normalize();
const FULTON_TARGET = new THREE.Vector3(-2, -18, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 3).add(chunk.position);
{
  const d = document.createElement('div'); d.className = 'clab fulton';
  d.innerHTML = 'Fulton St / WTC<small>1 station drawn, 6 in progress. Click to go down.</small>';
  d.addEventListener('click', () => go('fulton'));
  const o = new CSS2DObject(d); o.position.set(st418.x, 0, -st418.y); o.center.set(-0.05, 1.2);
  scene.add(o); city.labels.push(o); city.fultonLabel = o;
}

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
  const o = controls.target.clone().project(camera), n = controls.target.clone().add(new THREE.Vector3(0, 0, -100)).project(camera);
  narrow.setAttribute('transform', `rotate(${(Math.atan2(n.x - o.x, n.y - o.y) * 180 / Math.PI).toFixed(1)})`);
  const ftPerPx = (camera.right - camera.left) / camera.zoom / stage.clientWidth;
  const steps = [5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
  const ft = steps.find(f => f / ftPerPx >= 60) || 20000;
  const px = Math.round(ft / ftPerPx);
  sbar.setAttribute('width', px + 4);
  sbar.innerHTML = `<rect x="1" y="6" width="${px / 2}" height="6" fill="#1d1b19"/><rect x="${1 + px / 2}" y="6" width="${px / 2}" height="6" fill="#f6f3ec" stroke="#1d1b19"/><rect x="1" y="6" width="${px}" height="6" fill="none" stroke="#1d1b19" stroke-width="1.2"/>`;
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
let fly = null;
function flyTo(target, dir, sp, ms = 1600) {
  fly = { t0: performance.now(), ms, fromT: controls.target.clone(), toT: target.clone(),
    fromD: camera.position.clone().sub(controls.target).normalize(), toD: dir.clone().normalize(),
    fromS: span(), toS: sp };
}
const CITY_TARGET = new THREE.Vector3(6000, 0, -8000);

function go(m) {
  if (m === 'trains') { openLibrary(); return; }
  if (m === 'sources') { openSources(); return; }
  mode = m;
  document.body.className = document.body.className.replace(/mode-\w+/, '') + ' mode-' + m;
  document.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
  $('peelbox').hidden = m !== 'fulton'; $('emotes').hidden = m !== 'fulton'; $('ridebox').hidden = m !== 'ride';
  $('card').style.display = 'none';
  if (m === 'map') {
    ride.on = false;
    flyTo(CITY_TARGET, CITY_DIR, 105000, 1800);
    titleBlock('New York, underground', `${city.stats.routes} routes, ${city.stats.stations} stations, at estimated depth`, [
      ['Mapped in detail', `1 of ${city.stats.complexes} station complexes`],
      ['Depth', `${city.stats.doc} documented, the rest estimated`],
      ['Track and stations', 'MTA GTFS, MTA Stations'],
      ['Drawn', 'Dec 5, 2026'],
    ]);
    $('hint').textContent = 'Scroll to zoom: depth eases to true scale as you go down · click a station to see where its depth comes from';
  } else if (m === 'fulton') {
    ride.on = false;
    flyTo(FULTON_TARGET, FULTON_DIR, 125, 2600);
    titleBlock('Fulton St (4 5)', 'IRT Lexington Avenue Line under Broadway, Lower Manhattan', [
      ['Drawing', 'Style frame 01, isometric cutaway'], ['Opened', '1905'],
      ['Depth', 'Platform about 22 ft below street (est.)'], ['Drawn', 'Dec 5, 2026'],
    ]);
    $('hint').textContent = 'Click the platform to walk · bump into people · click anything else to see its sources';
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
  for (const o of ful.labels) o.visible = on;
});
let truth = false;
$('t-truth').addEventListener('click', e => {
  truth = !truth; e.currentTarget.setAttribute('aria-pressed', String(truth));
  document.body.classList.toggle('truth', truth);
  applyTruth(ful.registry, truth);
  // city: in truth mode only documented stations stay bold
  city.markers[0].material.opacity = truth ? 0.35 : 1;
});
$('peel').addEventListener('input', e => {
  const t = Number(e.target.value);
  ful.lid.position.y = t * 40; ful.lid.position.z = -t * 30; ful.lid.visible = t < 0.98;
});

// ---------- info cards ----------
const CLS = { sourced: 'Sourced', derived: 'Derived', estimated: 'Estimated', artistic: 'Artistic', documented: 'Sourced', default: 'Estimated' };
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
  const status = MAPPED[s.id] ? 'Drawn in detail' : IN_PROGRESS.has(s.id) ? 'In progress (Fulton / WTC hero)' : 'Not mapped in detail yet';
  showCard(`<b>${esc(s.name)}</b> ${chips}<br>
    <span>${esc(s.line)} · ${esc(s.structure)} · ${esc(status)}</span><br>
    Depth ${depthTxt}<span class="cls ${cls}">${CLS[cls]}</span><br><span>${why}${docLink}</span><br>
    <span style="color:var(--quiet)">Position: MTA GTFS stop ${esc(s.id)} · structure: MTA Stations.</span><br>${srcLinks(['mta-gtfs', 'mta-stations'])}`);
}
function infoCard(info) {
  showCard(`<b>${esc(info.t)}</b><span class="cls ${info.cls}">${CLS[info.cls]}</span><div>${esc(info.s)}</div>${info.src && info.src.length ? '<div>' + srcLinks(info.src) + '</div>' : ''}`);
}

// ---------- picking: stations (city), elements + walking (chunk) ----------
const ray = new THREE.Raycaster();
let down = null;
renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
  const r = renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  if (chunk.visible) {
    const walk = ray.intersectObjects(ful.walkSurfaces, false)[0];
    if (walk && mode === 'fulton') { walkTo(walk.point); return; }
    const hit = ray.intersectObjects(ful.registry.filter(m => m.visible && m.parent.visible), false).find(h => !(truth && h.object.userData.cls === 'artistic'));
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

// ---------- walk mode ----------
const you = ful.you;
const walk = { target: null, t: 0 };
const bubbles = [];
function bubble(obj, text, ms = 1400) {
  const d = document.createElement('div'); d.className = 'bubble'; d.textContent = text;
  const o = new CSS2DObject(d); o.position.set(0, 7.2, 0); obj.add(o);
  bubbles.push({ o, obj, until: performance.now() + ms });
}
function walkTo(worldPoint) {
  const p = chunk.worldToLocal(worldPoint.clone());
  const b = ful.bounds;
  const onA = p.z > 0, youA = you.position.z > 0;
  if (onA !== youA) { bubble(you, 'No track walking!'); return; }
  const zr = onA ? [b.PA[0] + 1.2, b.PA[1] - 1.2] : [b.PB[0] + 1.2, b.PB[1] - 1.2];
  const xr = onA ? [b.X0 + 2, b.X1 - 2] : [b.LX1 + 1, b.X1 - 2];
  walk.target = new THREE.Vector3(THREE.MathUtils.clamp(p.x, ...xr), b.PLAT, THREE.MathUtils.clamp(p.z, ...zr));
}
const OUCH = ['oof!', 'watch it!', 'hey!', 'excuse YOU', 'ow', 'rude.'];
function stepWalk(dt) {
  if (walk.target) {
    const d = walk.target.clone().sub(you.position); d.y = 0;
    const dist = d.length();
    if (dist < 0.3) { walk.target = null; you.position.y = ful.bounds.PLAT; }
    else {
      const step = Math.min(dist, 7 * dt);
      you.position.add(d.normalize().multiplyScalar(step));
      you.rotation.y = Math.atan2(d.x, d.z) - Math.PI / 2;
      walk.t += dt * 10; you.position.y = ful.bounds.PLAT + Math.abs(Math.sin(walk.t)) * 0.35;
    }
  }
  for (const n of ful.npcs) {
    const dd = n.position.clone().sub(you.position); dd.y = 0;
    if (walk.target && dd.length() < 1.7 && !(n.userData.bumped > performance.now())) {
      n.userData.bumped = performance.now() + 2500;
      n.userData.wob = 1;
      bubble(n, OUCH[Math.floor(Math.random() * OUCH.length)]);
    }
    if (n.userData.wob > 0) { n.userData.wob = Math.max(0, n.userData.wob - dt * 1.5); n.rotation.z = Math.sin(n.userData.wob * 20) * 0.25 * n.userData.wob; }
  }
  const now = performance.now();
  for (let i = bubbles.length - 1; i >= 0; i--) if (bubbles[i].until < now) { bubbles[i].obj.remove(bubbles[i].o); bubbles[i].o.element.remove(); bubbles.splice(i, 1); }
}
$('e-yell').addEventListener('click', () => {
  bubble(you, 'HEY!!');
  for (const n of ful.npcs) {
    if (n.position.distanceTo(you.position) < 25) { const d = you.position.clone().sub(n.position); n.rotation.y = Math.atan2(d.x, d.z) - Math.PI / 2; }
  }
  const near = ful.npcs.filter(n => n.position.distanceTo(you.position) < 25);
  if (near.length) bubble(near[0], '…ok?', 1800);
});
const trash = [];
const tossKit = new Kit(chunk);
$('e-toss').addEventListener('click', () => {
  const m = tossKit.B(-0.35, 0.35, -0.35, 0.35, -0.35, 0.35, '#f3efe6', { cls: 'artistic', info: INFO.life, line: L.THIN });
  ful.registry.push(m);
  m.position.copy(you.position).add(new THREE.Vector3(0, 4.5, 0));
  const dir = new THREE.Vector3(Math.cos(-you.rotation.y), 0, Math.sin(-you.rotation.y));
  trash.push({ m, v: dir.multiplyScalar(14).add(new THREE.Vector3(0, 9, 0)) });
  bubble(you, 'yeet', 900);
});
function stepTrash(dt) {
  for (const t of trash) {
    if (!t.v) continue;
    t.v.y -= 32 * dt; t.m.position.addScaledVector(t.v, dt); t.m.rotation.x += dt * 8;
    const floor = Math.abs(t.m.position.z) < 16 ? -26.6 : ful.bounds.PLAT + 0.35;
    if (t.m.position.y < floor) { t.m.position.y = floor; t.v = null; }
  }
}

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
  $('peelbox').hidden = true; $('emotes').hidden = true; $('ridebox').hidden = false;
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
  let s = `<rect x="0" y="${Y(0)}" width="${W}" height="${H - Y(0)}" fill="#e9dcc2"/><line x1="0" x2="${W}" y1="${Y(0)}" y2="${Y(0)}" stroke="#1d1b19" stroke-width="1.5"/>`;
  s += `<text x="${W - 6}" y="${Y(0) - 4}" text-anchor="end" font-family="Archivo Narrow" font-size="11" fill="#6b655c">street</text>`;
  for (const z of [-50, -100, -150]) if (z > zmin) s += `<line x1="0" x2="${W}" y1="${Y(z)}" y2="${Y(z)}" stroke="#d9d2c4"/><text x="4" y="${Y(z) - 3}" font-family="Archivo Narrow" font-size="10.5" fill="#6b655c">−${-z} ft</text>`;
  s += `<path d="${path}" fill="none" stroke="#1d1b19" stroke-width="4.5" stroke-linejoin="round"/><path d="${path}" fill="none" stroke="${esc(ride.route.color)}" stroke-width="2.5" stroke-linejoin="round"/>`;
  for (const st of ride.stations) {
    const doc = st.s.depth_src === 'documented';
    s += `<circle cx="${X(st.d)}" cy="${Y(st.s.z)}" r="${doc ? 4.5 : 2.6}" fill="${doc ? '#1d1b19' : '#fff'}" stroke="#1d1b19" stroke-width="1.2"${doc ? '' : ' stroke-dasharray="2 1.5"'}/>`;
    if (doc) s += `<text x="${X(st.d) + 6}" y="${Y(st.s.z) + 4}" font-family="Archivo Narrow" font-weight="700" font-size="11" fill="#1d1b19">${esc(st.s.name)} ${st.s.z} ft (documented)</text>`;
  }
  s += `<line id="pcur" x1="0" x2="0" y1="4" y2="${H - 4}" stroke="#1d1b19" stroke-width="1.5" stroke-dasharray="3 3"/>`;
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
  if (!fly) controls.target.lerp(p, 0.08);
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
    <p style="color:var(--quiet);margin:0">Every line in the drawing is either sourced, derived by a rule, estimated, or artistic. These are the records behind it.</p>` +
    groups.map(([k, h]) => `<h3>${h}</h3>` + Object.values(SRC).filter(s => s.status === k).map(s =>
      `<div class="src"><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.t)}</a><div>${esc(s.pub)} · ${esc(s.lic)}</div><div>${esc(s.use)}</div></div>`).join('')).join('');
  dr.style.display = 'block';
  dr.querySelector('.x').addEventListener('click', () => { dr.style.display = 'none'; });
  dr.querySelector('.x').focus();
}

// ---------- train library ----------
let libBuilt = false;
function openLibrary() {
  const lib = $('lib');
  if (!libBuilt) { buildLibrary(lib); libBuilt = true; }
  lib.style.display = 'block';
  lib.querySelector('.x').focus();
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
  lib.querySelector('.x').addEventListener('click', () => { lib.style.display = 'none'; });
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') { $('lib').style.display = 'none'; $('drawer').style.display = 'none'; $('card').style.display = 'none'; } });

// ---------- frame loop ----------
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (fly) {
    const t = Math.min(1, reduce ? 1 : (now - fly.t0) / fly.ms);
    const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    controls.target.lerpVectors(fly.fromT, fly.toT, e);
    const dir = fly.fromD.clone().lerp(fly.toD, e).normalize();
    camera.position.copy(controls.target).add(dir.multiplyScalar(D));
    camera.zoom = H0 / Math.exp(Math.log(fly.fromS) + (Math.log(fly.toS) - Math.log(fly.fromS)) * e);
    camera.updateProjectionMatrix();
    if (t >= 1) fly = null;
  }
  const sp = span();
  const ex = exagFor(sp);
  city.exag.scale.y = ex;
  // what's visible at this scale
  const close = sp < 2600;
  chunk.visible = close;
  city.land.visible = !close;
  city.fillMat.opacity = mode === 'ride' ? 0.3 : 0.5;
  const fade = THREE.MathUtils.clamp((sp - 500) / 900, 0, 1);
  for (const m of city.trackMats) m.opacity = fade;
  city.exag.visible = fade > 0.01;
  for (const o of city.labels) o.visible = !close && !document.body.classList.contains('hide-labels');
  if (city.fultonLabel) city.fultonLabel.visible = !close;
  // depth range of the camera follows the zoom so the chunk stays crisp
  // keep the camera close to its target: large distances cost float32 precision and make the drawing vibrate
  const want = THREE.MathUtils.clamp(sp * 2, 1500, 300000);
  const off = camera.position.clone().sub(controls.target);
  if (Math.abs(off.length() - want) / want > 0.05) camera.position.copy(controls.target).add(off.setLength(want));
  D = want;
  const R = Math.max(1200, sp * 2.5);
  camera.near = D - R; camera.far = D + R; camera.updateProjectionMatrix();
  controls.update();
  stepWalk(dt); stepTrash(dt); stepRide(dt);
  updateHud();
  renderer.render(scene, camera);
  if (chunk.visible) renderSilhouette();
  labelRenderer.render(scene, camera);
  requestAnimationFrame(frame);
}
resize();
setCamera(CITY_TARGET, CITY_DIR, 105000);
const start = (location.hash || '#map').slice(1);
go(['map', 'fulton', 'ride'].includes(start) ? start : 'map');
if (start === 'fulton') { fly = null; setCamera(FULTON_TARGET, FULTON_DIR, 125); }
if (start === 'trains') openLibrary();
if (start === 'sources') openSources();
requestAnimationFrame(frame);
