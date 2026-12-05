// Style frame 01: Fulton St (4 5) platform as an inked isometric cutaway.
// Units: feet. Y up, 0 = street level. +X runs along Broadway (compass bearing ~30 deg), +Z is across it.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';

// ---------- palette ----------
const P = {
  ink: '#1d1b19', paper: '#f6f3ec', cap: '#fbfaf6',
  tile: '#efe9dc', tileLine: '#d3cab8', teal: '#2f6f68', tealDark: '#24564f',
  floor: '#bdb6a8', floorLine: '#a39b8b', edge: '#f2c230', concrete: '#c9c3b8', concreteDark: '#a9a296',
  trough: '#6a655e', tie: '#6b4f3a', rail: '#a4a9ad', cover: '#b2976c',
  soil: '#c9a26a', soilDot: '#a87f4a', rock: '#7d8d7e', rockLine: '#5d6b5f',
  asphalt: '#6e6b67', stripe: '#f3efe6', sidewalk: '#d2cabb', curb: '#b9b1a2',
  steel: '#d6d9db', steelDark: '#b4b9bd', glass: '#33424d', bullet: '#00933c', globe: '#4fae5c',
  wood: '#b07a45', can: '#4d5257', rat: '#8d8780', puddle: '#9fb3bd',
  skin: ['#e9c39b', '#c98e62', '#8d5a3b', '#f1d2b4', '#5e3b26'],
  cloth: ['#e07a5f', '#e0b04a', '#3d5a80', '#2f6f68', '#7a8450', '#8e5572', '#f0e6d2', '#4a4e69', '#c44536', '#2b2d42'],
};

// ---------- renderer / camera ----------
const stage = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
stage.appendChild(renderer.domElement);
const labelRenderer = new CSS2DRenderer({ element: document.getElementById('labels') });

const scene = new THREE.Scene();
const world = new THREE.Group();
scene.add(world);

const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -2000, 4000);
const TARGET = new THREE.Vector3(-2, -18, 0);
const VIEWS = {
  iso: { dir: new THREE.Vector3(1, 0.82, 1.15), span: 125 },
  sec: { dir: new THREE.Vector3(1, 0.06, 0.0001), span: 120 },
  plan: { dir: new THREE.Vector3(0.0001, 1, 0.0001), span: 150 },
};
let span = VIEWS.iso.span;
camera.position.copy(TARGET).add(VIEWS.iso.dir.clone().normalize().multiplyScalar(600));
camera.lookAt(TARGET);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(TARGET);
controls.enableDamping = true;
controls.minZoom = 0.5; controls.maxZoom = 6;
controls.maxPolarAngle = Math.PI / 2 + 0.05;

// ---------- line materials ----------
const lineMats = [];
function lineMat(width, opts = {}) {
  const m = new LineMaterial({ color: P.ink, linewidth: width, transparent: true, ...opts });
  lineMats.push(m);
  return m;
}
const INK = lineMat(1.7);
const INK_THIN = lineMat(1.0);
const INK_DASH = lineMat(1.7, { dashed: true, dashSize: 1.6, gapSize: 1.1, dashScale: 1 });
const INK_FAINT = lineMat(1.0, { opacity: 0.18 });

// ---------- textures ----------
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
// one texture tile = `cell` feet; repeat set per face
const TEX = {
  wallTile: { cell: 2, tex: canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = P.tile; g.fillRect(0, 0, w, h);
    g.strokeStyle = P.tileLine; g.lineWidth = 2;
    for (let r = 0; r <= 8; r++) { g.beginPath(); g.moveTo(0, r * 16); g.lineTo(w, r * 16); g.stroke(); }
    for (let r = 0; r < 8; r++) for (let k = 0; k <= 4; k++) {
      const x = k * 32 + (r % 2 ? 16 : 0);
      g.beginPath(); g.moveTo(x % w, r * 16); g.lineTo(x % w, r * 16 + 16); g.stroke();
    }
  }) },
  floor: { cell: 4, tex: canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = P.floor; g.fillRect(0, 0, w, h);
    g.strokeStyle = P.floorLine; g.lineWidth = 2;
    for (let k = 0; k <= 2; k++) { g.beginPath(); g.moveTo(k * 64, 0); g.lineTo(k * 64, h); g.stroke(); g.beginPath(); g.moveTo(0, k * 64); g.lineTo(w, k * 64); g.stroke(); }
  }) },
  soil: { cell: 6, tex: canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = P.soil; g.fillRect(0, 0, w, h);
    g.fillStyle = P.soilDot;
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 90; i++) { g.beginPath(); g.arc(rnd() * w, rnd() * h, 1 + rnd() * 1.6, 0, 7); g.fill(); }
    for (let i = 0; i < 6; i++) { g.strokeStyle = P.soilDot; g.lineWidth = 1.5; g.beginPath(); const x = rnd() * w, y = rnd() * h; g.ellipse(x, y, 5 + rnd() * 4, 3 + rnd() * 2, rnd() * 3, 0, 7); g.stroke(); }
  }) },
  rock: { cell: 8, tex: canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = P.rock; g.fillRect(0, 0, w, h);
    g.strokeStyle = P.rockLine; g.lineWidth = 2;
    for (let k = -h; k < w; k += 16) { g.beginPath(); g.moveTo(k, h); g.lineTo(k + h, 0); g.stroke(); }
  }) },
  asphalt: { cell: 10, tex: canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = P.asphalt; g.fillRect(0, 0, w, h);
    let s = 3; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    g.fillStyle = '#7a7772'; for (let i = 0; i < 40; i++) g.fillRect(rnd() * w, rnd() * h, 2, 2);
  }) },
  sidewalk: { cell: 5, tex: canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = P.sidewalk; g.fillRect(0, 0, w, h);
    g.strokeStyle = P.curb; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, h - 2);
  }) },
};

