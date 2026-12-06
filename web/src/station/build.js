// Draws a station-complex spec (ADR 0004). Frame: spec (u, v, z) -> three local (u, z, -v).
// Each room, shell and train is a Part: its own group and materials, so fog, truth mode and
// level cutaways can restyle it independently.
import * as THREE from 'three';
import { T } from '../theme.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { P, lineMat, TEX } from '../ink.js';
import { CARS, DIV } from '../trains.js';
import { stairPlan } from './stairs.js';
import { finishTexture, TIES } from './finishes.js';

// Three-tone faces, lit from above-left like the reference: tops keep their colour, sides lean toward a
// lavender shade (reference 2) and darken a step. [brightness, lavender mix] for +x -x +y -y +z -z.
const SHADE = [[0.86, 0.3], [0.86, 0.3], [1.0, 0], [0.7, 0.4], [0.94, 0.16], [0.94, 0.16]];
const LAV = new THREE.Color('#8f87b5');
const V = (u, v, z) => new THREE.Vector3(u, z, -v);
const shadeOf = n => n.x > 0.5 ? SHADE[0] : n.x < -0.5 ? SHADE[1] : n.y > 0.5 ? SHADE[2] : n.y < -0.5 ? SHADE[3] : n.z > 0.5 ? SHADE[4] : SHADE[5];
const tmpC = new THREE.Color();

// Level of detail for ink: as you zoom out, detail lines fade and edges thin, so the axon stays light
// instead of piling into black. Dashes stay 5 px on screen at any zoom.
export const PARTS = [];
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// hover: the part under the pointer re-inks in the accent so you can see what a click will pick
const HOT = new THREE.Color(T.accent), INK = new THREE.Color(P.ink);
let hot = null;
// with screen-space outlines on, a part's mesh edges only draw when it's a ghost (no fill) or dashed
let SS = false;
export function setScreenOutlines(on) { SS = on; }
export function setHot(part) {
  if (hot === part) return;
  if (hot) hot.ink.color.copy(hot.selected ? HOT : INK);
  hot = part; if (hot) hot.ink.color.copy(HOT);
}
export function inkLOD(pxPerFt) {
  const kInk = 0.6 + 0.4 * smooth(0.4, 3, pxPerFt), thinA = smooth(0.7, 2.6, pxPerFt), people = pxPerFt > 0.9;
  const ftPerPx = 1 / pxPerFt;
  for (const p of PARTS) {
    p.ink.linewidth = (p === hot ? 2 : 1.3) * kInk;
    p.ink.visible = !SS || p === hot || p.selected || p.style.fill < 0.5 || p.style.dashed; p.thin.linewidth = 0.6 * (0.7 + 0.3 * thinA);
    p.thin.opacity = p.style.line * thinA; p.thin.visible = thinA > 0.02;
    for (const m of [p.ink, p.thin]) if (m.dashed) { m.dashSize = 5 * ftPerPx; m.gapSize = 4 * ftPerPx; }
    for (const o of p.detail) o.visible = people;
  }
}
const STREET_Z = 0;

export class Part {
  constructor(id, info) {
    this.id = id; this.info = info;
    this.group = new THREE.Group();
    this.ink = lineMat(1.3); this.thin = lineMat(0.6);
    this.geo = []; this.inkPts = []; this.thinPts = [];
    this.style = { fill: 1, line: 1, dashed: false };
    this.detail = [];
    PARTS.push(this);
  }
  // axis-aligned box in spec coordinates, merged into one mesh at finish()
  box(u0, u1, v0, v1, z0, z1, color, line = 'ink') {
    const g = new THREE.BoxGeometry(u1 - u0, z1 - z0, v1 - v0);
    g.translate((u0 + u1) / 2, (z0 + z1) / 2, -(v0 + v1) / 2);
    const c = new THREE.Color(color), n = g.attributes.normal, col = new Float32Array(n.count * 3), t = new THREE.Vector3();
    for (let i = 0; i < n.count; i++) { const [k, l] = shadeOf(t.fromBufferAttribute(n, i)); tmpC.copy(c).lerp(LAV, l).multiplyScalar(k); col.set([tmpC.r, tmpC.g, tmpC.b], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.deleteAttribute('uv');
    this.geo.push(g);
    if (line) {
      const pts = line === 'ink' ? this.inkPts : this.thinPts;
      const a = [u0, u1], b = [v0, v1], c2 = [z0, z1];
      for (const v of b) for (const z of c2) pts.push(V(u0, v, z), V(u1, v, z));
      for (const u of a) for (const z of c2) pts.push(V(u, v0, z), V(u, v1, z));
      for (const u of a) for (const v of b) pts.push(V(u, v, z0), V(u, v, z1));
    }
  }
  seg(a, b, line = 'thin') { (line === 'ink' ? this.inkPts : this.thinPts).push(a, b); }
  mesh(m, line = 'ink', angle = 30) {
    m.userData.info = m.userData.info || this.info;
    this.group.add(m);
    if (line) {
      const l = new LineSegments2(new LineSegmentsGeometry().fromEdgesGeometry(new THREE.EdgesGeometry(m.geometry, angle)), line === 'ink' ? this.ink : this.thin);
      l.computeLineDistances(); m.add(l);
    }
    return m;
  }
  finish() {
    if (this.geo.length) {
      const m = new THREE.Mesh(mergeGeometries(this.geo), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
      m.userData.info = this.info; this.group.add(m); this.geo = [];
    }
    for (const [pts, mat] of [[this.inkPts, this.ink], [this.thinPts, this.thin]]) {
      if (!pts.length) continue;
      const l = new LineSegments2(new LineSegmentsGeometry().setPositions(pts.flatMap(p => [p.x, p.y, p.z])), mat);
      l.computeLineDistances(); this.group.add(l);
    }
    this.inkPts = []; this.thinPts = [];
    this.group.traverse(o => { o.userData.part = this; });
    this.group.traverse(o => { if (o.isMesh && o.userData.cls === 'artistic' && o.parent !== this.group) this.detail.push(o.parent); });
    this.detail = [...new Set(this.detail)];
    // adopt stray line materials (e.g. from people) so styling reaches them
    this.group.traverse(o => { if (o.isLineSegments2 && o.material !== this.ink && o.material !== this.thin) o.material = o.material.linewidth > 0.9 ? this.ink : this.thin; });
    return this;
  }
  // fill/line opacity 0..1, dashed lines for estimates; drops out of the silhouette mask when faint
  setStyle({ fill = 1, line = 1, dashed = false, truth = false }) {
    const s = this.style;
    if (s.fill === fill && s.line === line && s.dashed === dashed && s.truth === truth) return;
    Object.assign(s, { fill, line, dashed, truth });
    for (const m of [this.ink, this.thin]) { m.opacity = line; if (m.dashed !== dashed) { m.dashed = dashed; m.needsUpdate = true; } }
    this.group.traverse(o => {
      if (!o.isMesh) return;
      const a = fill * (truth && o.userData.cls === 'artistic' ? 0.15 : 1) * (o.userData.alpha ?? 1);
      for (const mt of [].concat(o.material)) { mt.opacity = a; mt.transparent = true; mt.depthWrite = a > 0.95; }
      o.visible = a > 0.01;
      if (a > 0.6) o.layers.enable(1); else o.layers.disable(1);
    });
  }
}

// shade is a brightness or a SHADE entry [brightness, lavender mix]
const tone = (color, shade) => { const [k, l] = Array.isArray(shade) ? shade : [shade, 0]; return new THREE.Color(color).lerp(LAV, l).multiplyScalar(k); };
const texMat = (tex, ru, rv, shade = 1) => {
  const t = tex.clone(); t.needsUpdate = true; t.repeat.set(ru, rv);
  // finishes keep their own colours: only brightness, a light lavender cast
  return new THREE.MeshBasicMaterial({ map: t, color: tone('#ffffff', Array.isArray(shade) ? [shade[0], shade[1] * 0.35] : shade), transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
};
const flat = (color, shade = 1) => new THREE.MeshBasicMaterial({ color: tone(color, shade), transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });

// floor slab with holes, top at z, `depth` thick, textured top
function slab(rect, holes, z, depth, topTex, sideColor) {
  const [u0, v0, u1, v1] = rect;
  const sh = new THREE.Shape([new THREE.Vector2(u0, v0), new THREE.Vector2(u1, v0), new THREE.Vector2(u1, v1), new THREE.Vector2(u0, v1)]);
  for (const h of holes) sh.holes.push(new THREE.Path([new THREE.Vector2(h[0], h[1]), new THREE.Vector2(h[0], h[3]), new THREE.Vector2(h[2], h[3]), new THREE.Vector2(h[2], h[1])]));
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false });
  g.rotateX(-Math.PI / 2); g.translate(0, z - depth, 0);
  const top = typeof topTex === 'string' ? flat(topTex) : texMat(topTex.tex, 1 / topTex.cell, 1 / topTex.cell);
  return new THREE.Mesh(g, [top, flat(sideColor, 0.8)]);
}

// walls around a rect, cut where a walkable room continues outside (doorways), finish on the inside
function buildWalls(part, rect, floor, top, finish, platH, rooms, self, cap = P.cap) {
  const [u0, v0, u1, v1] = rect, T = 1.2, H = top - floor, out = [];
  const sides = [
    { key: 'u0', n: [-1, 0], a: v0, b: v1, at: s => [u0 - 0.6, s] },
    { key: 'u1', n: [1, 0], a: v0, b: v1, at: s => [u1 + 0.6, s] },
    { key: 'v0', n: [0, -1], a: u0, b: u1, at: s => [s, v0 - 0.6] },
    { key: 'v1', n: [0, 1], a: u0, b: u1, at: s => [s, v1 + 0.6] },
  ];
  const open = (u, v) => rooms.some(r => r !== self && r.kind !== 'street' && u >= r.rect[0] && u <= r.rect[2] && v >= r.rect[1] && v <= r.rect[3] &&
    (r.ramp ? Math.max(r.ramp.z0, r.ramp.z1) : r.z) >= floor - 2 && (r.ramp ? Math.min(r.ramp.z0, r.ramp.z1) : r.z) <= top - 2);
  for (const sd of sides) {
    // solid runs along the side
    const runs = []; let start = null;
    for (let s = sd.a; s <= sd.b + 0.01; s += 1) {
      const solid = !open(...sd.at(Math.min(s, sd.b)));
      if (solid && start === null) start = s;
      if ((!solid || s + 1 > sd.b + 0.01) && start !== null) { runs.push([start, solid ? sd.b : s]); start = null; }
    }
    for (const [a, b] of runs) {
      if (b - a < 0.5) continue;
      const len = b - a, horiz = sd.key[0] === 'v';
      const g = new THREE.BoxGeometry(horiz ? len : T, H, horiz ? T : len);
      g.translate(0, H / 2, 0);
      const inner = { u0: 0, u1: 1, v0: 5, v1: 4 }[sd.key];
      const mats = [0, 1, 2, 3, 4, 5].map(i => i === inner ? texMat(finishTexture(finish, H, platH), len / 15, 1, SHADE[i]) : flat(P.concrete, SHADE[i]));
      mats[2] = flat(cap);
      const m = new THREE.Mesh(g, mats);
      const cu = horiz ? (a + b) / 2 : sd.key === 'u0' ? u0 - T / 2 : u1 + T / 2;
      const cv = horiz ? (sd.key === 'v0' ? v0 - T / 2 : v1 + T / 2) : (a + b) / 2;
      m.position.copy(V(cu, cv, floor));
      m.userData.wall = { n: sd.n, H };
      part.mesh(m, 'ink', 20);
      out.push(m);
    }
  }
  return out;
}

function stairText(r) {
  if (r.kind !== 'stair' || !r.ramp) return '';
  const [u0, v0, u1, v1] = r.rect, plan = stairPlan(r.ramp.z1 - r.ramp.z0, r.ramp.axis === 'u' ? u1 - u0 : v1 - v0);
  return `${plan.risers} risers of 7 in and 11 in treads in ${plan.flights} flight${plan.flights > 1 ? 's' : ''}, the NYC subway standard${plan.fit < 0.97 ? ' (squeezed to fit the drawn run)' : ''}`;
}
function stairs(part, r, color) {
  const { axis, z0, z1 } = r.ramp, [u0, v0, u1, v1] = r.rect;
  const len = axis === 'u' ? u1 - u0 : v1 - v0, lo = Math.min(z0, z1) - 0.8, up = z1 > z0;
  const span = (a, b, zTop) => axis === 'u' ? part.box(u0 + a, u0 + b, v0, v1, lo, zTop, color, 'thin') : part.box(u0, u1, v0 + a, v0 + b, lo, zTop, color, 'thin');
  if (r.kind === 'escalator') {
    const n = Math.max(2, Math.round(Math.abs(z1 - z0) / 0.62));
    for (let i = 0; i < n; i++) span(len * i / n, len * (i + 1) / n, z0 + (z1 - z0) * (up ? (i + 1) / n : i / n));
  } else {
    const plan = stairPlan(z1 - z0, len), H = Math.abs(z1 - z0), rise = H / plan.risers, zLow = Math.min(z0, z1);
    // steps climb from the low end; if the ramp rises toward its far end, mirror along the run
    for (const st of plan.steps) {
      const zTop = zLow + st.k * rise, [a, b] = up ? [st.a, st.b] : [len - st.b, len - st.a];
      span(a, b, zTop);
    }
    // flat run at the bottom and top where the drawn rect is longer than the stair
    const pad = (len - plan.length * plan.fit) / 2;
    if (pad > 0.05) { span(up ? 0 : len - pad, up ? pad : len, zLow); span(up ? len - pad : 0, up ? len : pad, zLow + H); }
  }
  // handrails both sides, 3 ft above the nosing line (2 rails on escalators)
  for (const side of axis === 'u' ? [v0 + 0.2, v1 - 0.2] : [u0 + 0.2, u1 - 0.2]) {
    const A = axis === 'u' ? V(u0, side, z0 + 3) : V(side, v0, z0 + 3), B = axis === 'u' ? V(u1, side, z1 + 3) : V(side, v1, z1 + 3);
    part.seg(A, B, r.kind === 'escalator' ? 'ink' : 'thin');
    if (r.kind === 'escalator') part.seg(A.clone().setY(A.y - 3), B.clone().setY(B.y - 3), 'thin');
  }
  // street stair: the classic NYC entrance railing around three sides of the opening, posts every 4 ft
  if (Math.max(z0, z1) >= 0 && r.kind === 'stair') {
    const H = 3.5, low = up ? 0 : len; // the far (deep) end is closed
    const sides = axis === 'u' ? [[[u0, v0], [u1, v0]], [[u0, v1], [u1, v1]], [[u0 + low, v0], [u0 + low, v1]]] : [[[u0, v0], [u0, v1]], [[u1, v0], [u1, v1]], [[u0, v0 + low], [u1, v0 + low]]];
    for (const [[a0, b0], [a1, b1]] of sides) {
      part.seg(V(a0, b0, H), V(a1, b1, H), 'ink');
      const L2 = Math.hypot(a1 - a0, b1 - b0), n = Math.max(1, Math.round(L2 / 4));
      for (let i = 0; i <= n; i++) { const t = i / n, a = a0 + (a1 - a0) * t, b = b0 + (b1 - b0) * t; part.seg(V(a, b, 0), V(a, b, H), 'thin'); }
    }
  }
}

export function person(part, u, v, z, opt = {}) {
  const g = new THREE.Group(); g.position.copy(V(u, v, z)); g.rotation.y = opt.rot ?? 0;
  const P2 = new Part('p'); P2.info = part.info;
  const shirt = opt.shirt || P.cloth[(opt.seed ?? 0) % P.cloth.length], pants = opt.pants || P.cloth[((opt.seed ?? 0) * 7 + 3) % P.cloth.length];
  P2.box(-0.35, 0.35, -0.5, -0.05, 0, 2.7, pants, 'thin'); P2.box(-0.35, 0.35, 0.05, 0.5, 0, 2.7, pants, 'thin');
  P2.box(-0.45, 0.45, -0.65, 0.65, 2.7, 4.9, shirt, 'thin');
  if (opt.hood) P2.box(-0.5, 0.5, -0.5, 0.5, 4.9, 6.0, shirt, 'thin');
  else P2.box(-0.4, 0.4, -0.4, 0.4, 4.9, 5.9, P.skin[(opt.seed ?? 0) % P.skin.length], 'thin');
  P2.finish();
  for (const c of [...P2.group.children]) g.add(c);
  g.traverse(o => { if (o.isMesh) o.userData.cls = 'artistic'; });
  part.group.add(g);
  return g;
}

function carClass(id) { return CARS.find(c => c.id === id) || CARS[0]; }

function train(spec, t) {
  const line = spec.lines[t.line], car = carClass(line.car), { w, h } = DIV[car.div];
  const range = t.range[1] - t.range[0], n = Math.max(1, Math.floor((range - 10) / (car.len + 1.5)));
  const part = new Part(`train-${t.id}`, { t: `${line.name} train, ${car.id} cars`, cls: 'derived', s: `${n} × ${car.id} (${car.len} ft, ${car.div === 'A' ? '8 ft 9 in' : '10 ft'} wide). Car class from the MTA rolling stock list; drawn simplified.`, refs: [{ id: 'mta-rolling-stock', class: 'sourced' }] });
  const L = n * (car.len + 1.5), y0 = t.rail + 1, y1 = y0 + h - 1.4;
  for (let i = 0; i < n; i++) {
    const a = i * (car.len + 1.5), b = a + car.len;
    const box = (s0, s1, c0, c1, z0, z1, col, ln) => t.axis === 'v' ? part.box(t.at + c0, t.at + c1, s0, s1, z0, z1, col, ln) : part.box(s0, s1, t.at + c0, t.at + c1, z0, z1, col, ln);
    box(a + 3, b - 3, -w / 2 + 1, w / 2 - 1, t.rail, y0, '#3c3c3c', 'thin');
    box(a, b, -w / 2, w / 2, y0, y1, P.steel, 'ink');
    box(a + 8, b - 8, -w / 2 + 1.4, w / 2 - 1.4, y1, y1 + 0.7, P.steelDark, 'thin');
    for (const s of [-1, 1]) {
      const c0 = s > 0 ? w / 2 : -w / 2 - 0.06, c1 = c0 + 0.06;
      box(a + 0.5, b - 0.5, c0, c1, y0 + 8.1, y0 + 8.6, line.color, null);
      for (let d = 0; d < car.doors; d++) {
        const dx = a + car.len * (d + 0.5) / car.doors;
        box(dx - 2.1, dx + 2.1, c0, c1, y0 + 0.5, y0 + 6.6, '#c4c9cc', 'thin');
        if (d < car.doors - 1) { const wx = a + car.len * (d + 1) / car.doors; box(wx - 3.4, wx + 3.4, c0, c1, y0 + 4, y0 + 7, P.glass, null); }
      }
    }
  }
  part.finish();
  part.train = { t, L, s: -1e9, phase: 'gone', timer: 3 + Math.random() * 25, car: car.id, n };
  part.group.userData.axis = t.axis;
  return part;
}

export function stepTrain(part, dt) {
  const tr = part.train, { t, L } = tr, [r0, r1] = t.range, stop = t.dir > 0 ? r1 - 6 : r0 + 6;
  const span = 260, ease = x => 1 - (1 - x) * (1 - x);
  tr.timer -= dt;
  if (tr.phase === 'gone' && tr.timer <= 0) { tr.phase = 'in'; tr.t0 = 0; }
  if (tr.phase === 'in') { tr.t0 += dt / 9; const k = ease(Math.min(1, tr.t0)); tr.s = stop - t.dir * span * (1 - k); if (tr.t0 >= 1) { tr.phase = 'dwell'; tr.timer = 14 + Math.random() * 10; } }
  else if (tr.phase === 'dwell' && tr.timer <= 0) { tr.phase = 'out'; tr.t0 = 0; }
  else if (tr.phase === 'out') { tr.t0 += dt / 9; tr.s = stop + t.dir * (L + 40) * tr.t0 * tr.t0 * 1.2; if (tr.t0 >= 1.2) { tr.phase = 'gone'; tr.timer = 15 + Math.random() * 35; } }
  // front of train at s; cars extend backwards
  const back = t.dir > 0 ? tr.s - L : tr.s;
  part.group.visible = tr.phase !== 'gone';
  if (t.axis === 'v') part.group.position.set(0, 0, -back); else part.group.position.set(back, 0, 0);
}

const lab = (html, cls = '') => { const d = document.createElement('div'); d.className = 'lab ' + cls; d.innerHTML = html; return new CSS2DObject(d); };
const infoFrom = (t, s, src) => ({ t, s, cls: src?.class || 'estimated', refs: src?.refs || [] });

export function buildComplex(spec, nav) {
  const root = new THREE.Group();
  const parts = { rooms: new Map(), shells: new Map(), trains: [], lid: null, entrances: null };
  const floors = [], wallMeshes = [], labels = [], npcs = [];
  const rooms = nav.rooms;
  const shellOf = r => spec.shells.find(s => r.rect[0] >= s.rect[0] - 0.1 && r.rect[2] <= s.rect[2] + 0.1 && r.rect[1] >= s.rect[1] - 0.1 && r.rect[3] <= s.rect[3] + 0.1 && (r.z ?? 0) > s.floor && (r.z ?? 0) < s.ceil);

  // ----- shells: track bed, walls, roof line, tracks -----
  for (const s of spec.shells) {
    const line = spec.lines[s.line];
    const part = new Part(s.id, infoFrom(`${line.name} station box`, `${line.layout}. Under ${line.street}, opened ${line.opened}.`, s.src));
    const [u0, v0, u1, v1] = s.rect;
    part.box(u0, u1, v0, v1, s.floor - 1.5, s.floor, P.trough, 'ink');
    const plat = rooms.find(r => r.kind === 'platform' && shellOf(r) === s);
    wallMeshes.push(...buildWalls(part, s.rect, s.floor, s.ceil, s.finish, plat ? plat.z - s.floor : 0, rooms, null));
    for (const [a, b] of [[V(u0, v0, s.ceil), V(u1, v0, s.ceil)], [V(u1, v0, s.ceil), V(u1, v1, s.ceil)], [V(u1, v1, s.ceil), V(u0, v1, s.ceil)], [V(u0, v1, s.ceil), V(u0, v0, s.ceil)]]) part.seg(a, b, 'thin');
    for (const t of spec.tracks.filter(t => t.line === s.line && t.rail > s.floor && t.rail < s.ceil)) {
      const [a, b] = t.range, along = t.axis === 'v';
      const bed = new THREE.Mesh(new THREE.PlaneGeometry(8, b - a), texMat(TIES, 1, (b - a) / 7.5));
      bed.rotation.x = -Math.PI / 2; if (!along) bed.rotation.z = Math.PI / 2;
      bed.position.copy(along ? V(t.at, (a + b) / 2, s.floor + 0.02) : V((a + b) / 2, t.at, s.floor + 0.02));
      part.mesh(bed, null);
      for (const d of [-2.35, 2.35]) along ? part.box(t.at + d - 0.15, t.at + d + 0.15, a, b, s.floor, t.rail, P.rail, 'thin') : part.box(a, b, t.at + d - 0.15, t.at + d + 0.15, s.floor, t.rail, P.rail, 'thin');
      const d3 = 4.2 * (t.dir > 0 ? 1 : -1);
      along ? part.box(t.at + d3 - 0.8, t.at + d3 + 0.8, a, b, t.rail + 0.3, t.rail + 0.5, P.cover, 'thin') : part.box(a, b, t.at + d3 - 0.8, t.at + d3 + 0.8, t.rail + 0.3, t.rail + 0.5, P.cover, 'thin');
      const tr = train(spec, t); root.add(tr.group); parts.trains.push(tr);
    }
    part.finish(); root.add(part.group); parts.shells.set(s.id, part);
    part.rooms = rooms.filter(r => shellOf(r) === s).map(r => r.id);
    const o = lab(`<b>${line.name}</b> ${line.street}<small>${line.layout} · opened ${line.opened}</small>`, 'line');
    o.position.copy(V((u0 + u1) / 2, (v0 + v1) / 2, s.ceil + 6)); o.userData.scale = 'complex'; o.userData.part = part;
    root.add(o); labels.push(o);
  }

  // ----- rooms -----
  for (const r of rooms) {
    if (r.kind === 'street') continue;
    const line = spec.lines[r.line] || {};
    const z = r.z ?? Math.max(r.ramp.z0, r.ramp.z1);
    const part = new Part(r.id, infoFrom(r.name, [r.note, stairText(r), r.kind === 'street' ? '' : r.ramp ? `From ${-Math.max(r.ramp.z0, r.ramp.z1)} to ${-Math.min(r.ramp.z0, r.ramp.z1)} ft below street` : `Floor ${-r.z} ft below street`].filter(Boolean).join('. ') + '.', r.src));
    if (r.ramp) stairs(part, r, r.kind === 'escalator' ? P.steelDark : P.concrete);
    else {
      const depth = r.kind === 'platform' ? (r.z - ((shellOf(r)?.floor ?? r.z - 4.5))) : 1.5;
      const f = part.mesh(slab(r.rect, r.holes, r.z, depth, TEX.floor, P.concrete), 'ink', 30);
      f.userData.room = r.id; floors.push(f);
      if (r.kind === 'platform') platformDetails(part, r, line, npcs, shellOf(r));
      if (r.shell) wallMeshes.push(...buildWalls(part, r.rect, r.z, r.z + (r.ceil || 10), line.finish || 'fulton-center', 0, rooms, r));
      if (r.kind !== 'platform' && r.rect[2] - r.rect[0] > 60) for (let i = 0; i < 2; i++) npcs.push(person(part, r.rect[0] + 20 + i * 45, (r.rect[1] + r.rect[3]) / 2 + (i ? 4 : -3), r.z, { seed: r.id.length + i, rot: i * 2 }));
    }
    part.finish(); root.add(part.group); parts.rooms.set(r.id, part);
    const o = lab(`${r.name}<small>${r.ramp ? 'stairs' : `${r.z} ft`}</small>`, 'room');
    const cz = r.z ?? (r.ramp.z0 + r.ramp.z1) / 2;
    o.position.copy(V((r.rect[0] + r.rect[2]) / 2, (r.rect[1] + r.rect[3]) / 2, cz + 7)); o.userData.scale = 'room'; o.userData.part = part;
    if (r.kind !== 'stair' && r.kind !== 'escalator' || r.entrance !== undefined) { root.add(o); labels.push(o); }
  }

  // ----- street lid with entrance openings -----
  {
    const street = rooms.find(r => r.kind === 'street');
    const lid = new Part('street', infoFrom('Street level', 'Streets drawn from the local grid; entrances from MTA data.', street.src));
    const f = lid.mesh(slab(street.rect, street.holes, STREET_Z, 2, P.sidewalk, P.concrete), 'ink', 30);
    f.userData.room = 'street'; floors.push(f);
    for (const st of spec.streets) {
      const [u0, v0, u1, v1] = st.rect;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(u1 - u0, v1 - v0), flat('#b3ada2'));
      m.rotation.x = -Math.PI / 2; m.position.copy(V((u0 + u1) / 2, (v0 + v1) / 2, STREET_Z + 0.03)); m.renderOrder = 1;
      m.userData.alpha = 0.9; lid.mesh(m, null);
      const o = lab(st.name, 'street'); const vert = v1 - v0 > u1 - u0;
      o.position.copy(V(vert ? (u0 + u1) / 2 : -150, vert ? 380 : (v0 + v1) / 2, 0.5)); o.userData.scale = 'street'; o.userData.part = lid;
      root.add(o); labels.push(o);
    }
    // curbs, clipped at crossings
    for (const st of spec.streets) {
      const [u0, v0, u1, v1] = st.rect, vert = v1 - v0 > u1 - u0;
      for (const c of vert ? [u0, u1] : [v0, v1]) {
        let cuts = spec.streets.filter(o => o !== st).map(o => vert ? (c > o.rect[0] && c < o.rect[2] ? [o.rect[1], o.rect[3]] : null) : (c > o.rect[1] && c < o.rect[3] ? [o.rect[0], o.rect[2]] : null)).filter(Boolean).sort((a, b) => a[0] - b[0]);
        let s = vert ? v0 : u0; const e = vert ? v1 : u1;
        for (const [a, b] of [...cuts, [e, e]]) { if (a > s) lid.seg(vert ? V(c, s, STREET_Z + 0.06) : V(s, c, STREET_Z + 0.06), vert ? V(c, Math.min(a, e), STREET_Z + 0.06) : V(Math.min(a, e), c, STREET_Z + 0.06), 'thin'); s = Math.max(s, b); }
      }
    }
    lid.finish(); root.add(lid.group); parts.lid = lid;
  }

  // ----- entrances (MTA points) -----
  {
    const ent = new Part('entrances', null);
    for (const e of spec.entrances) {
      const info = infoFrom(`Entrance: ${e.type}`, `MTA entrance point at ${e.lat.toFixed(5)}, ${e.lon.toFixed(5)}.${e.room ? ' Walkable in this drawing.' : ' Not yet connected in this drawing.'}`, e.src);
      const g = new THREE.Group(); g.position.copy(V(e.u, e.v, STREET_Z));
      if (e.type === 'Stair') {
        for (const d of [-1.6, 1.6]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 8, 8), flat(P.tealDark)); post.position.set(d, 4, 0); post.userData.info = info; g.add(post);
          const ball = new THREE.Mesh(new THREE.SphereGeometry(0.9, 14, 10), flat(P.globe)); ball.position.set(d, 8.6, 0); ball.userData.info = info; g.add(ball);
        }
      } else if (e.type === 'Station House') {
        // glass pavilion: thin roof slab over a glazed box
        for (const [w, h, d, y, c] of [[7, 8, 7, 4, '#cfdde4'], [8.4, 0.5, 8.4, 8.25, P.steel]]) {
          const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), flat(c)); b.position.y = y; b.userData.info = info; g.add(b);
          const l = new LineSegments2(new LineSegmentsGeometry().fromEdgesGeometry(new THREE.EdgesGeometry(b.geometry)), ent.thin); l.computeLineDistances(); b.add(l);
        }
      } else {
        // entrance inside a building: one post and globe at the door
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 7, 8), flat(P.tealDark)); post.position.y = 3.5; post.userData.info = info; g.add(post);
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.7, 14, 10), flat(P.globe)); ball.position.y = 7.4; ball.userData.info = info; g.add(ball);
      }
      ent.group.add(g);
    }
    ent.finish(); root.add(ent.group); parts.entrances = ent;
  }

  // the player: yellow raincoat
  const youPart = new Part('you', { t: 'You', cls: 'artistic', s: 'Walk with WASD or click a floor.', refs: [] });
  const you = person(youPart, 0, 0, 0, { shirt: T.yellow, pants: '#2b2d42', hood: true }); youPart.finish(); root.add(youPart.group);

  root.traverse(o => { if (o.isMesh) o.layers.enable(1); });
  return { root, parts, floors, walls: wallMeshes, labels, npcs, you, youPart, V };
}