// ---------- provenance-tagged geometry helpers ----------
const SHADE = [0.80, 0.80, 1.0, 0.66, 0.91, 0.91]; // +x -x +y -y +z -z
const registry = []; // { mesh, lines[], cls, info }
let currentInfo = null;

function faceMat(color, texKey, repU, repV, shade) {
  const col = new THREE.Color(color).multiplyScalar(shade);
  const m = new THREE.MeshBasicMaterial({ color: col, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  if (texKey) {
    const t = TEX[texKey].tex.clone();
    t.needsUpdate = true;
    t.repeat.set(repU / TEX[texKey].cell, repV / TEX[texKey].cell);
    m.map = t;
    m.color = new THREE.Color(1, 1, 1).multiplyScalar(shade);
  }
  m.userData.base = m.color.clone();
  return m;
}

function addOutline(mesh, mat = INK, angle = 25) {
  const eg = new THREE.EdgesGeometry(mesh.geometry, angle);
  const g = new LineSegmentsGeometry().fromEdgesGeometry(eg);
  const l = new LineSegments2(g, mat);
  l.computeLineDistances();
  l.userData.mat = mat;
  mesh.add(l);
  return l;
}

function tag(mesh, cls, info, parent = world) {
  mesh.userData.cls = cls;
  mesh.userData.info = info || currentInfo;
  parent.add(mesh);
  registry.push(mesh);
  return mesh;
}

// Axis-aligned box from extents. faces: {px,nx,py,ny,pz,nz: color | {color, tex}}
function B(x0, x1, y0, y1, z0, z1, color, opt = {}) {
  const w = x1 - x0, h = y1 - y0, d = z1 - z0;
  const geo = new THREE.BoxGeometry(w, h, d);
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  const keys = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];
  const mats = keys.map((k, i) => {
    let f = (opt.faces && opt.faces[k]) || { color, tex: opt.tex };
    if (typeof f === 'string') f = { color: f };
    return faceMat(f.color || color, f.tex, dims[i][0], dims[i][1], opt.flat ? 1 : SHADE[i]);
  });
  const mesh = new THREE.Mesh(geo, mats);
  mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  if (opt.outline !== false) addOutline(mesh, opt.lineMat || INK);
  return tag(mesh, opt.cls || 'derived', opt.info, opt.parent);
}

function cyl(x, y0, y1, z, r, color, opt = {}) {
  const geo = new THREE.CylinderGeometry(opt.rTop ?? r, r, y1 - y0, opt.seg || 14);
  const mesh = new THREE.Mesh(geo, faceMat(color, null, 1, 1, 0.95));
  mesh.position.set(x, (y0 + y1) / 2, z);
  addOutline(mesh, opt.lineMat || INK_THIN, 40);
  return tag(mesh, opt.cls || 'artistic', opt.info, opt.parent);
}

function ball(x, y, z, r, color, opt = {}) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 10), faceMat(color, null, 1, 1, 1));
  mesh.position.set(x, y, z);
  // silhouette ring instead of edges for spheres
  const ring = new THREE.Mesh(new THREE.SphereGeometry(r * 1.12, 16, 10), new THREE.MeshBasicMaterial({ color: P.ink, side: THREE.BackSide, transparent: true }));
  ring.userData.isHull = true;
  mesh.add(ring);
  return tag(mesh, opt.cls || 'artistic', opt.info, opt.parent);
}

function textPlane(text, w, h, opt) {
  const px = 64;
  const tex = canvasTex(Math.round(w * px), Math.round(h * px), (g, W, H) => opt.draw(g, W, H, text));
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
  m.userData.base = m.color.clone();
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  return mesh;
}

// deterministic random
let seed = 12;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = a => a[Math.floor(rnd() * a.length)];

// ---------- dimensions (ft) ----------
const X0 = -60, X1 = 60;          // drawn length of the station (it continues beyond both cuts)
const STREET = 0, CUT = -10, NEAR_CUT = -18;
const PLAT = -22, RAIL = -26, PIT = -27, ROCK = -34, BOTTOM = -42;
const ZF = -30, ZN = 30;            // inside faces of far / near station walls are at ZF+2, ZN-2
const T1 = 9.5, T2 = -9.5;          // track centrelines
const PA = [16, 28], PB = [-28, -16];

// ---------- info cards ----------
const INFO = {
  station: { t: 'Fulton St (4 5) station box', cls: 'sourced', s: 'Station, line and opening year from MTA station data and Wikipedia. Two tracks, two side platforms.' },
  dims: { t: 'Platform and track layout', cls: 'derived', s: 'Widths use typical 1904-08 IRT dimensions (12 ft platforms, 13 ft track bays). Not measured at this station.' },
  depth: { t: 'Depth below Broadway', cls: 'estimated', s: 'About 22 ft to platform, 26 ft to top of rail. Rule: 1905 cut-and-cover IRT. No published figure for this station yet.' },
  soil: { t: 'Soil and fill', cls: 'estimated', s: 'Historic fill and glacial soil over Manhattan schist. Thickness to be read from USGS DR1176 bedrock-surface map.' },
  rock: { t: 'Manhattan schist (rock line)', cls: 'estimated', s: 'Rock line drawn at about 34 ft as a placeholder. USGS DR1176 gives the real bedrock surface; Phase 2 replaces this.' },
  plaque: { t: 'Steamboat plaques', cls: 'sourced', s: 'Fulton St IRT walls carry plaques of Robert Fulton’s steamboat. Exact design and spacing here are drawn, not traced.' },
  train: { t: '4 train (R142-type cars)', cls: 'derived', s: 'Car type from MTA fleet assignments; 51 ft cars, about 8.6 ft wide. Drawn simplified.' },
  street: { t: 'Broadway at street level', cls: 'derived', s: 'Street above the station, from GTFS station position and city street centrelines. Lanes simplified.' },
  entrance: { t: 'Street stair and green globes', cls: 'derived', s: 'Entrance positions come from the MTA Entrances and Exits dataset in Phase 1. Here, one stair is placed for the drawing.' },
  life: { t: 'People, benches, trash, rats', cls: 'artistic', s: 'Atmosphere only. Not a claim about this station.' },
};

// ================= EARTH =================
currentInfo = INFO.soil;
// rock base under everything
B(X0, X1, BOTTOM, ROCK, ZF - 20, ZN + 6, P.rock, { tex: 'rock', cls: 'estimated', info: INFO.rock });
// soil under the station floor
B(X0, X1, ROCK, PIT, ZF, ZN, P.soil, { tex: 'soil', cls: 'estimated' });
// far side: soil up to the sidewalk slab
B(X0, X1, ROCK, -1, ZF - 20, ZF, P.soil, { tex: 'soil', cls: 'estimated' });
// near side: cut low so we can see in
B(X0, X1, ROCK, NEAR_CUT, ZN, ZN + 6, P.soil, { tex: 'soil', cls: 'estimated' });

// ================= STREET =================
currentInfo = INFO.street;
const streetGroup = new THREE.Group();
world.add(streetGroup);
// far sidewalk (the stair lands here)
B(X0, X1, -1, 0.5, ZF - 20, ZF - 4, P.sidewalk, { tex: 'sidewalk', faces: { px: { color: P.concrete }, pz: P.curb }, cls: 'derived' });
// curb + roadway over the far end of the station (lid). Peeled by the slider.
const lid = new THREE.Group();
world.add(lid);
const LX1 = -30;
B(X0, LX1, CUT, -8, ZF, ZN + 6, P.concrete, { cls: 'estimated', info: INFO.depth, parent: lid, faces: { px: P.cap } });
B(X0, LX1, -8, -1, ZF, ZN + 6, P.soil, { tex: 'soil', cls: 'estimated', info: INFO.soil, parent: lid });
B(X0, LX1, -1, 0, ZF - 4, ZN + 6, P.asphalt, { tex: 'asphalt', cls: 'derived', parent: lid, faces: { px: P.concreteDark, pz: P.concreteDark } });
B(X0, LX1, -1, 0.5, ZF, ZF - 0 + 0.0001 + 0, P.curb, { outline: false, parent: lid });
// lane stripes on Broadway (dashed centre line + crosswalk)
for (let x = X0 + 2; x < LX1 - 2; x += 8) B(x, x + 4, 0, 0.06, 7.6, 8.4, P.stripe, { outline: false, cls: 'derived', parent: lid, flat: true });
for (let z = ZF; z < ZN + 4; z += 3) B(X0 + 4, X0 + 12, 0, 0.06, z, z + 1.6, P.stripe, { outline: false, cls: 'derived', parent: lid, flat: true });

// ================= STATION BOX =================
currentInfo = INFO.station;
// far wall: tile face toward the platform, white cap at the cut
B(X0, X1, PIT, CUT, ZF, ZF + 2, P.concrete, { faces: { pz: { color: P.tile, tex: 'wallTile' }, py: P.cap, px: P.cap }, cls: 'sourced' });
// near wall: cut low
B(X0, X1, PIT, NEAR_CUT, ZN - 2, ZN, P.concrete, { faces: { nz: { color: P.tile, tex: 'wallTile' }, py: P.cap, px: P.cap }, cls: 'sourced' });
// stairwell walls go up to the street at the far-left end
B(X0, LX1, CUT, 0.5, ZF, ZF + 2, P.concrete, { faces: { pz: { color: P.tile, tex: 'wallTile' }, py: P.cap, px: P.cap }, cls: 'derived', info: INFO.entrance });
B(X0, LX1, PLAT, 0.5, PB[1], PB[1] + 0.8, P.concrete, { faces: { nz: { color: P.tile, tex: 'wallTile' }, py: P.cap, px: P.cap }, cls: 'derived', info: INFO.entrance });