function platformDetails(part, r, line, npcs, shell) {
  const [u0, v0, u1, v1] = r.rect, along = v1 - v0 > u1 - u0, z = r.z;
  const top = shell ? shell.ceil : z + 12;
  const colColor = line.finish === 'lex-1905' ? P.teal : line.finish === 'ind-1933' ? '#5a5f86' : line.finish === 'nassau-1931' ? '#7a4a33' : line.finish === 'irt-park-place' ? '#2a4f86' : line.finish === 'ind-chambers' ? '#5b4a8a' : '#8d6f62';
  const inHole = (u, v) => r.holes.some(h => u > h[0] - 1 && u < h[2] + 1 && v > h[1] - 1 && v < h[3] + 1);
  for (const e of r.edge || []) {
    const yellow = (a0, a1, b0, b1) => part.box(a0, a1, b0, b1, z, z + 0.06, P.edge, null);
    if (e === 'u0') yellow(u0, u0 + 2, v0, v1); if (e === 'u1') yellow(u1 - 2, u1, v0, v1);
    if (e === 'v0') yellow(u0, u1, v0, v0 + 2); if (e === 'v1') yellow(u0, u1, v1 - 2, v1);
    for (let s = (along ? v0 : u0) + 7.5; s < (along ? v1 : u1); s += 15) {
      const c = { u0: u0 + 3, u1: u1 - 3, v0: v0 + 3, v1: v1 - 3 }[e];
      const [cu, cv] = along ? [c, s] : [s, c];
      if (inHole(cu, cv)) continue;
      part.box(cu - 0.35, cu + 0.35, cv - 0.35, cv + 0.35, z, top, colColor, 'thin');
    }
  }
  // benches, cans, people (artistic)
  const L = along ? v1 - v0 : u1 - u0, mid = along ? (u0 + u1) / 2 : (v0 + v1) / 2;
  let seed = r.id.charCodeAt(0) + r.id.length;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < Math.floor(L / 120); k++) {
    const s = (along ? v0 : u0) + 40 + k * 120;
    const [bu, bv] = along ? [mid, s] : [s, mid];
    if (inHole(bu, bv)) continue;
    along ? part.box(bu - 0.8, bu + 0.8, bv - 4, bv + 4, z, z + 1.8, P.wood, 'thin') : part.box(bu - 4, bu + 4, bv - 0.8, bv + 0.8, z, z + 1.8, P.wood, 'thin');
    part.box(bu + (along ? 0 : 6) - 0.9, bu + (along ? 0 : 6) + 0.9, bv + (along ? 6 : 0) - 0.9, bv + (along ? 6 : 0) + 0.9, z, z + 3, P.can, 'thin');
  }
  part.group.children.forEach(o => { if (o.isMesh) o.userData.cls = 'artistic'; });
  for (let k = 0; k < Math.max(2, Math.floor(L / 90)); k++) {
    const s = (along ? v0 : u0) + 20 + rnd() * (L - 40);
    const c = mid + (rnd() - 0.5) * ((along ? u1 - u0 : v1 - v0) - 5);
    const [pu, pv] = along ? [c, s] : [s, c];
    if (inHole(pu, pv)) continue;
    npcs.push(person(part, pu, pv, z, { seed: Math.floor(rnd() * 97), rot: rnd() * 6 }));
  }
}