// mosaic band + name tablets + plaques on the far wall
currentInfo = INFO.plaque;
const wallZ = ZF + 2 + 0.06;
B(X0, X1, -15.2, -14.4, ZF + 2, ZF + 2.12, P.teal, { outline: false, cls: 'sourced', flat: true });
B(X0, X1, -13.6, -13.2, ZF + 2, ZF + 2.12, P.teal, { outline: false, cls: 'sourced', flat: true });
for (const x of [-18, 18, 48]) {
  const name = textPlane('FULTON ST', 9, 2.4, { draw: (g, W, H, t) => {
    g.fillStyle = P.tealDark; g.fillRect(0, 0, W, H);
    g.fillStyle = P.cap; g.fillRect(8, 8, W - 16, H - 16);
    g.fillStyle = P.tealDark; g.font = `800 ${H * 0.52}px Archivo, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(t, W / 2, H / 2 + 2);
  } });
  name.position.set(x, -18.3, wallZ + 0.02);
  tag(name, 'sourced', INFO.station);
  addOutline(name, INK_THIN, 10);
}
for (const x of [-3, 33]) {
  const pl = textPlane('', 3.2, 3.2, { draw: (g, W, H) => {
    g.fillStyle = '#c96f3b'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#e8d9b5'; g.fillRect(10, 10, W - 20, H - 20);
    g.strokeStyle = P.ink; g.lineWidth = 4; g.fillStyle = '#3d5a80';
    g.beginPath(); g.moveTo(W * 0.18, H * 0.62); g.lineTo(W * 0.82, H * 0.62); g.lineTo(W * 0.72, H * 0.74); g.lineTo(W * 0.28, H * 0.74); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#7a3b2e'; g.fillRect(W * 0.46, H * 0.3, W * 0.08, H * 0.32); g.strokeRect(W * 0.46, H * 0.3, W * 0.08, H * 0.32);
    g.beginPath(); g.arc(W * 0.66, H * 0.6, W * 0.09, Math.PI, 0); g.stroke();
    g.fillStyle = '#9aa0a4'; g.beginPath(); g.arc(W * 0.52, H * 0.22, W * 0.07, 0, 7); g.fill();
    g.strokeStyle = '#3d5a80'; g.lineWidth = 3; g.beginPath(); g.moveTo(W * 0.1, H * 0.8); for (let i = 0; i < 8; i++) g.quadraticCurveTo(W * (0.15 + i * 0.1), H * 0.86, W * (0.2 + i * 0.1), H * 0.8); g.stroke();
  } });
  pl.position.set(x, -17.6, wallZ + 0.02);
  tag(pl, 'sourced', INFO.plaque);
  addOutline(pl, INK_THIN, 10);
}

// ================= PLATFORMS + TRACKS =================
currentInfo = INFO.dims;
// trough floor
B(X0, X1, PIT - 0.6, PIT, PB[1], PA[0], P.trough, { cls: 'derived', faces: { px: P.concreteDark } });
// platforms (concrete body, tiled floor, yellow edge)
for (const [z0, z1, edgeZ] of [[PA[0], PA[1], PA[0]], [PB[0], PB[1], PB[1]]]) {
  B(X0, X1, PIT - 0.6, PLAT, z0, z1, P.concrete, { faces: { py: { color: P.floor, tex: 'floor' }, px: P.cap }, cls: 'derived' });
  const ez0 = edgeZ === PA[0] ? edgeZ : edgeZ - 2, ez1 = ez0 + 2;
  B(X0, X1, PLAT, PLAT + 0.08, ez0, ez1, P.edge, { cls: 'derived', flat: true, lineMat: INK_THIN });
}
// track details
for (const tz of [T1, T2]) {
  for (let x = X0 + 1; x < X1; x += 2.5) B(x, x + 0.9, PIT, PIT + 0.55, tz - 4.2, tz + 4.2, P.tie, { cls: 'derived', lineMat: INK_THIN });
  for (const dz of [-2.35, 2.35]) B(X0, X1, PIT + 0.55, RAIL, tz + dz - 0.18, tz + dz + 0.18, P.rail, { cls: 'derived', lineMat: INK_THIN });
  // third rail with wooden cover on the side away from the platform
  const side = tz > 0 ? -1 : 1;
  B(X0, X1, PIT + 0.55, RAIL + 0.2, tz + side * 4.2 - 0.25, tz + side * 4.2 + 0.25, P.rail, { cls: 'derived', lineMat: INK_THIN });
  B(X0, X1, RAIL + 0.35, RAIL + 0.55, tz + side * 4.2 - 0.9, tz + side * 4.2 + 0.9, P.cover, { cls: 'derived', lineMat: INK_THIN });
}

// columns: centre row between the tracks, and a row along each platform edge; cut at the cut plane with white caps
for (let x = X0 + 7.5; x < X1; x += 15) {
  B(x - 0.6, x + 0.6, PIT, CUT, -0.5, 0.5, P.teal, { faces: { py: P.cap }, cls: 'derived' });
  B(x - 1.2, x + 1.2, PIT, PIT + 1.2, -1, 1, P.concrete, { cls: 'derived', lineMat: INK_THIN });
  B(x - 0.5, x + 0.5, PLAT, CUT, PA[0] + 2.5, PA[0] + 3.3, P.teal, { faces: { py: P.cap }, cls: 'derived' });
  if (x > LX1) B(x - 0.5, x + 0.5, PLAT, CUT, PB[1] - 3.3, PB[1] - 2.5, P.teal, { faces: { py: P.cap }, cls: 'derived' });
}
// column signs: "Fulton St" with 4 5 bullets
for (const [x, z] of [[22.5, PA[0] + 3.35], [-7.5, PA[0] + 3.35]]) {
  const sg = textPlane('Fulton St', 4.2, 1.5, { draw: (g, W, H, t) => {
    g.fillStyle = '#151515'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#fff'; g.font = `700 ${H * 0.42}px Archivo, sans-serif`; g.textBaseline = 'middle'; g.fillText(t, 10, H * 0.5);
    for (const [i, n] of [[0, '4'], [1, '5']]) { const cx = W - H * 0.9 - i * H * 0.62, cy = H / 2; g.fillStyle = P.bullet; g.beginPath(); g.arc(cx, cy, H * 0.27, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = `700 ${H * 0.34}px Archivo`; g.textAlign = 'center'; g.fillText(n, cx, cy + 1); g.textAlign = 'left'; }
  } });
  sg.position.set(x, -14.5, z + 0.02);
  tag(sg, 'sourced', INFO.station);
  addOutline(sg, INK_THIN, 10);
}

// ================= STAIR TO THE STREET =================
currentInfo = INFO.entrance;
{
  const steps = 32, run = (LX1 - X0 + 0) / steps, rise = (0 - PLAT) / steps;
  for (let i = 0; i < steps; i++) {
    const x1 = LX1 - i * run, x0 = x1 - run;
    B(x0, x1, PLAT, PLAT + (i + 1) * rise, PB[0], PB[1], P.concrete, { faces: { py: P.floor, px: P.cap }, cls: 'derived', lineMat: INK_THIN });
  }
  // handrail
  const rail = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(LX1, PLAT + 3, PB[1] - 0.6), new THREE.Vector3(X0, 3, PB[1] - 0.6)]);
  const rl = new LineSegments2(new LineSegmentsGeometry().fromEdgesGeometry(new THREE.EdgesGeometry(rail)), INK);
  world.add(rl);
  // railing + globes at street level
  for (let x = X0; x <= LX1; x += 2) B(x - 0.12, x + 0.12, 0.5, 3.6, PB[1] - 0.2, PB[1] + 0.2, P.tealDark, { cls: 'derived', lineMat: INK_THIN });
  B(X0, LX1, 3.4, 3.7, PB[1] - 0.25, PB[1] + 0.25, P.tealDark, { cls: 'derived', lineMat: INK_THIN });
  for (const z of [PB[0] + 1, PB[1] + 0.2]) {
    B(LX1 - 0.8, LX1 - 0.2, 0.5, 8.5, z - 0.3, z + 0.3, P.tealDark, { cls: 'derived', lineMat: INK_THIN });
    ball(LX1 - 0.5, 9.4, z, 0.95, P.globe, { cls: 'derived', info: INFO.entrance });
  }
}

// ================= TRAIN =================
currentInfo = INFO.train;
const train = new THREE.Group();
world.add(train);
{
  const y0 = RAIL + 1.0, y1 = y0 + 11.2, z0 = T1 - 4.3, z1 = T1 + 4.3;
  const cars = [[-47, 4], [5, 57]];
  for (const [a, b] of cars) {
    B(a, b, RAIL + 0.1, y0, z0 + 0.8, z1 - 0.8, '#3c3c3c', { cls: 'derived', parent: train, lineMat: INK_THIN });
    B(a, b, y0, y1, z0, z1, P.steel, { cls: 'derived', parent: train, faces: { py: P.steelDark } });
    // roof AC units
    for (const x of [a + 10, b - 18]) B(x, x + 8, y1, y1 + 0.9, z0 + 1.6, z1 - 1.6, P.steelDark, { cls: 'derived', parent: train, lineMat: INK_THIN });
    // windows and doors on the platform-facing (+z) side
    for (let i = 0; i < 4; i++) {
      const dx = a + 4 + i * ((b - a - 8) / 3);
      B(dx - 2.1, dx + 2.1, y0 + 0.6, y0 + 7.0, z1, z1 + 0.06, '#c4c9cc', { cls: 'derived', parent: train, lineMat: INK_THIN, flat: true });
      B(dx - 1.6, dx - 0.15, y0 + 4.0, y0 + 6.4, z1 + 0.06, z1 + 0.1, P.glass, { cls: 'derived', parent: train, outline: false, flat: true });
      B(dx + 0.15, dx + 1.6, y0 + 4.0, y0 + 6.4, z1 + 0.06, z1 + 0.1, P.glass, { cls: 'derived', parent: train, outline: false, flat: true });
      if (i < 3) {
        const wx = dx + (b - a - 8) / 6;
        B(wx - 3.2, wx + 3.2, y0 + 4.2, y0 + 7.2, z1, z1 + 0.08, P.glass, { cls: 'derived', parent: train, lineMat: INK_THIN, flat: true });
      }
    }
    B(a, b, y0 + 8.3, y0 + 8.9, z1, z1 + 0.06, P.bullet, { cls: 'derived', parent: train, outline: false, flat: true });
  }
  // cab front at +x: windshield + green 4 bullet
  const cab = textPlane('4', 8.6, 11.2, { draw: (g, W, H) => {
    g.fillStyle = '#c4c9cc'; g.fillRect(0, 0, W, H);
    g.fillStyle = P.glass; g.fillRect(W * 0.08, H * 0.38, W * 0.38, H * 0.24); g.fillRect(W * 0.56, H * 0.38, W * 0.36, H * 0.24);
    g.fillStyle = P.bullet; g.beginPath(); g.arc(W * 0.5, H * 0.24, W * 0.09, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.font = `700 ${W * 0.11}px Archivo`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('4', W * 0.5, H * 0.245);
    g.fillStyle = '#f6e7a1'; for (const x of [0.2, 0.8]) { g.beginPath(); g.arc(W * x, H * 0.8, W * 0.05, 0, 7); g.fill(); }
  } });
  cab.rotation.y = Math.PI / 2;
  cab.position.set(57.05, RAIL + 1 + 5.6, T1);
  tag(cab, 'derived', INFO.train, train);
  addOutline(cab, INK_THIN, 10);
}

// ================= LIFE (artistic) =================
currentInfo = INFO.life;
function person(x, y, z, rot = 0, opt = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z); g.rotation.y = rot;
  world.add(g);
  const pants = pick(P.cloth), shirt = pick(P.cloth), skin = pick(P.skin);
  const sit = opt.sit;
  const legH = sit ? 1.4 : 2.7;
  B(-0.35, 0.35, 0, legH, -0.5, -0.05, pants, { parent: g, cls: 'artistic', lineMat: INK_THIN });
  B(-0.35, 0.35, 0, legH, 0.05, 0.5, pants, { parent: g, cls: 'artistic', lineMat: INK_THIN });
  if (sit) B(-0.35, 1.3, legH - 0.5, legH, -0.5, 0.5, pants, { parent: g, cls: 'artistic', lineMat: INK_THIN });
  B(-0.45, 0.45, legH, legH + 2.2, -0.65, 0.65, shirt, { parent: g, cls: 'artistic', lineMat: INK_THIN });
  ball(0, legH + 2.75, 0, 0.5, skin, { parent: g });
  if (rnd() > 0.55) B(0.45, 0.95, legH + 0.6, legH + 1.8, -0.4, 0.4, pick(P.cloth), { parent: g, cls: 'artistic', lineMat: INK_THIN }); // bag
  if (opt.phone) B(-0.9, -0.5, legH + 1.6, legH + 2.1, -0.1, 0.1, '#222', { parent: g, cls: 'artistic', lineMat: INK_THIN });
  return g;
}
function bench(x, z) {
  B(x - 4, x + 4, PLAT + 1.5, PLAT + 1.8, z - 0.8, z + 0.8, P.wood, { cls: 'artistic', lineMat: INK_THIN });
  B(x - 4, x + 4, PLAT + 1.8, PLAT + 3.0, z + 0.6, z + 0.85, P.wood, { cls: 'artistic', lineMat: INK_THIN });
  for (const dx of [-3.4, 3.4]) B(x + dx - 0.15, x + dx + 0.15, PLAT, PLAT + 1.5, z - 0.6, z + 0.6, '#4b4b4b', { cls: 'artistic', lineMat: INK_THIN });
}
function can(x, z) {
  cyl(x, PLAT, PLAT + 3, z, 0.95, P.can, { cls: 'artistic' });
  cyl(x, PLAT + 3, PLAT + 3.15, z, 1.0, '#6b7075', { cls: 'artistic' });
  B(x - 0.4, x + 0.3, PLAT + 3.15, PLAT + 3.4, z - 0.3, z + 0.4, '#f3efe6', { cls: 'artistic', lineMat: INK_THIN });
}
bench(-12, 25.5); bench(30, 25.5); bench(-2, -25.5); bench(40, -25.5);
can(-22, 26.4); can(14, 26.4); can(26, -26.4);
// newspapers + cup on the platform
B(4, 5.6, PLAT, PLAT + 0.05, 21, 22.1, '#f3efe6', { cls: 'artistic', lineMat: INK_THIN });
cyl(8, PLAT, PLAT + 0.5, 19.3, 0.2, '#f3efe6', { rTop: 0.26 });
// puddle
{
  const pud = new THREE.Mesh(new THREE.CircleGeometry(1, 24), faceMat(P.puddle, null, 1, 1, 1));
  pud.rotation.x = -Math.PI / 2; pud.scale.set(3.2, 1.6, 1); pud.position.set(-30, PLAT + 0.05, 22);
  addOutline(pud, INK_THIN, 10);
  tag(pud, 'artistic', INFO.life);
}
// rat on the track
{
  const r = new THREE.Group(); r.position.set(18, PIT + 0.6, T2 + 1.2); r.rotation.y = 0.6; world.add(r);
  B(-0.5, 0.5, 0, 0.45, -0.22, 0.22, P.rat, { parent: r, cls: 'artistic', lineMat: INK_THIN });
  ball(0.6, 0.25, 0, 0.22, P.rat, { parent: r });
  const tail = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.5, 0.15, 0), new THREE.Vector3(-1.6, 0.05, 0.5)]);
  r.add(new LineSegments2(new LineSegmentsGeometry().fromEdgesGeometry(new THREE.EdgesGeometry(tail)), INK_THIN));
}
// people
person(-4, PLAT, 22, 0.3, { phone: true });
person(2, PLAT, 24.5, 2.6);
person(10, PLAT, 20.5, -0.4);
person(36, PLAT, 21.5, 1.5, { phone: true });
person(-12, PLAT + 1.5, 25.3, Math.PI, { sit: true });
person(-26, PLAT, 19.5, 0.8);
person(8, PLAT, -21, 2.0);
person(20, PLAT, -24, -2.3, { phone: true });
person(48, PLAT, -20.5, 3.0);
person(-2, PLAT + 1.5, -25.3, 0, { sit: true });
person(-40, PLAT + 0.689 * 10 * 0.6875 * 1.0 + 0, -22, Math.PI / 2); // on the stair
// people on the sidewalk
person(-48, 0.5, -40, 0.5);
person(-20, 0.5, -38, 2.4, { phone: true });

// ================= ANNOTATIONS =================
const labelObjs = [];
function callout(anchor, offset, html, cls = '') {
  const a = new THREE.Vector3(...anchor), b = a.clone().add(new THREE.Vector3(...offset));
  const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
  const ln = new LineSegments2(new LineSegmentsGeometry().fromEdgesGeometry(new THREE.EdgesGeometry(geo)), INK_THIN);
  world.add(ln);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), new THREE.MeshBasicMaterial({ color: P.ink }));
  dot.position.copy(a); world.add(dot);
  const div = document.createElement('div');
  div.className = 'lab ' + cls; div.innerHTML = html;
  const obj = new CSS2DObject(div); obj.position.copy(b);
  world.add(obj);
  labelObjs.push(ln, dot, obj);
}
callout([-45, 0.1, 10], [0, 14, -6], 'Broadway<small>street level, 0 ft</small>', 'big');
callout([-20, PLAT, 27], [-6, 4, 16], 'Platform about −22 ft<small>top of rail about −26 ft (both estimated)</small>', 'est');
callout([20, ROCK - 2, ZN + 6], [-10, -10, 14], 'Rock line, Manhattan schist<small>placeholder at −34 ft, to be read from USGS DR1176</small>', 'est');
callout([33, -17.6, ZF + 2], [0, 22, -4], 'Steamboat plaques<small>Robert Fulton’s steamboat, on the wall since 1905</small>');
callout([57, RAIL + 9, T1], [12, 8, 2], '4 train<small>R142-type cars, drawn simplified</small>');
callout([-30.5, 9.4, PB[1]], [6, 8, -6], 'Street stair, green globes<small>exact entrances come from MTA data</small>');

// depth ruler at the near cut corner
{
  const rx = X1 + 0.2, rz = ZF - 20.2;
  const pts = [new THREE.Vector3(rx, STREET, rz), new THREE.Vector3(rx, BOTTOM, rz)];
  for (let y = 0; y >= -40; y -= 5) pts.push(new THREE.Vector3(rx, y, rz), new THREE.Vector3(rx + (y % 10 === 0 ? 3 : 1.6), y, rz - (y % 10 === 0 ? 3 : 1.6)));
  const ln = new LineSegments2(new LineSegmentsGeometry().setPositions(pts.flatMap(p => [p.x, p.y, p.z])), INK);
  world.add(ln); labelObjs.push(ln);
  for (let y = 0; y >= -40; y -= 10) {
    const d = document.createElement('div'); d.className = 'lab'; d.style.border = '0'; d.style.background = 'transparent'; d.style.padding = '0';
    d.textContent = y === 0 ? '0 ft' : `−${-y}`;
    const o = new CSS2DObject(d); o.position.set(rx + 5, y, rz - 5); o.center.set(0, 0.5);
    world.add(o); labelObjs.push(o);
  }
}

// ================= INTERACTION =================
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h); labelRenderer.setSize(w, h);
  const aspect = w / h;
  const s = aspect < 1 ? span / aspect : span;
  camera.left = -s * aspect / 2; camera.right = s * aspect / 2; camera.top = s / 2; camera.bottom = -s / 2;
  camera.updateProjectionMatrix();
  for (const m of lineMats) m.resolution.set(w, h);
}
window.addEventListener('resize', resize);
resize();

// views
let tween = null;
function setView(name) {
  const v = VIEWS[name];
  const from = camera.position.clone().sub(controls.target);
  const to = v.dir.clone().normalize().multiplyScalar(600);
  const z0 = camera.zoom;
  span = v.span; resize();
  tween = { t: 0, from, to, z0 };
  for (const id of ['iso', 'sec', 'plan']) document.getElementById('v-' + id).setAttribute('aria-pressed', String(id === name));
}
for (const id of ['iso', 'sec', 'plan']) document.getElementById('v-' + id).addEventListener('click', () => setView(id));

// labels
const btnLabels = document.getElementById('t-labels');
btnLabels.addEventListener('click', () => {
  const on = btnLabels.getAttribute('aria-pressed') !== 'true';
  btnLabels.setAttribute('aria-pressed', String(on));
  document.body.classList.toggle('hide-labels', !on);
  for (const o of labelObjs) o.visible = on;
});

// truth mode
const btnTruth = document.getElementById('t-truth');
let truth = false;
function applyTruth() {
  document.body.classList.toggle('truth', truth);
  const grey = new THREE.Color('#d9d4c8');
  for (const mesh of registry) {
    const cls = mesh.userData.cls;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      const base = m.userData.base || m.color;
      if (!truth) { m.color.copy(base); m.opacity = 1; continue; }
      if (cls === 'artistic') { m.color.copy(base); m.opacity = 0.14; }
      else if (cls === 'estimated') { m.color.copy(base).lerp(new THREE.Color('#ffffff'), 0.55); m.opacity = 1; }
      else if (cls === 'derived') { m.color.copy(base).lerp(grey, 0.5); m.opacity = 1; }
      else { m.color.copy(base); m.opacity = 1; }
    }
    for (const ch of mesh.children) {
      if (ch.isLineSegments2) ch.material = !truth ? ch.userData.mat : cls === 'artistic' ? INK_FAINT : cls === 'estimated' ? INK_DASH : ch.userData.mat;
      if (ch.userData.isHull) { ch.material.opacity = truth && cls === 'artistic' ? 0.12 : 1; }
    }
  }
}
btnTruth.addEventListener('click', () => { truth = !truth; btnTruth.setAttribute('aria-pressed', String(truth)); applyTruth(); });

// peel the street lid
const peel = document.getElementById('peel');
peel.addEventListener('input', () => {
  const t = Number(peel.value);
  lid.position.y = t * 40; lid.position.z = -t * 30;
  lid.visible = t < 0.98;
});

// click for provenance card
const ray = new THREE.Raycaster();
const card = document.getElementById('card');
const CLS = { sourced: 'Sourced', derived: 'Derived', estimated: 'Estimated', artistic: 'Artistic' };
let down = null;
renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
  const r = renderer.domElement.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  const hit = ray.intersectObjects(registry.filter(m => m.visible && (!m.parent || m.parent.visible)), false).find(h => !(truth && h.object.userData.cls === 'artistic'));
  if (!hit) { card.style.display = 'none'; return; }
  const info = hit.object.userData.info;
  card.replaceChildren();
  const b = document.createElement('b'); b.textContent = info.t;
  const c = document.createElement('span'); c.className = 'cls'; c.textContent = CLS[info.cls];
  const p = document.createElement('div'); p.textContent = info.s;
  card.append(b, c, p); card.style.display = 'block';
});

// north arrow + scale bar
const north = new THREE.Vector3(Math.cos(Math.PI / 6), 0, -Math.sin(Math.PI / 6)); // +X is bearing 30 deg
const narrow = document.getElementById('narrow');
const sbar = document.getElementById('scalebar'), stxt = document.getElementById('scaletxt');
function updateHud() {
  const o = controls.target.clone().project(camera), n = controls.target.clone().add(north.clone().multiplyScalar(10)).project(camera);
  const ang = Math.atan2(n.x - o.x, n.y - o.y) * 180 / Math.PI;
  narrow.setAttribute('transform', `rotate(${ang.toFixed(1)})`);
  const ftPerPx = (camera.right - camera.left) / camera.zoom / stage.clientWidth;
  const ft = [5, 10, 20, 25, 50].find(f => f / ftPerPx >= 60) || 50;
  const px = Math.round(ft / ftPerPx);
  sbar.setAttribute('width', px + 4);
  sbar.innerHTML = `<rect x="1" y="8" width="${px / 2}" height="6" fill="#1d1b19"/><rect x="${1 + px / 2}" y="8" width="${px / 2}" height="6" fill="#f6f3ec" stroke="#1d1b19"/><rect x="1" y="8" width="${px}" height="6" fill="none" stroke="#1d1b19" stroke-width="1.2"/>`;
  stxt.textContent = `${ft} ft (isometric, horizontal)`;
}

const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function frame() {
  if (tween) {
    tween.t = Math.min(1, tween.t + (reduce ? 1 : 0.05));
    const e = tween.t < 0.5 ? 2 * tween.t * tween.t : 1 - Math.pow(-2 * tween.t + 2, 2) / 2;
    const dir = tween.from.clone().normalize().lerp(tween.to.clone().normalize(), e).normalize().multiplyScalar(600);
    camera.position.copy(controls.target).add(dir);
    camera.zoom = tween.z0 + (1 - tween.z0) * e; camera.updateProjectionMatrix();
    if (tween.t >= 1) tween = null;
  }
  controls.update();
  updateHud();
  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
  requestAnimationFrame(frame);
}
document.fonts?.ready.then(() => {}); // canvas text uses Archivo once loaded; textures were drawn at startup
frame();
