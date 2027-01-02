// Draws a station-complex spec (ADR 0004). Frame: spec (u, v, z) -> three local (u, z, -v).
// Each room, shell and train is a Part: its own group and materials, so fog, the provenance layer and
// level cutaways can restyle it independently.
import * as THREE from 'three';
import { T } from '../theme.js';
import { esc } from '../core/html.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { P, TEX, lineMat, floorTex } from '../ink.js';
import { consistOn } from '../trains.js';
import { feedOf, runTrain } from './run.js';
import { banks } from './bank.js';
import { weigh } from './section.js';
import { tunnelOf, TUNNEL, inBox, between, earthMarks } from './tunnels.js';
import { along } from './approach.js';
import { bent, unbend, along as measure } from '../core/bend.js';
import { middleOf, own, boundsOf, turnedOut, runOf, ringOf, inside, inRing, cornersOf, sidesOf, area, areaOf, rowAt } from '../core/shape.js';
import { typeOf, typeInfo, typed } from './types.js';
import { columnGrid, fareInBay, approach, stepFree, behindOf, queueOf, footOf, inBays, overlap, clearShift, clearOf, furnish, hang, roomColumns, doorsOf, feetOf, doorSide, beforeDoors, landsOf, STEP_OFF, WAIT, STAND, WIDE, RUN, BESIDE, APART } from './place.js';
import { footZ, cutShort, stairPlan, railsOf, reaches, STAIR_HEAD } from './stairs.js';
import { finishTexture, BAY } from './finishes.js';
import { pixelPerson, redress, TRUE_FT } from '../people/sprites.js';
import { lookFor, dress, YOU } from '../people/cast.js';
import { columnSign, elevator, inclinedElevator, shaftCore, shaftTop, entranceMarker, lodge, fareArray, wallPanel, MARINE_GRILL } from '../kit/fittings.js';
import { amenity } from '../kit/amenities.js';
import { wallArt, picture } from '../kit/wallart.js';
import { entrance, nameFace, openingOf, shellOver } from '../kit/entrance.js';
const ART = { 'marine-grill': MARINE_GRILL };
import { columns, columnDepth, track, invert, cars, bulletTex, platformEdge, tunnelBox, bench, bin, ramp, stair as kitStair, escalator as kitEscalator, guard, threeSides } from '../kit/parts.js';

// three-tone faces and the spec frame from the kit (kit/geom.js)
import { SEAT, FLOOR_T, SHADE, V, bar, boxGeo, fine, solid, shaded, toned } from '../kit/geom.js';
import { ditherFade } from '../render/dither.js';
import { wash, layerAlpha, kindOf } from '../render/wash.js';
import { ftIn, levelShort, levelLong, levelList } from '../data/level.js';
const shadeOf = n => n.x > 0.5 ? SHADE[0] : n.x < -0.5 ? SHADE[1] : n.y > 0.5 ? SHADE[2] : n.y < -0.5 ? SHADE[3] : n.z > 0.5 ? SHADE[4] : SHADE[5];
const tmpC = new THREE.Color();

// Level of detail for ink: as you zoom out, detail lines fade and edges thin, so the axon stays light
// instead of piling into black. Dashes keep one size on screen at any zoom, short and fine: a ghost is a whisper of a pencil.
export const PARTS = [];
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// hover: the part under the pointer re-inks in the accent so you can see what a click will pick
const HOT = new THREE.Color(T.accent), INK = new THREE.Color(P.ink);
let hot = null;
// outlines come from the screen-space pass (render/outline.js); a part's own mesh edges draw only when it is hot,
// selected, a ghost (no fill) or dashed
export function setHot(part) {
  if (hot === part) return;
  if (hot) hot.ink.color.copy(hot.selected ? HOT : INK);
  hot = part; if (hot) hot.ink.color.copy(HOT);
}
// kit meshes carry userData.lod: the px-per-ft at which they are fully drawn (small parts never shrink to specks);
// below it they dither out over LOD_BAND. A train (`car`) swaps whole for its map symbol (`lodMax`), and a railing for a plain screen, at one zoom: two drawings
// of one thing never dissolve into each other
let PX = 2;
const DASH = [2.4, 2.2], GHOST = 0.6; // css px: a dash and its gap; the weight of a ghost's line
const LOD_BAND = 0.7;
const lodFade = ({ userData: { lod, lodMax, out, car } }) => {
  if (out) return 0;
  if (car) return lod ? +(PX >= lod) : +(PX <= lodMax);
  return lod ? smooth(lod * LOD_BAND, lod, PX) : lodMax ? 1 - smooth(lodMax * LOD_BAND, lodMax, PX) : 1;
};
// its fade uniform, its own and its poché twin's materials dithered by it (complex.js); outlines join once fully drawn
function fadeOf(o) {
  if (!o.userData.fade) { o.userData.fade = { value: 1 }; o.traverse(m => { if (m.isMesh && !m.isLineSegments2) for (const mt of [].concat(m.material)) ditherFade(mt, o.userData.fade); }); }
  return o.userData.fade;
}
// drawn at this zoom and in this style; `off`: the wall it hangs on is cut low (complex.js walls)
export const shown = o => !o.userData.off && o.userData.styled !== false && lodFade(o) > 0.01;
export function inkLOD(pxPerFt, view) {
  PX = pxPerFt;
  const kInk = 0.6 + 0.4 * smooth(0.4, 3, pxPerFt), thinA = smooth(0.7, 2.6, pxPerFt);
  const ftPerPx = 1 / pxPerFt; weigh(pxPerFt);
  for (const p of PARTS) {
    const ghost = p.style.fill < 0.5;
    p.ink.linewidth = p === hot ? 2 * kInk : ghost ? GHOST : 1.3 * kInk;
    p.ink.visible = p === hot || p.selected || ghost || p.style.dashed; p.thin.linewidth = 0.6 * (0.7 + 0.3 * thinA);
    p.thin.opacity = p.style.line * thinA; p.thin.visible = thinA > 0.02 && !ghost;
    for (const m of [p.ink, p.thin]) if (m.dashed) { m.dashSize = DASH[0] * ftPerPx; m.gapSize = DASH[1] * ftPerPx; }
    for (const o of p.lod) {
      const f = lodFade(o);
      fadeOf(o).value = f;
      o.visible = f > 0.01 && o.userData.styled !== false && !o.userData.off && (o.userData.only ?? view) === view && o.userData.skip !== view;
      o.traverse(m => { if (m.isMesh && !m.isLineSegments2) m.layers[f >= 1 && m.userData.inked ? 'enable' : 'disable'](1); });
    }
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
    this.lod = [];
    PARTS.push(this);
  }
  // axis-aligned box in spec coordinates, merged into one mesh at finish()
  box(u0, u1, v0, v1, z0, z1, color, line = 'ink') {
    const g = new THREE.BoxGeometry(u1 - u0, z1 - z0, v1 - v0);
    g.translate((u0 + u1) / 2, (z0 + z1) / 2, -(v0 + v1) / 2);
    const c = new THREE.Color(color), n = g.attributes.normal, col = new Float32Array(n.count * 3), t = new THREE.Vector3();
    for (let i = 0; i < n.count; i++) { toned(c, shadeOf(t.fromBufferAttribute(n, i)), tmpC); col.set([tmpC.r, tmpC.g, tmpC.b], i * 3); }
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
  // mesh edges of `geo` in the part's ink (drawn only for ghosts, hover and selection under screen-space outlines)
  outline(geo, angle = 30, line = 'ink') {
    const l = new LineSegments2(new LineSegmentsGeometry().fromEdgesGeometry(new THREE.EdgesGeometry(geo, angle)), line === 'ink' ? this.ink : this.thin);
    l.computeLineDistances(); this.group.add(l); return l;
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
    this.group.traverse(o => { o.userData.part = this; }); this.lod = [];
    this.group.traverse(o => { if (o.isMesh && (o.userData.lod || o.userData.lodMax)) this.lod.push(o); });
    // adopt stray line materials (e.g. from people) so styling reaches them
    this.group.traverse(o => { if (o.isLineSegments2 && o.material !== this.ink && o.material !== this.thin) o.material = o.material.linewidth > 0.9 ? this.ink : this.thin; });
    return this;
  }
  // fill/line opacity 0..1, dashed lines for estimates; drops out of the silhouette mask when faint.
  // `truth`: the provenance layer (null, 'all' or the kind picked in its legend) washes each surface by how it is known
  setStyle({ fill = 1, line = 1, dashed = false, truth = null }) {
    const s = this.style;
    if (s.fill === fill && s.line === line && s.dashed === dashed && s.truth === truth) return;
    Object.assign(s, { fill, line, dashed, truth });
    for (const m of [this.ink, this.thin]) { m.opacity = line; if (m.dashed !== dashed) { m.dashed = dashed; m.needsUpdate = true; } }
    this.group.traverse(o => {
      if (!o.isMesh || o.isLineSegments2) return; // lines are Meshes too in three; they follow `line`, above
      const cls = kindOf(o, this), a = fill * layerAlpha(cls, truth) * (o.userData.alpha ?? 1);
      // a ghost keeps its edge lines: the mesh stays in the scene but writes no colour
      const ghost = a <= 0.01 && line > 0.01 && o.children.some(c => c.isLineSegments2);
      for (const mt of [].concat(o.material)) { mt.opacity = a; mt.transparent = true; mt.depthWrite = a > 0.95; mt.colorWrite = !ghost; if (!o.userData.poche) wash(mt, cls, truth); }
      o.userData.styled = a > 0.01 || ghost; o.userData.inked = a > 0.6 && !o.userData.poche && !o.userData.fine; // poché and what is thinner than the pen (kit `fine`) stay out of the outline pass
      const f = o.userData.lod || o.userData.lodMax ? lodFade(o) : 1;
      o.visible = o.userData.styled && !o.userData.off && f > 0.01;
      o.layers[o.userData.inked && f >= 1 ? 'enable' : 'disable'](1);
    });
  }
}

// shade is a brightness or a SHADE entry [brightness, lavender mix]
const tone = (color, shade) => toned(color, Array.isArray(shade) ? shade : [shade, 0]);
export const texMat = (tex, ru, rv, shade = 1, ou = 0) => {
  const t = tex.clone(); t.needsUpdate = true; t.repeat.set(ru, rv); t.offset.x = ou;
  // finishes keep their own colours: half the shade a plain face takes, a light lavender cast
  return new THREE.MeshBasicMaterial({ map: t, color: tone('#ffffff', Array.isArray(shade) ? [Math.sqrt(shade[0]), shade[1] * 0.35] : shade), transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
};
export const flat = (color, shade = 1) => new THREE.MeshBasicMaterial({ color: tone(color, shade), transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });

// a wall face shows only whole bays: where the finish is cut off mid-bay at either end, that part goes to material `blank`,
// the same finish without the station's name, so no name runs off the end of a wall
function wholeBays(g, face, blank, bays, from) {
  const cuts = [Math.ceil(from - 0.02) - from, Math.floor(from + bays + 0.02) - from].map(x => Math.min(1, Math.max(0, x / bays)));
  const { start, count } = g.groups.find(x => x.materialIndex === face), index = [...g.index.array], uv = g.attributes.uv, own = index.slice(start, start + count);
  const [x0, x1] = cuts[1] > cuts[0] ? cuts : [1, 1], names = Object.keys(g.attributes), data = names.map(n => [...g.attributes[n].array]), size = names.map(n => g.attributes[n].itemSize);
  const v = [...new Set(own)], pair = y => [0, 1].map(x => v.find(i => Math.round(uv.getX(i)) === x && Math.round(uv.getY(i)) === y)), rows = [pair(0), pair(1)];
  let n = g.attributes.position.count;
  const put = (row, x) => { if (x < 1e-4) return row[0]; if (x > 1 - 1e-4) return row[1]; names.forEach((_, k) => { for (let j = 0; j < size[k]; j++) data[k].push(data[k][row[0] * size[k] + j] * (1 - x) + data[k][row[1] * size[k] + j] * x); }); return n++; };
  const quad = (a, b) => { const [p, q, r, s] = [put(rows[0], a), put(rows[0], b), put(rows[1], b), put(rows[1], a)]; return [p, q, r, p, r, s]; };
  const rest = g.groups.filter(x => x.materialIndex !== face).map(x => [x.materialIndex, index.slice(x.start, x.start + x.count)]);
  const parts = [...rest, [face, x1 - x0 > 1e-4 ? quad(x0, x1) : []], [blank, [...(x0 > 1e-4 ? quad(0, x0) : []), ...(x1 < 1 - 1e-4 ? quad(x1, 1) : [])]]].filter(([, i]) => i.length);
  names.forEach((a, k) => g.setAttribute(a, new THREE.Float32BufferAttribute(data[k], size[k])));
  g.setIndex(parts.flatMap(([, i]) => i)); g.clearGroups(); let at = 0;
  for (const [m, i] of parts) { g.addGroup(at, i.length, m); at += i.length; }
}

// floor slab with holes, top at z, `depth` thick, textured top
function slab(ring, holes, z, depth, topTex, sideColor) {
  const at = ([u, v]) => new THREE.Vector2(u, v), sh = new THREE.Shape(ring.map(at));
  for (const h of holes) sh.holes.push(new THREE.Path((h.ring || cornersOf(h)).map(at).reverse()));
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false });
  g.rotateX(-Math.PI / 2); g.translate(0, z - depth, 0);
  const top = typeof topTex === 'string' ? flat(topTex) : texMat(topTex.tex, 1 / topTex.cell, 1 / topTex.cell);
  return new THREE.Mesh(g, [top, flat(sideColor, 0.8)]);
}

// a wall's solid `runs` (along `at(s)`, s up to `end`), less where a track goes through it: `half` ft to each side of one
// that comes nearer than a car's half width, at a height a train fills
const CAR = 5, FILLS = [0.5, 11];
function letThrough(ways, runs, at, end, z0, z1) {
  const a = at(0), d = at(1).map((x, i) => x - a[i]);
  for (const { pts, half } of ways) for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i]; if (z0 > Math.max(p[2], q[2]) + FILLS[1] || z1 < Math.min(p[2], q[2]) + FILLS[0]) continue;
    const e = [q[0] - p[0], q[1] - p[1]], l2 = e[0] * e[0] + e[1] * e[1]; if (!l2) continue;
    const along = s => Math.min(1, Math.max(0, ((a[0] + d[0] * s - p[0]) * e[0] + (a[1] + d[1] * s - p[1]) * e[1]) / l2));
    const off = s => { const w = [a[0] + d[0] * s - p[0], a[1] + d[1] * s - p[1]], k = along(s); return Math.hypot(w[0] - e[0] * k, w[1] - e[1] * k); };
    // how far a point of the wall lies from the track falls, then rises: find its least, then where it passes `half` on each side
    let lo = runs[0]?.[0] ?? 0, hi = end; const from = lo;
    while (hi - lo > 0.01) { const m = (hi - lo) / 3; if (off(lo + m) < off(hi - m)) hi -= m; else lo += m; }
    const z = p[2] + (q[2] - p[2]) * along(lo); // its height where it crosses, not its segment's middle
    if (off(lo) > CAR || z0 > z + FILLS[1] || z1 < z + FILLS[0]) continue;
    const edge = (far) => { if (off(far) < half) return far; let x = lo, y = far; while (Math.abs(y - x) > 0.001) { const m = (x + y) / 2; if (off(m) < half) x = m; else y = m; } return x; };
    const [g0, g1] = [edge(from), edge(end)];
    runs = runs.flatMap(([x, y]) => (y <= g0 || x >= g1 ? [[x, y]] : [[x, g0], [g1, y]]));
  }
  return runs.filter(([x, y]) => y - x >= 0.5);
}
// push out the outer face of a wall (`sign` of its cross axis) past the ends of its inner one, for a corner to close on
const tanHalf = (d, e) => Math.max(-3, Math.min(3, Math.tan(Math.atan2(d[0] * e[1] - d[1] * e[0], d[0] * e[0] + d[1] * e[1]) / 2)));
function mitre(g, run, sign, lo, hi) {
  if (!lo && !hi) return;
  const p = g.attributes.position, [r, c] = run === 'x' ? [0, 2] : [2, 0];
  for (let i = 0; i < p.count; i++) if (p.array[i * 3 + c] * sign > 0) p.array[i * 3 + r] += p.array[i * 3 + r] < 0 ? -lo : hi;
}

// the stretches of [a, b] where a wall is `shut`, each ending exactly where the opening beside it starts
function shutRuns(shut, a, b) {
  const n = Math.max(1, Math.ceil(b - a)), at = i => a + (b - a) * (i + 0.5) / n, runs = []; let start = shut(at(0)) ? a : null;
  for (let i = 1; i < n; i++) {
    if (shut(at(i)) === (start !== null)) continue;
    let [x, y] = [at(i - 1), at(i)]; while (y - x > 0.001) { const m = (x + y) / 2; if (shut(m) === (start !== null)) x = m; else y = m; }
    const k = Math.round((x + y) * 50) / 100; if (start === null) start = k; else { runs.push([start, k]); start = null; }
  }
  if (start !== null) runs.push([start, b]);
  return runs;
}

// walls around a rect, cut where a walkable room continues outside (doorways), finish {id, tile} on the inside
// `ways` [{ pts: [[u, v, z]...], half }]: tracks; a wall opens where one runs through it. Walls that meet at a corner are mitred, so they close it
// `dressed` (side) => [from, to]: the finish covers the platform's length only; past it the wall is the tunnel's bare concrete
// `bay` {axis, origin}: walls along that axis start their finish BAY on the column lines (origin + BAY·k), so
// pilasters meet columns and tablets sit centred between them (LPC LP-1096)
function buildWalls(part, rect, floor, top, finish, platH, rooms, self, cap = P.cap, bay = null, lift = 0, name = '', outer = P.concrete, ways = [], boxes = [], dressed = null) {
  // `lift` raises a box's wall tops a hair so neighbouring boxes' coplanar caps never z-fight into specks
  const [u0, v0, u1, v1] = rect, T = 1.2, H = top - floor + lift, out = [];
  const sides = [
    { key: 'u0', n: [-1, 0], a: v0, b: v1, at: s => [u0 - 0.6, s] },
    { key: 'u1', n: [1, 0], a: v0, b: v1, at: s => [u1 + 0.6, s] },
    { key: 'v0', n: [0, -1], a: u0, b: u1, at: s => [s, v0 - 0.6] },
    { key: 'v1', n: [0, 1], a: u0, b: u1, at: s => [s, v1 + 0.6] },
  ];
  const open = (u, v) => rooms.some(r => r !== self && r.kind !== 'street' && inside(r, u, v) &&
    (r.ramp ? Math.min(Math.max(r.ramp.z0, r.ramp.z1), footZ(r, u, v) + STAIR_HEAD) : r.z) >= floor - 2 && (r.ramp ? Math.min(r.ramp.z0, r.ramp.z1) : r.z) <= top - 2);
  // a hall's outline takes any angle: each side is its own wall, laid along it
  if (self?.poly) {
    const ring = area(self.poly) > 0 ? self.poly : self.poly.slice().reverse();
    const all = sidesOf(ring).map(side => {
      const { a: p, d, n, len: L } = side, at = s => [p[0] + d[0] * s + n[0] * 0.6, p[1] + d[1] * s + n[1] * 0.6], runs = shutRuns(s => !open(...at(s)), 0, L);
      return { ...side, runs: letThrough(ways, runs, at, L, floor, top) };
    });
    for (const [k, { a: p, d, n, len: L, runs }] of all.entries()) {
      const [before, after] = [all.at(k - 1), all[(k + 1) % all.length]];
      for (const [a, b] of runs) {
        const len = b - a, g = new THREE.BoxGeometry(len, H, T); g.translate(0, H / 2, 0);
        mitre(g, 'x', 1, a < 0.01 && before.runs.at(-1)?.[1] > before.len - 0.01 ? T * tanHalf(before.d, d) : 0, b > L - 0.01 && after.runs[0]?.[0] < 0.01 ? T * tanHalf(d, after.d) : 0);
        const mats = [0, 1, 2, 3, 4, 5].map(i => i === 5 ? texMat(finishTexture(finish.id, finish.tile, H, platH, name, finish.paint), len / BAY, 1, SHADE[Math.abs(d[0]) > 0.7 ? 5 : 0]) : flat(outer, SHADE[i]));
        mats[2] = flat(cap);
        if (name) { mats.push(texMat(finishTexture(finish.id, finish.tile, H, platH, '', finish.paint), len / BAY, 1, SHADE[Math.abs(d[0]) > 0.7 ? 5 : 0])); wholeBays(g, 5, 6, len / BAY, 0); }
        const m = new THREE.Mesh(g, mats), k = (a + b) / 2;
        m.position.copy(V(p[0] + d[0] * k + n[0] * T / 2, p[1] + d[1] * k + n[1] * T / 2, floor)); m.rotation.y = Math.atan2(d[1], d[0]);
        const sq = Math.abs(d[0]) > 0.999 ? 'u' : Math.abs(d[1]) > 0.999 ? 'v' : null, i = sq === 'u' ? 0 : 1, e = [p[i] + d[i] * a, p[i] + d[i] * b];
        // fittings stand along the walls square to the track
        m.userData.wall = { n, H, cap: mats[2].color.clone(), run: sq && { axis: sq, n: -Math.round(n[1 - i]), at: p[1 - i], a: Math.min(...e), b: Math.max(...e) } };
        part.mesh(m, 'ink', 20); out.push(m);
      }
    }
    return out;
  }
  for (const sd of sides) {
    const runs = shutRuns(s => !open(...sd.at(s)), sd.a, sd.b);
    sd.runs = letThrough(ways, runs, sd.at, sd.b, floor, top);
    const on = dressed?.(sd.key); if (on) sd.runs = sd.runs.flatMap(([a, b]) => { const cuts = [a, ...on.filter(x => x > a + 1 && x < b - 1), b]; return cuts.slice(1).map((x, i) => Object.assign([cuts[i], x], { bare: (cuts[i] + x) / 2 < on[0] || (cuts[i] + x) / 2 > on[1] })); });
  }
  const side = Object.fromEntries(sides.map(sd => [sd.key, sd]));
  // a passage on to another station is cut where it leaves the drawing: no wall shuts it there, as if it led nowhere
  if (self?.transfer) for (const sd of sides) if (sd.runs.length && !side[`${sd.key[0]}${1 - sd.key[1]}`].runs.length) sd.runs = [];
  // where a side is open to a neighbour (`boxes` {rect, z0, z1}) whose own wall runs on past this corner, the wall stops at that one's outer face
  // (which may stand a little inside this room's edge): ft it gives up there
  const DEEP = 4, butts = (key, sd) => {
    const i = { u0: 0, v0: 1, u1: 2, v1: 3 }, k = i[key], o = i[sd.key], far = sd.key[1] === '1', out = rect[o];
    const into = q => (key[1] === '1' ? rect[k] - q[(k + 2) % 4] : q[(k + 2) % 4] - rect[k]); // how far this room runs into it
    const by = boxes.filter(({ rect: q, z0, z1 }) => q !== rect && into(q) > -0.05 && into(q) < DEEP && (far ? q[o] > out + 0.05 && q[o - 2] < out : q[o] < out - 0.05 && q[o + 2] > out) && z0 < floor + 1 && z1 > top - 1.5).map(({ rect: q }) => into(q));
    return by.length ? T + Math.max(...by) : 0;
  };
  for (const sd of sides) {
    for (const run of sd.runs) {
      let [a, b] = run; const [near, past] = sd.key[0] === 'v' ? ['u0', 'u1'] : ['v0', 'v1'];
      if (a < sd.a + 0.01) a += butts(near, sd); if (b > sd.b - 0.01) b -= butts(past, sd); if (b - a < 0.05) continue;
      const len = b - a, horiz = sd.key[0] === 'v', far = sd.key[1] === '1';
      const g = new THREE.BoxGeometry(horiz ? len : T, H, horiz ? T : len);
      g.translate(0, H / 2, 0);
      const flush = key => { const k = { u0: 0, v0: 1, u1: 2, v1: 3 }[key], o = { u0: 0, v0: 1, u1: 2, v1: 3 }[sd.key]; return boxes.some(({ rect: q, z0, z1 }) => q !== rect && Math.abs(q[o] - rect[o]) < 0.05 && Math.abs(q[(k + 2) % 4] - rect[k]) < 0.05 && z0 < floor + 1 && z1 > floor + 1); }; // a neighbour's wall in line with this one already closes the corner
      const meets = (key, end) => !flush(key) && side[key].runs.some(r => (far ? r[1] > side[key].b - 0.01 : r[0] < side[key].a + 0.01) && end) ? T : 0;
      const [lo, hi] = [meets(horiz ? 'u0' : 'v0', a < sd.a + 0.01), meets(horiz ? 'u1' : 'v1', b > sd.b - 0.01)];
      if (horiz) mitre(g, 'x', far ? -1 : 1, lo, hi); else mitre(g, 'z', far ? 1 : -1, hi, lo); // three's z runs against v
      const inner = { u0: 0, u1: 1, v0: 5, v1: 4 }[sd.key];
      // face uv runs from s0 in direction d (BoxGeometry winding): u0 and v1 faces from a upward, u1 and v0 from b downward
      const d = sd.key === 'u0' || sd.key === 'v1' ? 1 : -1, s0 = d > 0 ? a : b;
      const ou = bay && bay.axis === (horiz ? 'u' : 'v') ? (((-d * (bay.origin - s0) / BAY) % 1) + 1) % 1 : 0;
      const mats = [0, 1, 2, 3, 4, 5].map(i => i === inner && !run.bare ? texMat(finishTexture(finish.id, finish.tile, H, platH, name, finish.paint), len / BAY, 1, SHADE[i], ou) : flat(i === inner ? P.concrete : outer, SHADE[i]));
      mats[2] = flat(cap);
      for (const [on, i] of [[run[0] > sd.a + 0.01, horiz ? 1 : 4], [run[1] < sd.b - 0.01, horiz ? 0 : 5]]) if (on) mats[i] = flat(P.concrete, SHADE[i]); // the side of a way through is wall, not the outside of the box
      if (name && !run.bare) { mats.push(texMat(finishTexture(finish.id, finish.tile, H, platH, '', finish.paint), len / BAY, 1, SHADE[inner], ou)); wholeBays(g, inner, 6, len / BAY, ou); }
      const m = new THREE.Mesh(g, mats);
      const cu = horiz ? (a + b) / 2 : sd.key === 'u0' ? u0 - T / 2 : u1 + T / 2;
      const cv = horiz ? (sd.key === 'v0' ? v0 - T / 2 : v1 + T / 2) : (a + b) / 2;
      m.position.copy(V(cu, cv, floor));
      m.userData.wall = { n: sd.n, H, finish: finish.id, cap: mats[2].color.clone(), bay: [s0 - d * ou * BAY, BAY], ...(run.bare && { bare: true }) }; // `bay`: where one of its bays begins, a name in the middle of each
      part.mesh(m, 'ink', 20);
      out.push(m);
    }
  }
  return out;
}

// an MTA equipment record, as panel text
function recordText(e) {
  if (!e) return '';
  return `${e.code} (MTA record): ${e.note}${e.rise ? `. Rise ${ftIn(e.rise)}` : ''}${e.steps ? `, ${e.steps} steps` : ''}${e.width ? `, ${e.width} wide` : ''}`;
}
function stairText(r, { riser_in, tread_in }) {
  const [u0, v0, u1, v1] = runOf(r), plan = stairPlan(r.ramp.z1 - r.ramp.z0, r.ramp.axis === 'u' ? u1 - u0 : v1 - v0);
  return `${plan.risers} risers of ${riser_in} in and ${tread_in} in treads in ${plan.flights} flight${plan.flights > 1 ? 's' : ''}${plan.fit < 0.97 ? ', squeezed to fit the drawn run' : ''}.`;
}
// a fitting standing on a floor, `h` ft tall: the level cut shows it whole while its floor is below the cut, never a
// sliced stub (complex.js applyClip)
const whole = (mesh, h) => { mesh.userData.clipLift = h; return mesh; };
const TRUSS = 5; // ft: more than a flight reaches below its foot; one that starts over the cut goes whole, underside and all
// the high (arrival) end of a ramp: 'u0' | 'u1' | 'v0' | 'v1'
const highEnd = r => r.ramp.axis + (r.ramp.z1 > r.ramp.z0 ? '1' : '0');
// a mesh built square on a stair's run, turned with it
function turnWith(r, mesh) {
  if (!r.turn) return mesh;
  const [a, b, c, d] = r.run, u = (a + c) / 2, v = (b + d) / 2, g = mesh.isMesh ? mesh.geometry : mesh;
  g.translate(-u, 0, v); g.rotateY(r.turn * Math.PI / 180); g.translate(u, 0, -v); return mesh;
}
const turnedSides = (r, sides) => sides.map(e => e.map(p => turnedOut(r, ...p)));
function stairs(spec, part, room) {
  const r = { ...room, rect: runOf(room) }; // drawn square, then turned
  const isEsc = r.kind === 'escalator', st = typeOf(spec, ...r.type);
  if (r.kind === 'ramp') {
    const lift = st.dims.cab_l, k = lift ? inclinedElevator(r, st.dims, { ...st.colors, bed: st.color }, spec.rooms.filter(x => x.type?.[1] === r.type[1]).findIndex(x => x.id === r.id) % 2 === 1, spec.picture?.eye && lowSides(spec, r)) : ramp(r, st.dims, st.color); // two side by side wait at opposite ends
    typed(part.mesh(k.mesh, lift ? 'ink' : null, 30), st, lift ? `${r.record?.code || ''} ${r.record?.note || ''} (MTA record).` : '').userData.lightless = !!(lift && spec.picture); return; // a picture's sun would lay its frame across the landing like a loose rail
  }
  const k = isEsc ? kitEscalator(r, st.dims, st.color, st.line_color) : kitStair(r, st, railsOf(spec, st));
  Object.assign(part.mesh(turnWith(r, k.mesh), null).userData, { lod: 0.5, flight: true, base: Math.min(r.ramp.z0, r.ramp.z1), under: TRUSS, stub: !isEsc && !r.turn && (h => stubOf(r, st, k.plan, h)) }); part.outline(k.body === k.mesh.geometry ? k.body : turnWith(r, k.body));
  // a rail stands rail_h over its tread: shown wherever its tread is, cut where its tread is cut
  // one on a wall goes with it: seen from above the walls are left off, and it would hang in the air
  for (const [side, rails] of Object.entries(k.rails || {})) { const h = typeOf(spec, 'handrail', st.rails[side]); Object.assign(whole(typed(part.mesh(turnWith(r, rails), null), h, stairText(r, st.dims)), (h.dims.screen_h || h.dims.h) + 0.2).userData, { lod: side === 'centre' ? CENTRE_PX : RAIL_PX, flight: true, climb: climbOf(r, k.plan), skip: h.fixed === 'wall' ? 'axon' : undefined }); }
  if (r.around) sidewalk(spec, part, r);
}
// a flight's foot and head on its middle line, and how much of the way up is left under a level cut at `z`: a rail ends where its treads do
function climbOf(r, plan) {
  const [u0, v0, u1, v1] = r.rect, { axis, z0, z1 } = r.ramp, u = (u0 + u1) / 2, v = (v0 + v1) / 2, ends = (axis === 'u' ? [[u0, v], [u1, v]] : [[u, v0], [u, v1]]).map(p => turnedOut(r, ...p));
  const [low, high] = z1 > z0 ? ends : ends.reverse(), foot = Math.min(z0, z1), len = axis === 'u' ? u1 - u0 : v1 - v0;
  return { low: V(...low, foot), high: V(...high, Math.max(z0, z1)), left: z => cutShort(plan, Math.abs(z1 - z0), len, z - foot) };
}
// the first steps of a flight cut short `h` ft over its foot, for a picture it would stand in front of: solid under each step, square at the cut
function stubOf(r, { tread, strip, dims: { waist } }, plan, h) {
  const [u0, v0, u1, v1] = r.rect, { axis, z0, z1 } = r.ramp, along = axis === 'u', len = along ? u1 - u0 : v1 - v0, rise = Math.abs(z1 - z0) / plan.risers, up = z1 > z0, foot = Math.min(z0, z1), S = s => (along ? u0 : v0) + (up ? s : len - s);
  const box = (a, b, lo, hi, color) => { const [p, q] = [S(a), S(b)].sort((x, y) => x - y); return [along ? boxGeo(p, q, v0, v1, lo, hi) : boxGeo(u0, u1, p, q, lo, hi), color]; };
  const steps = plan.steps.filter(s => !s.landing && s.k * rise <= h), end = steps.at(-1).b;
  return solid([box(0, steps[0].a, foot - waist, foot - 0.02, tread), ...steps.map(s => box(s.a, s.b, foot - waist, foot + s.k * rise, tread)), ...(strip ? [box(steps[0].a, steps[0].b, foot + rise, foot + rise + 0.03, strip)] : []), box(end, end + 0.05, foot - waist, foot + steps.at(-1).k * rise, '#ffffff')]);
}
// the railing round a stair's opening in the floor over it: the stair's own pickets, else those of a platform stair
function guardRound(spec, part, st, sides, z) {
  const own = spec.types[st.type[0]][st.type[1]].rails, t = [own?.side, typeOf(spec, 'stair', 'internal_stair').rails.side].map(id => spec.types.handrail[id]).find(h => h?.dims.picket), H = t.dims.screen_h;
  Object.assign(whole(typed(part.mesh(guard(sides, z, H, t.color, t.dims.picket), null), t, 'Railing around the opening in the floor.'), H).userData, { lod: RAIL_PX, flight: true });
}
// for a picture with the street lifted off, where a flight must still arrive somewhere: a cut block of the ground round the
// stairs and elevators that come up together, sidewalk on soil
const PIECE = { round: 3.5, foot: 2, apart: 6, lie: 10, walk: 0.8, soil: 1.4, lobby: 5, door: 10, sill: 6.5, low: 1.5, wall: 0.8, turn: 7, near: 45, walk_w: 11, out: 12, curb: 0.5, road: 7, band: [1, 2], lap: 2.5, over: 20 }; // ft (`over`: how far under the street a hall is still hidden by what stands there): ground kept round an opening; how near two blocks join, and how many degrees apart they may lie; thicknesses; in a building, the floor before its door, the door, its walls, and where they are cut toward the viewer; ground before an elevator's doors, for a wheelchair to turn; how near an elevator and a way in to one hall share a sidewalk, its width, how far it runs out past the door, its curb and the roadway beyond; the tile band on a shaft's wall, below the ground; how far that sidewalk laps the corner of the hall under it
const CLEAR = { foot: 12, beside: 5, gate: 3.2 }; // ft: off a flight's foot and either side of a fare line, to each side of the flight, and a gate's width, that a picture keeps clear of columns (artistic)
// of an elevator on a slope, the walls a picture cuts low: the one toward the eye, and the other where the next elevator runs behind it
const lowSides = (spec, r) => { const c = r.ramp.axis === 'u' ? 1 : 0, near = +(spec.picture.eye[c] > 0), next = spec.rooms.some(x => x !== r && x.type?.[1] === r.type[1] && Math.abs(near ? x.rect[c + 2] - r.rect[c] : x.rect[c] - r.rect[c + 2]) < BESIDE_FT); return [0, 1].map(i => (i === near || next ? PIECE.low : null)); };
// the columns a picture shows of a floor: none off the foot of a flight or before a row of gates
const offWay = (spec, rooms, r, pts) => { if (!spec.picture) return pts; const over = [...landsOf(rooms, r.z, CLEAR.foot, CLEAR.beside), ...rooms.filter(q => Math.abs(q.z - r.z) < 0.1).flatMap(q => (q.fare || []).filter(f => !f.line).map(f => { const to = f.from + f.devices.reduce((n, [, k]) => n + k, 0) * CLEAR.gate; return f.axis === 'u' ? [f.from, f.at - CLEAR.foot, to, f.at + CLEAR.foot] : [f.at - CLEAR.foot, f.from, f.at + CLEAR.foot, to]; }))]; return pts.filter(([u, v]) => !over.some(q => overlap([u, v, u, v], q, 0))); };
const INDOORS = 'in_building'; // the type of what stands round a stair the MTA files as an easement
function groundPieces(spec, rooms, lifts) {
  // an escalator has no railing on record: its opening ends at the headroom the station's street stairs keep
  const room = r => (r.around ? typeOf(spec, 'entrance', r.around) : r.kind === 'escalator' && Math.max(r.ramp.z0, r.ramp.z1) === STREET_Z && Object.values(spec.types.entrance || {}).find(t => t.dims?.headroom))?.dims;
  const out = [...lifts.map(l => ({ ...l, door: l.side })), ...rooms.filter(r => r.ramp && room(r)).map(r => ({ first: r, hole: openingOf(runOf(r), r.ramp, room(r)) }))].map(({ first, lift, hole, door }) => ({ first, lift, w: first.around === INDOORS ? PIECE.lobby : PIECE.round, hole, door })).map(({ first, lift, w, hole, door }) => ({ first, lift, w, doors: lift ? [[(hole[0] + hole[2]) / 2, (hole[1] + hole[3]) / 2, door, (hole[2] - hole[0]) / 2]] : [], ways: [first], holes: [hole], rect: ['u0', 'v0', 'u1', 'v1'].map((k, i) => hole[i] + (i < 2 ? -1 : 1) * (k === door ? PIECE.turn : w)) }));
  for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
    // two that lie the same way, give or take, are one: the second laid in the first one's own run
    const [a, b] = [out[i], out[j]], lie = Math.abs((a.first.turn || 0) - (b.first.turn || 0)) % 90, laid = h => { if (!a.first.turn && !b.first.turn && !h.ring) return h; const ring = (h.ring || cornersOf(h)).map(q => own(a.first, ...turnedOut(b.first, ...q))); return Object.assign(boundsOf(ring), { ring }); };
    if (Math.min(lie, 90 - lie) > PIECE.lie || !overlap(a.rect, boundsOf(laid(b.rect).ring || cornersOf(b.rect)), PIECE.apart)) continue;
    const holes = [...a.holes, ...b.holes.map(laid)], w = Math.max(a.w, b.w);
    Object.assign(a, { ...(!a.first.ramp && b.first.ramp && !b.first.turn && { first: b.first }), lift: a.lift && b.lift, holes, w, ways: [...a.ways, ...b.ways], doors: [...a.doors, ...b.doors], // a stair leads: its rails, its curb and who walks there go by it
      rect: [Math.min(...holes.map(h => h[0])) - w, Math.min(...holes.map(h => h[1])) - w, Math.max(...holes.map(h => h[2])) + w, Math.max(...holes.map(h => h[3])) + w] });
    out.splice(j, 1); j = i;
  }
  // what stands over an opening stands on its sidewalk: a glass shell's supports come down well outside the wall round it
  for (const p of out) if (p.first.around && typeOf(spec, 'entrance', p.first.around).look === 'shell') {
    const h = boundsOf(p.holes.flatMap(cornersOf)), end = highEnd(p.first), k = end[0] === 'u' ? 0 : 1, { feet } = shellOver(typeOf(spec, 'entrance', p.first.around).dims, h[3 - k] - h[1 - k], h[k + 2] - h[k]);
    for (const [a, s] of feet) { const q = []; q[k] = end[1] === '1' ? h[k + 2] - s : h[k] + s; q[1 - k] = h[1 - k] + a; p.rect = p.rect.map((x, i) => (i < 2 ? Math.min(x, q[i] - PIECE.foot) : Math.max(x, q[i - 2] + PIECE.foot))); }
  }
  return out;
}
const onlyInPicture = (part, m) => { m.traverse(o => { o.userData.part = part; }); Object.assign(m.userData, { off: true, piece: true, base: STREET_Z }); m.visible = false; };
// openings that share an edge are one: no sliver of ground between two escalators side by side
const joined = holes => holes.reduce((got, h) => {
  const on = !h.ring && got.find(g => !g.ring && [0, 1].some(k => Math.abs(g[k] - h[k]) < 0.1 && Math.abs(g[k + 2] - h[k + 2]) < 0.1 && g[1 - k] <= h[3 - k] + 0.1 && h[1 - k] <= g[3 - k] + 0.1));
  return on ? got.map(g => (g === on ? [0, 1, 2, 3].map(i => Math[i < 2 ? 'min' : 'max'](g[i], h[i])) : g)) : [...got, h];
}, []);
function groundPiece(spec, part, { first, holes, rect, ring, curb }) {
  const { walk, soil } = PIECE, z = STREET_Z - walk, put = m => { turnWith(first, m); onlyInPicture(part, m); m.userData.lightless = true; }; // lifted off with the street, it throws no shade on the walls below
  const edge = ring || cornersOf(rect), open = joined(holes);
  const top = part.mesh(slab(edge, open, STREET_Z, walk, TEX.sidewalk, P.concrete), 'ink', 30); Object.assign(top.userData, { ground: 'walk', edge: edge.map(q => turnedOut(first, ...q)) }); put(top); put(part.mesh(slab(edge, open, z, soil, P.soil, P.soil), 'ink', 30));
  // an opening is lined in concrete down through the ground
  const lip = open.filter(h => !h.ring).flatMap(h => [[h[0], h[0] + 0.15, h[1], h[3]], [h[2] - 0.15, h[2], h[1], h[3]], [h[0], h[2], h[1], h[1] + 0.15], [h[0], h[2], h[3] - 0.15, h[3]]].map(b => [boxGeo(...b, z - soil, STREET_Z - 0.02), P.concrete]));
  if (lip.length) put(part.mesh(solid(lip), null));
  if (curb) {
    const k = curb[2] - curb[0] > curb[3] - curb[1] ? 0 : 1, m = (curb[1 - k] + curb[3 - k]) / 2, dash = []; // a lane line, so the roadway reads as one
    for (let a = curb[k] + 3; a + 6 < curb[k + 2]; a += 12) dash.push([boxGeo(...(k ? [m - 0.25, m + 0.25, a, a + 6] : [a, a + 6, m - 0.25, m + 0.25]), STREET_Z - PIECE.curb, STREET_Z - PIECE.curb + 0.04), P.stripe]);
    const line = part.mesh(turnWith(first, solid(dash)), null); onlyInPicture(part, line); line.userData.lightless = true; line.userData.road = { k, m, from: curb[k], out: curb[1 - k] > rect[1 - k] ? 1 : -1, z: STREET_Z - PIECE.curb + 0.05, color: P.road }; // a composed picture letters its name here (tools/frame.mjs `street`)
    put(part.mesh(slab(cornersOf(curb), [], STREET_Z - PIECE.curb, walk - PIECE.curb, P.road, P.concrete), 'ink', 30)); put(part.mesh(slab(cornersOf(curb), [], z, soil, P.soil, P.soil), 'ink', 30));
  }
}
// the well the flights go down: its railing, the shaft wall behind them from the ground to the hall, which carries the one on the other and leaves no paper to show through, and a stair's own handrails below the ground
function wells(spec, part, { first, holes, ring, wall }, rooms) {
  // an escalator's well is railed on its open sides, but not where a stair's own railing stands beside it
  const rail = spec.types.entrance?.in_building, D = rail?.dims, open = joined(holes);
  if (D && first.ramp && !first.turn) for (const h of open) {
    const on = rooms.filter(r => r.kind === 'escalator' && !r.turn && Math.max(r.ramp.z0, r.ramp.z1) === STREET_Z && !h.ring && inside({ rect: h }, (Math.max(r.rect[0], h[0]) + Math.min(r.rect[2], h[2])) / 2, (r.rect[1] + r.rect[3]) / 2 > h[1] && r.ramp.axis === 'u' ? (r.rect[1] + r.rect[3]) / 2 : (Math.max(r.rect[1], h[1]) + Math.min(r.rect[3], h[3])) / 2)); if (!on.length) continue;
    const g = [h[0] - 0.3, h[1] - 0.3, h[2] + 0.3, h[3] + 0.3], beside = e => { const m = [(e[0][0] + e[1][0]) / 2, (e[0][1] + e[1][1]) / 2]; return open.some(q => q !== h && !q.ring && m[0] > q[0] - 2.5 && m[0] < q[2] + 2.5 && m[1] > q[1] - 2.5 && m[1] < q[3] + 2.5); };
    const sides = threeSides(g, highEnd(on[0])).filter(e => !beside(e)), n = D.post_w / 2, posts = sides.flatMap(([a, b]) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.round(l / D.bay)); return Array.from({ length: m + 1 }, (_, i) => [0, 1].map(k => a[k] + (b[k] - a[k]) * i / m)); });
    const posted = m => { onlyInPicture(part, typed(m, rail)); m.userData.mounted = true; };
    posted(part.mesh(guard(sides, STREET_Z, D.h, rail.colors.steel, D.picket), null));
    posted(part.mesh(solid(posts.map(([u, v]) => [boxGeo(u - n, u + n, v - n, v + n, STREET_Z, STREET_Z + D.h), rail.colors.steel])), 'ink', 30));
  }
  const H = PIECE.walk + PIECE.soil, down = first.turn ? [] : rooms.filter(r => r.ramp && !r.turn && Math.max(r.ramp.z0, r.ramp.z1) === STREET_Z && r.ramp.axis === first.ramp?.axis && holes.some(h => overlap(h, r.rect)));
  for (const c of down.length ? [0, 1] : []) { // behind the flights, whichever side that is
    const k = first.ramp.axis === 'u' ? 0 : 1, at = wall?.side === c ? wall.at : c ? Math.max(...down.map(r => r.rect[3 - k])) + 0.05 : Math.min(...down.map(r => r.rect[1 - k])) - 0.45, far = down.reduce((a, r) => ((c ? r.rect[3 - k] > a.rect[3 - k] : r.rect[1 - k] < a.rect[1 - k]) ? r : a)), { z0, z1 } = far.ramp, [a, b] = [far.rect[k], far.rect[k + 2]], foot = Math.min(z0, z1) - 9, to = wall?.side === c ? wall.to : z0 < z1 ? a + 0.05 : b - 0.05; // a hair short of the hall's wall, or the two faces fight in one plane
    const run = b - a, sink = 6 / Math.abs(z1 - z0) * run, up = z0 > z1 ? a : b, s1 = z0 > z1 ? 1 : -1, low = (z0 > z1 ? b : a) - s1 * sink; // it goes 6 ft under the flight, and on past its foot to the elevator
    const sh = new THREE.Shape([[up, -H], [to, -H], [to, foot], [low, foot], [up, -6]].map(p => new THREE.Vector2(...p))), g = new THREE.ExtrudeGeometry(sh, { depth: 0.4, bevelEnabled: false }), n = [0, 0]; n[1 - k] = c ? 1 : -1;
    if (k) { g.rotateY(Math.PI / 2); g.translate(at, 0, 0); } else g.translate(0, 0, -at - 0.4);
    const m = part.mesh(new THREE.Mesh(g, [texMat(TEX.wallTile.tex, 1 / TEX.wallTile.cell, 1 / TEX.wallTile.cell), flat(P.cap)]), 'ink', 30); onlyInPicture(part, m); Object.assign(m.userData, { lobby: { n } });
    // a row of posters under that wall's band, where it stands clear of the flight, as along a station's escalators (artistic)
    const t = spec.types.wall_art?.one_sheet, ats = [], z = t && -H - PIECE.band[1] - 0.8 - t.dims.h - t.dims.bottom;
    if (t) for (let x = run * 0.6; x < run - t.dims.w / 2 - 1; x += 6) if (Math.max(z0, z1) - x / run * Math.abs(z1 - z0) < z + t.dims.bottom + 1) ats.push({ [k ? 'v' : 'u']: up + s1 * x, [k ? 'u' : 'v']: c ? at : at + 0.4, z, axis: k ? 'v' : 'u', n: c ? -1 : 1, pick: 12 + ats.length });
    if (ats.length) { const m = typed(part.mesh(wallArt(t, ats), 'ink', 30), t); onlyInPicture(part, m); delete m.userData.hung; Object.assign(m.userData, { lobby: { n }, mounted: true }); }
    const trim = spec.lines[first.line]?.paint?.trim; if (!trim) continue; // the line's band runs along its top, as on the hall's walls
    const [p, q] = [Math.min(up, to), Math.max(up, to)], e = c ? [at - 0.06, at] : [at + 0.4, at + 0.46], [z0_, z1_] = [-H - PIECE.band[1], -H - PIECE.band[0]];
    const line = part.mesh(new THREE.Mesh(boxGeo(...(k ? [...e, p, q] : [p, q, ...e]), z0_, z1_), flat(trim)), null); onlyInPicture(part, line); line.userData.lobby = { n };
  }
  // a flight with another behind it has a side of its own, as deep as its opening shows and no lower than the ground at its end
  for (const r of down) for (const c of [0, 1]) {
    const k = r.ramp.axis === 'u' ? 0 : 1, e = r.rect[1 - k + 2 * c], h = holes.find(h => !h.ring && overlap(h, r.rect)); if (!h || r.kind === 'escalator' || !down.some(q => q !== r && (c ? q.rect[1 - k] >= e - 0.1 : q.rect[3 - k] <= e + 0.1))) continue;
    const up = r.ramp.z0 === STREET_Z, a = up ? h[k] : h[k + 2], b = up ? h[k + 2] : h[k], m = a + (b - a) * 0.7, n = [0, 0]; n[1 - k] = c ? 1 : -1;
    const sh = new THREE.Shape([[a, -H], [b, -H], [m, -Math.abs(m - a) / (r.rect[k + 2] - r.rect[k]) * Math.abs(r.ramp.z1 - r.ramp.z0) - 1.5]].map(p => new THREE.Vector2(...p))), g = new THREE.ExtrudeGeometry(sh, { depth: 0.2, bevelEnabled: false }), at = e + (c ? 0.1 : -0.3);
    if (k) { g.rotateY(Math.PI / 2); g.translate(at, 0, 0); } else g.translate(0, 0, -at - 0.2);
    const w = part.mesh(new THREE.Mesh(g, flat(P.concrete, 1)), null); onlyInPicture(part, w); Object.assign(w.userData, { lobby: { n }, lightless: true });
  }
  // the slot between two stairs side by side is solid, a hair under the lower of their treads, or the page shows through it
  for (const r of down) for (const q of down) {
    const k = r.ramp.axis === 'u' ? 0 : 1, a = r.rect[3 - k], b = q.rect[1 - k], lo = Math.max(r.rect[k], q.rect[k]), hi = Math.min(r.rect[k + 2], q.rect[k + 2]); if (r.kind !== 'stair' || q.kind !== 'stair' || b - a < 0.1 || b - a > BESIDE_FT || hi - lo < 4) continue;
    const n = Math.ceil((hi - lo) * 2), top = Array.from({ length: n + 1 }, (_, i) => { const x = lo + 0.05 + (hi - lo - 0.1) * i / n; return [x, Math.min(-H - 0.05, ...[r, q].map(f => footZ(f, ...(k ? [f.rect[0] + 1, x] : [x, f.rect[1] + 1])) - 0.1))]; });
    const sh = new THREE.Shape([...top, ...[...top].reverse().map(([x, z]) => [x, z - 1.2])].map(p => new THREE.Vector2(...p))), g = new THREE.ExtrudeGeometry(sh, { depth: b - a, bevelEnabled: false });
    if (k) { g.rotateY(Math.PI / 2); g.translate(a, 0, 0); } else g.translate(0, 0, -b);
    const m = part.mesh(new THREE.Mesh(g, flat(P.concrete, 1)), null); onlyInPicture(part, m); m.userData.lightless = true;
  }
  // its handrails: the plain steel of a stair indoors, or where the station has none the pickets of its own platform stairs
  const own = spec.types.handrail?.picket_black, hand = rail ? { t: rail, h: D.h, picket: D.picket, color: rail.colors.steel } : own && { t: own, h: own.dims.screen_h, picket: own.dims.picket, color: own.color_grip };
  for (const r of down) if (r.kind === 'stair' && hand) {
    const k = r.ramp.axis === 'u' ? 0 : 1, p = [], at = (q, e, z) => (k ? [e, q, z] : [q, e, z]), top = z => z + hand.h < -H;
    for (const e of [r.rect[1 - k] + 0.25, r.rect[3 - k] - 0.25]) { const z = q => footZ(r, ...at(q, e)), n = Math.round((r.rect[k + 2] - r.rect[k]) / hand.picket), q = i => Math.min(r.rect[k + 2] - 0.05, Math.max(r.rect[k] + 0.05, r.rect[k] + i * hand.picket));
      for (let i = 0; i <= n; i++) { const a = z(q(i)); if (!top(a)) continue; p.push([bar(at(q(i), e, a), at(q(i), e, a + hand.h), i % 12 ? 0.03 : 0.1, 4), hand.color]); if (i < n && top(z(q(i + 1)))) p.push([bar(at(q(i), e, a + hand.h), at(q(i + 1), e, z(q(i + 1)) + hand.h), 0.08, 5), hand.color]); } }
    if (p.length) { const m = typed(part.mesh(fine(p), null), hand.t); onlyInPicture(part, m); Object.assign(m.userData, { base: Math.min(r.ramp.z0, r.ramp.z1), mounted: true }); }
  }
}
// an elevator and a way in from the street to the same hall, near each other, come up on one sidewalk: it runs past the flights
// on the elevator's side, out to the curb, and on past the door. Where the curb lies is estimated
function oneWalk(pieces, hallOf) {
  for (const p of pieces) {
    if (!p.first.ramp || p.first.turn) continue; const k = p.first.ramp.axis === 'u' ? 0 : 1, c = 1 - k, r = p.rect;
    const q = pieces.find(q => !q.first.ramp && hallOf(p.first) === q.first.id && Math.max(q.rect[k] - r[k + 2], r[k] - q.rect[k + 2]) < PIECE.near && q.rect[c] < r[c + 2] && q.rect[c + 2] > r[c]); if (!q) continue;
    const e = q.rect, up = e[c] + e[c + 2] < r[c] + r[c + 2] ? 0 : 1, s = up ? 1 : -1, side = up ? Math.max(r[c + 2], e[c + 2]) : Math.min(r[c], e[c]), out = side + s * PIECE.walk_w, inner = side;
    const east = e[k] > r[k], far = east ? e[k + 2] : e[k], near = east ? e[k] - PIECE.lap : e[k + 2] + PIECE.lap, lob = east ? r[k + 2] : r[k], door = (east ? r[k] : r[k + 2]) - (east ? 1 : -1) * PIECE.out, back = r[up ? c : c + 2], ebk = e[up ? c : c + 2], at = (a, b) => (k ? [b, a] : [a, b]);
    { const [a, b] = [at(door, out + s * PIECE.road), at(far, up ? Math.min(back, ebk) : Math.max(back, ebk))], box = [0, 1].map(i => Math.min(a[i], b[i])).concat([0, 1].map(i => Math.max(a[i], b[i]))), round = o => (o.first.turn ? boundsOf(cornersOf(o.rect).map(c => turnedOut(o.first, ...c))) : o.rect);
      if (pieces.some(o => o !== p && o !== q && !o.gone && overlap(box, o.ring && !o.first.turn ? boundsOf(o.ring) : round(o), 1))) continue; } // not across another way in
    p.ring = [at(door, out), at(far, out), at(far, ebk), at(near, ebk), at(near, inner), at(lob, inner), at(lob, back), at(door, back)];
    if (p.ring.reduce((n, [x, y], i, l) => n + x * l[(i + 1) % 8][1] - y * l[(i + 1) % 8][0], 0) < 0) p.ring.reverse();
    const [a0, a1] = [door, far].sort((x, y) => x - y), [b0, b1] = [out, out + s * PIECE.road].sort((x, y) => x - y); p.curb = k ? [b0, a0, b1, a1] : [a0, b0, a1, b1];
    p.wall = { side: up ? 1 : 0, to: near, at: up ? side : side - 0.4 }; p.holes = [...p.holes, ...q.holes]; p.strip = { k, from: a0, to: a1, at: (side + out) / 2, curb: out, s }; q.gone = true;
  }
  return pieces.filter(p => !p.gone);
}
// and in a picture every other way in from the street has its own stretch of it: the sidewalk runs on behind the flights, as
// seen from `eye` ([u, v], toward it), to a curb, as long as they are. Which side its curb lies is the picture's choice
function ownStreet(pieces, eye, rooms) {
  // an elevator just over an open hall floor has only the ground it stands on: a road there would hide the hall
  const lowOver = ({ lift, rect }) => lift && rooms.some(h => h.kind === 'mezzanine' && lift.stops?.some(z => Math.abs(z - h.z) < 1) && STREET_Z - h.z < PIECE.over && rect[0] - PIECE.road > h.rect[0] && rect[1] - PIECE.road > h.rect[1] && rect[2] + PIECE.road < h.rect[2] && rect[3] + PIECE.road < h.rect[3]);
  for (const p of pieces) {
    if (p.strip || lowOver(p)) continue;
    if (!p.first.ramp) { // an elevator's: a stretch of walk behind its house, along the way the others' run
      const k = pieces.find(o => o.first.ramp)?.first.ramp.axis === 'u' ? 0 : 1, c = 1 - k, r = p.rect, s = eye[c] > 0 ? -1 : 1, up = s > 0, out = (up ? r[c + 2] : r[c]) + s * (TREE.pit + 2), road = out + s * PIECE.road, m = (r[k] + r[k + 2]) / 2, half = Math.max(TREE.apart / 2, (r[k + 2] - r[k]) / 2), at = (a, b) => (k ? [b, a] : [a, b]), front = up ? r[c] : r[c + 2];
      const box = boundsOf([at(m - half, road), at(m + half, front)]); if (p.ring || pieces.some(o => o !== p && overlap(box, o.ring ? boundsOf(o.ring) : o.rect, 1))) continue;
      p.ring = [at(m - half, out), at(m + half, out), at(m + half, front), at(m - half, front)]; if (p.ring.reduce((n, [x, y], i, l) => n + x * l[(i + 1) % 4][1] - y * l[(i + 1) % 4][0], 0) < 0) p.ring.reverse();
      p.curb = boundsOf([at(m - half, out), at(m + half, road)]); p.strip = { k, from: m - half, to: m + half, at: out - s * PIECE.walk_w / 2, curb: out, s, bare: true }; continue;
    }
    const t = -(p.first.turn || 0) * Math.PI / 180, own = [eye[0] * Math.cos(t) - eye[1] * Math.sin(t), eye[0] * Math.sin(t) + eye[1] * Math.cos(t)], k = p.first.ramp.axis === 'u' ? 0 : 1, c = 1 - k, r = p.rect, s = own[c] > 0 ? -1 : 1, up = s > 0, high = p.first.ramp.z0 > p.first.ramp.z1 ? 0 : 1; // the end it comes up at
    const side = up ? r[c + 2] : r[c], out = side + s * PIECE.walk_w, road = out + s * PIECE.road, back = up ? r[c] : r[c + 2], way = high ? -1 : 1, flights = p.ways.filter(w => w.ramp).map(w => w.rect);
    const inner = (up ? Math.max(...flights.map(f => f[c + 2])) : Math.min(...flights.map(f => f[c]))) + s * 0.45, door = high ? r[k + 2] : r[k], lob = high ? r[k] : r[k + 2], foot = high ? Math.min(...flights.map(f => f[k])) : Math.max(...flights.map(f => f[k + 2])), far = way * (foot - lob) > 0 ? foot : lob;
    const at = (a, b) => (k ? [b, a] : [a, b]), box = boundsOf([at(door, road), at(far, side)]); if (pieces.some(o => o !== p && overlap(box, o.ring ? boundsOf(o.ring) : o.rect, 1))) continue; // not across another way in
    p.ring = [at(door, out), at(far, out), at(far, inner), at(lob, inner), at(lob, back), at(door, back)]; if (p.ring.reduce((n, [x, y], i, l) => n + x * l[(i + 1) % 6][1] - y * l[(i + 1) % 6][0], 0) < 0) p.ring.reverse();
    const [a0, a1] = [door, far].sort((x, y) => x - y); p.curb = boundsOf([at(a0, out), at(a1, road)]); p.strip = { k, from: a0, to: a1, at: (side + out) / 2, curb: out, s };
  }
  return pieces;
}
// an easement comes up inside a building (the MTA's word for it): a floor of its own, its walls cut, open where you walk out, a globe each side of the door
function lobby(spec, part, { first, ways, holes, rect: [u0, v0, u1, v1] }) {
  const { wall: T, sill: H, door } = PIECE, out = highEnd(first), [mu, mv] = [(u0 + u1) / 2, (v0 + v1) / 2], z = STREET_Z, t = typeOf(spec, 'entrance_globe', 'door_globe');
  const floor = part.mesh(turnWith(first, slab(cornersOf([u0, v0, u1, v1]), joined(holes.filter(h => overlap(h, [u0, v0, u1, v1]))), z + 0.05, 0.05, P.lobby, P.lobby)), null); onlyInPicture(part, floor); floor.userData.lightless = true;
  for (const [k, n, a0, a1, b0, b1] of [['u0', [-1, 0], u0, u0 + T, v0, v1], ['u1', [1, 0], u1 - T, u1, v0, v1], ['v0', [0, -1], u0 + T, u1 - T, v0, v0 + T], ['v1', [0, 1], u0 + T, u1 - T, v1 - T, v1]]) {
    const cut = k !== out ? [[a0, a1, b0, b1]] : k[0] === 'u' ? [[a0, a1, b0, mv - door / 2], [a0, a1, mv + door / 2, b1]] : [[a0, mu - door / 2, b0, b1], [mu + door / 2, a1, b0, b1]];
    const w = part.mesh(turnWith(first, solid(cut.flatMap(c => [[boxGeo(...c, z, z + H - 0.15), P.concrete], [boxGeo(...c, z + H - 0.15, z + H), P.cap]]))), 'ink', 30), a = (first.turn || 0) * Math.PI / 180, side = { n: [n[0] * Math.cos(a) - n[1] * Math.sin(a), n[0] * Math.sin(a) + n[1] * Math.cos(a)] };
    const near = part.mesh(turnWith(first, solid(cut.flatMap(c => [[boxGeo(...c, z, z + PIECE.low - 0.1), P.concrete], [boxGeo(...c, z + PIECE.low - 0.1, z + PIECE.low), P.cap]]))), 'ink', 30);
    for (const m of [w, near]) { onlyInPicture(part, m); Object.assign(m.userData, { ground: 'wall', ways, lobby: { ...side, near: m === near } }); } // whole behind, cut low toward the eye
    if (k === out) continue; // the station's name, indoors, on each wall but the one with the door
    const len = k[0] === 'u' ? v1 - v0 : u1 - u0, wd = Math.min(len * 0.7, 16), h = 2.9, g = new THREE.PlaneGeometry(wd, h); g.rotateY({ u0: 1, u1: -1, v0: 2, v1: 0 }[k] * Math.PI / 2);
    g.translate(k[0] === 'u' ? (n[0] < 0 ? a1 + 0.05 : a0 - 0.05) : mu, z + H - 0.7 - h / 2, -(k[0] === 'v' ? (n[1] < 0 ? b1 + 0.05 : b0 - 0.05) : mv));
    const b = part.mesh(turnWith(first, new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: nameFace(wd, h, signOf(spec, spec.lines[first.line] || {})) }))), null); onlyInPicture(part, b); b.userData.lobby = side;
  }
  // a globe at each side of the doorway, against the wall's end
  const o = -T / 2, d = door / 2 - t.dims.r; for (const s of [-1, 1]) { const m = entranceMarker(t), at = { u0: [u0 - o, mv + s * d], u1: [u1 + o, mv + s * d], v0: [mu + s * d, v0 - o], v1: [mu + s * d, v1 + o] }[out];
    m.position.copy(V(...turnedOut(first, ...at), z)); part.mesh(m, null); onlyInPicture(part, m); }
}
// street trees along that curb, each in its pit (artistic: the city's count of them is not read here)
const TREE = { apart: 30, pit: 4, trunk: 0.4, h: 9, r: 4.2 };
function trees(part, { first, strip: { k, from, to, curb, s } }) {
  const n = Math.max(1, Math.round((to - from) / TREE.apart)), at = (a, b, z) => (k ? V(b, a, z) : V(a, b, z)), p = [], pits = [];
  for (let i = 0; i < n; i++) {
    const a = from + (i + 0.5) * (to - from) / n, b = curb - s * (TREE.pit / 2 + 0.6), h = TREE.pit / 2, q = at(a, b, 0), g = [1, 0.82, 1.12][i % 3], turn = i * 2.1, ball = (x, y, z, r, c) => p.push([new THREE.SphereGeometry(r * g, 20, 14).translate(q.x + (x * Math.cos(turn) - z * Math.sin(turn)) * g, TREE.h * (0.4 + 0.6 * g) + (y - TREE.h) * g, q.z + (x * Math.sin(turn) + z * Math.cos(turn)) * g), c]);
    pits.push(turnedOut(first, ...(k ? [b, a] : [a, b])));
    p.push([new THREE.BoxGeometry(2 * h, 0.1, 2 * h).translate(q.x, 0.05, q.z), P.soil], [new THREE.CylinderGeometry(TREE.trunk * 0.7, TREE.trunk, TREE.h, 7).translate(q.x, TREE.h / 2, q.z), P.trunk]);
    ball(0, TREE.h + 3.4, 0, TREE.r, P.tree); ball(-2.6, TREE.h + 1.4, 1.4, TREE.r * 0.72, P.tree); ball(2.8, TREE.h + 1.8, 0.6, TREE.r * 0.66, P.tree);
  }
  const m = part.mesh(turnWith(first, solid(p)), 'ink', 50); onlyInPicture(part, m); m.userData.pits = pits;
}
// passers-by on that sidewalk, clear of the pits and of an elevator's doors, for the picture (artistic)
function passersBy(spec, part, { first, doors, strip: { k, from, to, at, s } }) {
  const n = Math.floor((to - from) / 13), mid = at - s * (TREE.pit + 1) / 2, steps = doors.map(([u, v, side, half]) => beforeDoors({ u, v }, side, half, WAIT, WIDE + BESIDE)); let seed = seedOf(spec.id) + 501 + n * 37 + Math.round(Math.abs(from + at));
  for (let i = 0; i < n; i++) { seed = onFoot(seed + 7); const b = mid + (i % 2 ? 1.6 : -1.6), put = a => turnedOut(first, ...(k ? [b, a] : [a, b])), a0 = from + (i + 0.5) * (to - from) / n + (i % 2 ? 2 : -2), a = [0, 1, 2, 3, 4, 5, 6].flatMap(d => [a0 + d, a0 - d]).find(a => a > from + 1.5 && a < to - 1.5 && !steps.some(q => overlap([...put(a), ...put(a)], q))); if (a === undefined) continue; const dir = i % 3 ? 1 : -1, g = person(part, ...put(a), STREET_Z, { seed, rot: (k ? (dir > 0 ? Math.PI : 0) : dir * Math.PI / 2) + (first.turn || 0) * Math.PI / 180 }); onlyInPicture(part, g); Object.assign(g.userData, { outside: true, stride: 1 + i % 2 * 2 }); }
}
// what an entrance's sign says: the station, and every train it is a way to, its own line's first
const signOf = (spec, line) => ({ station: line.station || spec.name, routes: [...new Set([...(line.routes || []), ...Object.keys(spec.served || {})])], color: line.color, colors: { ...spec.served, ...line.colors } });
// the street flights side by side with this one, going the same way, in the order of the drawing
function bankOf(spec, r) {
  const k = r.ramp.axis === 'u' ? 1 : 0, near = (a, b) => a.around === b.around && highEnd(a) === highEnd(b) && Math.abs(a.rect[1 - k] - b.rect[1 - k]) < 1 && a.rect[k] - b.rect[k + 2] < BESIDE_FT && b.rect[k] - a.rect[k + 2] < BESIDE_FT, got = [r];
  for (const a of got) got.push(...spec.rooms.filter(b => b.around && !b.turn && !got.some(g => g.id === b.id) && near(a, b)));
  return spec.rooms.filter(x => got.some(g => g.id === x.id));
}
const BESIDE_FT = 3; // ft between two flights of one bank, at most
// what stands on the sidewalk round a street stair, from its type, with the MTA's own point for it on its card
function sidewalk(spec, part, r) {
  const t = typeOf(spec, 'entrance', r.around), line = spec.lines[r.line] || {}, e = spec.entrances.find(x => x.room === r.id), bank = t.look === 'shell' ? bankOf(spec, r) : [r];
  if (bank[0].id !== r.id) return; // one roof over them all
  const open = bank.map(x => openingOf(runOf(x), x.ramp, t.dims)).reduce((a, b) => a.map((x, i) => Math[i < 2 ? 'min' : 'max'](x, b[i])));
  const ad = typeOf(spec, 'wall_art', 'wall_wrap'), k = entrance(t, open, highEnd(r), {
    ...signOf(spec, line), globe: t.globe && typeOf(spec, 'entrance_globe', t.globe), print: picture(ad, spec.rooms.filter(x => x.around).findIndex(x => x.id === r.id) + seedOf(spec.id), 6, 2.4) });
  const where = `${e ? `MTA entrance point at ${e.lat.toFixed(5)}, ${e.lon.toFixed(5)}. ` : ''}${t.globe ? 'Globe colour estimated: the MTA record has no booth hours.' : ''}`;
  for (const [m, lod] of [[k.solid, 0.8], [k.fine, RAIL_PX]]) {
    turnWith(r, m); for (const c of m.children) turnWith(r, c);
    const put = whole(typed(part.mesh(m, null), t, where, { refs: e?.src?.refs || [] }), k.h); Object.assign(put.userData, { lod, flight: true });
    for (const c of m.children) Object.assign(c.userData, { clipLift: k.h, base: STREET_Z, info: put.userData.info, flight: true });
    Object.assign(put.userData, { railing: STREET_Z, base: STREET_Z, feet: m === k.solid && k.feet.length ? k.feet.map(q => turnedOut(r, ...q)) : undefined }); // it goes with the street, not with the foot of its stair
  }
}

// people are pixel sprites (src/people); looks, numbers and positions are artistic, not data:
// one per platform_per ft of platform, most of them facing a track; one per room_per sq ft of any other room, up to
// room_max; `aboard` more to a platform who are on a train or upstairs (station/riders.js); `looks` different people in the cast;
// `usual` riders a year at the middle station, and how far (`swing`, a power) a busier or quieter one has more or fewer people, `least` to `most` times;
// `on_way` the share of a hall's people who are between a stair and the gates; `rat` the share of platforms with a pizza rat, which runs `rat_run` ft and back
export const CROWD = { platform_per: 18, aboard: 8, room_per: 420, room_max: 26, looks: 104, rat: 0.3, rat_run: 14, usual: 1.6e6, swing: 0.35, least: 0.7, most: 1.8, on_way: 0.6 };
// how full a station is, against the middle one: by the MTA's riders there in the last 12 months
const STALL = 4; // ft round whoever has set up shop: a cart or a tripod stands beside them
export const busy = spec => { const n = spec.people?.riders_12mo; return n ? Math.min(CROWD.most, Math.max(CROWD.least, (n / CROWD.usual) ** CROWD.swing)) : 1; };
export function person(part, u, v, z, opt = {}) {
  const g = new THREE.Group(); g.position.copy(V(u, v, z)); g.rotation.y = opt.rot ?? 0; g.userData.spot = { u, v, room: part.id, aboard: !!opt.aboard }; g.visible = !opt.aboard;
  const look = opt.look || (opt.hood ? YOU : lookFor(opt.seed ?? 0)), s = pixelPerson(look);
  s.userData.look = look;
  s.userData.info = part.info; s.userData.room = part.id; s.userData.person = opt.hood ? 'you' : 'rider'; s.userData.clipLift = TRUE_FT; g.add(s);
  part.group.add(g);
  return g;
}

// whoever comes back is someone else
const onFoot = seed => { while (lookFor(seed).seated || lookFor(seed).stays) seed++; return seed; }; // nobody in a wheelchair, or at work where they stand, is put on a stair
// who a seed is in a room: a rider in a wheelchair is only where an elevator, a ramp or the street itself could have brought them
const whoIn = (spec, r, seed) => { if (!stepFree(spec, r)) while (lookFor(seed).seated) seed++; return seed; };
export const someoneElse = (g, walks) => { const seed = Math.floor(Math.random() * CROWD.looks); redress(g.children[0], lookFor(walks ? onFoot(seed) : seed)); };

// the trains a track shows, one per route that stops there: class and car count from the library (trains.js, R-train). A
// line the library does not have (PATH) gets a plain estimated train.
const PLAIN = { route: '', cls: '', cars: 0, div: 'B', len: 51, w: 9, h: 12, floor: 3.76, doors: 3, door_in: 50, conf: 'estimated', src: [] };
function consistsOf(line, t) {
  const all = (line.consist || []).filter(x => !t.routes || t.routes.includes(x.route)).map(x => consistOn(x.route, line.stop) || x);
  return all.length ? all : [PLAIN];
}
// the platforms a track stops at: the side each stands on (1 toward +across, -1 the other) and where its edge is
const REACH = 12; // ft from the track's centre to the platform's edge, at most
const berthsOf = (spec, t) => [-1, 1].flatMap(side => spec.rooms.flatMap(r => {
  if (r.kind !== 'platform' || Math.abs(r.z - t.rail) > 6) return [];
  const [a, b, lo, hi] = t.axis === 'v' ? [r.rect[0], r.rect[2], r.rect[1], r.rect[3]] : [r.rect[1], r.rect[3], r.rect[0], r.rect[2]], edge = side > 0 ? a : b, off = (edge - t.at) * side;
  return off > 0 && off < REACH && lo < t.range[1] && hi > t.range[0] ? [{ side, room: r.id, edge }] : [];
}));
function train(spec, t, i) {
  const line = spec.lines[t.line], all = consistsOf(line, t), sets = new Map(), range = t.range[1] - t.range[0];
  const part = new Part(`train-${t.id}`, { t: '', cls: all[0].cls ? 'derived' : 'estimated', s: '', refs: [] });
  // where trains come from and go: through open tunnel ends; at a terminal they pull in and reverse out
  const T = tunnelOf(spec, t).map((x, i) => x + (t.path?.[i]?.len || 0)), open = d => (d > 0 ? T[1] : T[0]) > 0;
  const din = !open(-t.dir) && open(t.dir) ? -t.dir : t.dir, dout = open(din) ? din : -din;
  const tr = part.train = { t, bend: spec.frame?.bend, rail: measure(spec.frame?.bend, t.at, (t.range[0] + t.range[1]) / 2), stub: tunnelOf(spec, t), T, din, dout, berths: berthsOf(spec, t), routes: all.map(c => c.route), turn: i, feed: feedOf(spec, t, T), done: [], low: -1e9 };
  // the cars of one class. Close up: the real car, its line's bullet on each; far out, a map symbol in the route colour,
  // its bullet on the roof while that can be read (LOD, detail rule 3)
  const setOf = (c, color) => {
    const n = c.cars ? Math.min(c.cars, Math.max(1, Math.floor((range - 10) / (c.len + 1.5)))) : Math.max(1, Math.floor((range - 10) / (c.len + 1.5))), key = `${c.cls}|${n}`;
    if (sets.has(key)) return sets.get(key);
    const k = cars({ ...c, n, doorW: c.door_in / 24, route: color, label: c.route }, t), fresh = [];
    for (const m of k.cars) {
      part.mesh(m.mesh, null).userData.lod = TRAIN_PX; part.mesh(m.far, null).userData.lodMax = TRAIN_PX;
      for (const d of [-1, 1]) { m.open[d].userData.off = true; m.open[d].visible = false; m.mesh.add(m.open[d]); }
      if (m.badge) { m.mesh.add(m.badge); m.far.add(m.roof); m.roof.userData.lod = ROOF_PX; }
      m.mesh.traverse(o => { o.userData.car = m; o.userData.info = part.info; }); m.far.traverse(o => { o.userData.car = m; o.userData.info = part.info; });
      fresh.push(m.mesh, m.far);
    }
    const set = { n, L: k.L, cars: k.cars, stop: din > 0 ? t.range[1] - 6 - k.L : t.range[0] + 6 }; // stop: low end of the train when berthed
    sets.set(key, set); part.finish(); part.style.fill = NaN; tr.bind?.(fresh); // restyled and cut like the rest
    return set;
  };
  // the train becomes the one route `r` runs (the next of the track's own when none is named); `colorOf`: the map's colours
  tr.wear = (r = tr.routes[tr.turn++ % tr.routes.length], colorOf = tr.colorOf) => {
    const c = all.find(x => x.route === r) || consistOn(r, line.stop) || all[0], color = (c.route && colorOf?.(c.route)) || t.color || line.color, set = setOf(c, color);
    for (const s of sets.values()) for (const m of s.cars) m.mesh.userData.off = m.far.userData.off = s !== set;
    if (set.route !== c.route || set.color !== color) for (const m of set.cars) { if (m.badge) { m.badge.material.map = bulletTex(c.route, color); m.roof.material.map = bulletTex(c.route, color, true); } shaded(m.far.geometry, color); }
    set.route = c.route; set.color = color;
    Object.assign(tr, set, { car: c.cls, w: c.w }); if (tr.phase === 'dwell') tr.low = tr.stop;
    const what = c.cls ? `${c.cars} × ${c.cls}` : 'Car class not in the library; drawn as a plain train';
    const s = [c.route ? `${c.route} train: ${what}` : what,
      c.cls && `cars ${c.len} ft long, ${ftIn(c.w)} wide, floor ${ftIn(c.floor)} over the rail (${c.div} Division)`,
      set.n < c.cars && `drawn ${set.n} cars: ${c.cars * c.len | 0} ft of train does not fit the ${range} ft platform on record`].filter(Boolean).join('. ') + '.';
    tr.base = { t: `${c.route || line.name} train${c.cls ? `, ${c.cls} cars` : ''}`, s };
    Object.assign(part.info, tr.base, { refs: c.src.map(id => ({ id, class: 'sourced' })) });
  };
  tr.wear();
  // half the trains start berthed, so a station is never empty on arrival; the rest arrive within a few seconds
  const berthed = Math.random() < 0.5;
  Object.assign(tr, { low: berthed ? tr.stop : -1e9, phase: berthed ? 'dwell' : 'gone', timer: berthed ? 5 + Math.random() * 25 : 1 + Math.random() * 8 });
  part.group.userData.axis = t.axis;
  return part;
}

const TRAIN_PX = 2.4, ROOF_PX = 1.1, RAIL_PX = 3.5, CENTRE_PX = 9; // rails and guards are thin bars: below this they break into specks; the bare double rail down the middle of a stair, into stray wires
export function stepTrain(part, dt, live = null, names = null) {
  runTrain(part, dt, live, names);
  const tr = part.train, { t, T } = tr, a = t.range[0] - T[0], b = t.range[1] + T[1];
  part.group.visible = tr.phase !== 'gone';
  // a car shows only inside the box or its tunnel: never running out over the street (rule 1)
  const ajar = tr.phase === 'dwell'; // its doors stand open on the platform's side
  for (const c of tr.cars) {
    c.mesh.userData.out = c.far.userData.out = tr.low + c.a < a - 1 || tr.low + c.b > b + 1;
    for (const { side } of tr.berths) { const o = c.open[side]; o.userData.off = !ajar; o.visible = ajar && o.userData.styled !== false; }
  }
  if (t.axis === 'v') part.group.position.set(0, 0, -tr.low); else part.group.position.set(tr.low, 0, 0);
  // past the straight, each car follows the real track; round a curve the cars keep their spacing along their own rail
  const stub = tr.stub, lo = t.range[0] - stub[0], hi = t.range[1] + stub[1], ax = t.axis === 'v';
  for (const c of tr.cars) {
    const mid = (c.a + c.b) / 2, s = tr.rail[1](tr.rail[0](tr.low + tr.L / 2) + mid - tr.L / 2), end = s > hi ? 1 : s < lo ? 0 : -1, way = end < 0 ? null : t.path?.[end];
    let x = 0, y = 0, z = 0, turn = 0;
    if (way || tr.bend) {
      const [bu, bv, bh] = way ? [] : bent(tr.bend, t.at, s);
      const [u, v, h, du, dv] = !way ? [bu, bv, t.rail, Math.sin(bh), Math.cos(bh)] : along(way, end ? s - hi : lo - s), f = !way || end ? 1 : -1; // heading of +axis along the way
      turn = Math.atan2(dv * f, du * f) - (ax ? Math.PI / 2 : 0);
      const cu = ax ? t.at : mid, cv = ax ? mid : t.at, k = Math.cos(turn), n = Math.sin(turn), gu = ax ? 0 : tr.low, gv = ax ? tr.low : 0;
      x = u - gu - (cu * k - cv * n); z = -(v - gv - (cu * n + cv * k)); y = h - t.rail;
    }
    for (const m of [c.mesh, c.far]) { m.position.set(x, y, z); m.rotation.y = turn; }
  }
}

const lab = (html, cls = '') => { const d = document.createElement('div'); d.className = 'lab ' + cls; d.innerHTML = html; return new CSS2DObject(d); };
const infoFrom = (t, s, src) => ({ t, s, cls: src?.class || 'estimated', refs: src?.refs || [] });

// ----- elevated structure (library typology: elevated) -----
// what is over a platform in the open: its canopy at `top`, its own height over the floor, and in its place the rooms built low across the cut
function shelter(spec, p, s, el) {
  const top = Math.max(s.ceil, p.z + el.dims.canopy_h);
  return { top, low: top > s.ceil + 0.01 ? spec.rooms.filter(r => !r.ramp && r.kind !== 'street' && r.z > s.ceil && overlap(r.rect, p.rect, 0)).map(r => r.rect) : [] };
}
// a canopy over the middle of each platform, at the deck's roof line, up to any room built low across it
// `wells`: the stairs that come down through them, from a station house across a cut
function canopies(part, plats, el, slabs, paint, over, wellsAt) {
  const { canopy_t: t, canopy_cover: c } = el.dims;
  for (const p of plats) {
    const { top, low } = over(p), wells = wellsAt(top);
    const [u0, v0, u1, v1] = p.rect, al = v1 - v0 >= u1 - u0, inset = ((al ? v1 - v0 : u1 - u0) * (1 - c)) / 2;
    const a = al ? 1 : 0, whole = al ? [u0, v0 + inset, u1, v1 - inset] : [u0 + inset, v0, u1 - inset, v1];
    let runs = [[whole[a], whole[a + 2]]]; for (const q of low) runs = runs.flatMap(([x, y]) => [[x, Math.min(y, q[a])], [Math.max(x, q[a + 2]), y]].filter(([x, y]) => y - x > 1));
    for (const [x, y] of runs) {
      const r = al ? [u0, x, u1, y] : [x, v0, y, v1];
      const cut = wells.filter(w => overlap(w, r, 0)).map(w => [Math.max(w[0], r[0] + 0.1), Math.max(w[1], r[1] + 0.1), Math.min(w[2], r[2] - 0.1), Math.min(w[3], r[3] - 0.1)]);
      if (cut.length) part.mesh(slab(cornersOf(r), cut, top, t, paint.canopy, paint.canopy), 'ink', 30); else part.box(r[0], r[2], r[1], r[3], top - t, top, paint.canopy, 'ink');
      (part.group.userData.canopies ||= []).push({ rect: r, z: top - t, top });
    }
    slabs.push([top - t, top]);
  }
}
// the ground under the deck of a line on an embankment, and the walls that hold it
function earthwork(tun, { u: [u0, u1], top, wall: t, runs }) {
  for (const [a, b] of runs) { tun.box(u0, u0 + t, a, b, STREET_Z, top, P.concrete, 'ink'); tun.box(u1 - t, u1, a, b, STREET_Z, top, P.concrete, 'ink'); tun.box(u0 + t, u1 - t, a, b, STREET_Z, top - 0.1, P.soil, null); }
}
// the steel under the deck: two stringers along the line, and a bent (two columns and a cross girder) every bent_spacing,
// from the street up; a column that would stand in a room (a station house under the tracks) is left out
function bents(tun, part, s, ranges, el, rooms) {
  const { bent_spacing: step, transverse: w, column_w: cw, girder_d: gd } = el.dims, base = s.floor - 1.5, a = Math.min(...ranges.map(r => r[0])), b = Math.max(...ranges.map(r => r[1]));
  const mid = (s.rect[0] + s.rect[2]) / 2, us = [mid - w / 2, mid + w / 2];
  for (const u of us) tun.box(u - cw / 2, u + cw / 2, a, b, base - gd, base, P.steelDark, 'ink');
  const pts = [];
  for (let v = a + step / 2; v < b; v += step) {
    const free = us.filter(u => !rooms.some(r => r.kind !== 'street' && !r.ramp && u > r.rect[0] - cw && u < r.rect[2] + cw && v > r.rect[1] - cw && v < r.rect[3] + cw && r.z < base));
    if (free.length) tun.box(us[0] - cw / 2, us[1] + cw / 2, v - cw / 2, v + cw / 2, base - gd, base, P.steelDark, 'ink');
    pts.push(...free.map(u => [u, v]));
  }
  typed(tun.mesh(columns(pts, STREET_Z, base - gd, el.look, cw, P.steelDark, 'v'), null), el).userData.lod = 1.5;
}

// a fare array drawn along u, set down along a line [u0, v0, u1, v1] of any angle
function slanted([a, b, c, d], m) { m.geometry.rotateY(Math.atan2(d - b, c - a)); m.geometry.translate(a, 0, -b); return m; }
// `around`: the city's tracks round the station (approach.js), for the walls they run through
export function buildComplex(spec, nav, around = []) {
  const root = new THREE.Group();
  const parts = { rooms: new Map(), shells: new Map(), trains: [], tunnels: [], lid: null, entrances: null };
  const floors = [], slabs = [], wallMeshes = [], labels = [], npcs = [], rats = [], panels = [], keeps = new Map(); // room id -> placed footprints
  trip.clear();
  const rooms = nav.rooms, mine = rooms.filter(r => !r.mate); // a mate's rooms are walked here and drawn there
  // the room an elevator is drawn in, that of its lowest landing, and the floor its shaft takes there: whatever else stands in the room keeps clear of it
  const off = ({ rect: [a, b, c, d] }, { u, v }) => Math.hypot(Math.max(a - u, 0, u - c), Math.max(b - v, 0, v - d)); // ft outside a room
  const elT = spec.types.elevator?.elevator, lifts = (spec.equipment || []).filter(e => e.kind === 'elevator').map(e => ({ e, host: mine.filter(r => !r.ramp && r.kind !== 'street' && e.u >= r.rect[0] - 10 && e.u <= r.rect[2] + 10 && e.v >= r.rect[1] - 10 && e.v <= r.rect[3] + 10)
    .sort((a, b) => Math.abs(a.z - e.z0) - Math.abs(b.z - e.z0) || off(a, e) - off(b, e))[0], at: [e.u - elT.dims.w / 2 - 0.2, e.v - elT.dims.w / 2 - 0.2, e.u + elT.dims.w / 2 + 0.2, e.v + elT.dims.w / 2 + 0.2], side: doorSide(spec, e, elT.dims.w / 2) }));
  const doorsteps = (r, w = 0) => lifts.filter(l => (l.e.stops || []).some(z => Math.abs(z - r.z) < 1)).map(l => beforeDoors(l.e, l.side, elT.dims.w / 2, STAND, WIDE + w)).filter(q => overlap(q, r.rect)), kept = r => [...landsOf(rooms, r.z, STAND, BESIDE), ...doorsteps(r, BESIDE)];
  const clearing = r => [...rooms.filter(q => Math.abs(q.z - r.z) < 1).flatMap(q => approach(q, spec.types.fare_control, RUN)), ...kept(r)];
  const shellOf = r => spec.shells.find(s => r.rect[0] >= s.rect[0] - 0.1 && r.rect[2] <= s.rect[2] + 0.1 && r.rect[1] >= s.rect[1] - 0.1 && r.rect[3] <= s.rect[3] + 0.1 && (r.z ?? 0) > s.floor && (r.z ?? 0) < s.ceil);

  const trackT = typeOf(spec, 'track', 'ballastless_ties'), boxT = typeOf(spec, 'tunnel_box', 'cut_and_cover');
  // bands the level cut must not slice in plan (complex.js lifts it to their top): every track, invert to third-rail cover
  for (const t of spec.tracks) slabs.push([t.rail - 1, t.rail + 0.7]);
  // a wall finish: its id, its field tile's size for the texture, and the card every wall mesh of it carries
  const finishOf = (id, line, where) => {
    const w = typeOf(spec, 'wall', id), tile = w.tile && typeOf(spec, 'wall_tile', w.tile);
    const p = /^(tile_band|windscreen)$/.test(id) ? line.paint_src?.walls : null;
    return { id, tile: tile?.dims, type: w, paint: line.paint, extra: [where, p?.note, tile && `Field tile: ${tile.name}.`].filter(Boolean).join(' '), over: p ? { cls: p.class, refs: p.refs } : {} };
  };
  // every track, for the walls it runs through: the station's own, as far as it goes on, and the city's round it
  const { w: bedW, wall_t: tunnelT } = boxT.dims, half = bedW / 2 + tunnelT;
  const ways = [...spec.tracks.map(t => {
    const [lo, hi] = tunnelOf(spec, t).map((T, i) => (T > 0 ? t.range[i] + (i ? T : -T) : t.range[i] + (i ? -1 : 1) * (half + 1))); // one that ends here stops short of its wall
    return { half, pts: [lo, hi].map(x => (t.axis === 'v' ? [t.at, x, t.rail] : [x, t.at, t.rail])) };
  }), ...around.map(r => ({ half, pts: r.pts.map(p => [...unbend(spec.frame.bend || null, p[0], p[1]), p[2]]) }))];
  // the sides of a tunnel, at `x` along its track, that have a wall: not the one in the station's own box, nor in the bed of a track beside it
  const walled = (t, x) => [-1, 1].filter(side => {
    const c = t.at + side * (half - tunnelT / 2), [u, v] = t.axis === 'v' ? [c, x] : [x, c];
    if (inBox(spec, [u, v, t.rail])) return false;
    return !spec.tracks.some(o => o !== t && o.axis === t.axis && Math.abs(o.rail - t.rail) < 8 && Math.abs(o.at - c) < bedW / 2 && tunnelOf(spec, o).some((T, i) => (i ? x < o.range[1] + T : x > o.range[0] - T) && x > o.range[0] - tunnelOf(spec, o)[0] && x < o.range[1] + tunnelOf(spec, o)[1]));
  });
  const boxes = [...spec.shells.map(s => ({ rect: s.rect, z0: s.floor, z1: s.ceil })), ...rooms.filter(r => r.shell && !r.ramp && !r.poly).map(r => ({ rect: r.rect, z0: r.z, z1: r.z + r.ceil }))];
  // ----- shells: track bed, walls, tracks (no roof is drawn, so no line stands for one: it would float across the trains) -----
  for (const [si, s] of spec.shells.entries()) {
    const line = spec.lines[s.line];
    const el = line.el && typeOf(spec, 'elevated', line.el), [box, where, run] = el ? el.says : ['box', 'Under', 'running tunnel'], cut = el?.id === 'open_cut'; // a cut runs on between its walls, as a tunnel does
    const part = new Part(s.id, infoFrom(`${line.name} station ${box}`, `${line.layout}. ${where} ${line.street}${line.opened ? `, opened ${line.opened}` : ''}.`, s.src));
    const [u0, v0, u1, v1] = s.rect;
    // trackbed slab, opened wherever a stair or escalator passes down through it (else a solid box)
    const meets = q => q && q[0] < u1 && q[2] > u0 && q[1] < v1 && q[3] > v0, through = rooms.filter(r => r.ramp && Math.min(r.ramp.z0, r.ramp.z1) < s.floor - 0.5 && Math.max(r.ramp.z0, r.ramp.z1) > s.floor - 1.5 &&
      meets(r.rect) && meets(reaches(r, s.floor - 1.5))).map(r => [Math.max(r.rect[0], u0 + 0.1), Math.max(r.rect[1], v0 + 0.1), Math.min(r.rect[2], u1 - 0.1), Math.min(r.rect[3], v1 - 0.1)]);
    part.mesh(slab(cornersOf(s.rect), through, s.floor, 1.5, P.trough, P.trough), 'ink', 30).userData.deck = true;
    slabs.push([s.floor - 1.5, s.floor]);
    const plat = mine.find(r => r.kind === 'platform' && shellOf(r) === s), own = spec.tracks.filter(t => t.line === s.line && t.rail > s.floor && t.rail < s.ceil);
    const bay = plat && (() => { const [pu0, pv0, pu1, pv1] = plat.rect, al = pv1 - pv0 > pu1 - pu0; return { axis: al ? 'v' : 'u', origin: (al ? pv0 : pu0) + 7.5 }; })();
    // the shell wears its line's colour outside and along its cut top, so a box reads as its line (visual-language.md)
    const fin = finishOf(s.finish || line.finish, line);
    // a side is finished as far as the platform beside it goes; one with only tracks beside it, as far as any does
    const beside = mine.filter(r => r.kind === 'platform' && shellOf(r) === s), dressed = key => {
      const c = key[0] === 'u' ? 0 : 1, a = 1 - c, at = c + (key[1] === '1' ? 2 : 0), long = beside.filter(r => r.rect[a + 2] - r.rect[a] > r.rect[c + 2] - r.rect[c]); if (el || !long.length) return null;
      const by = long.filter(r => Math.abs(r.rect[at] - s.rect[at]) < 3), on = by.length ? by : long; return [Math.min(...on.map(r => r.rect[a])), Math.max(...on.map(r => r.rect[a + 2]))];
    };
    // a floor across a cut that reaches past its walls rests on them: they stop under it
    const under = cut && mine.some(r => !r.ramp && r.kind !== 'street' && r.z > s.ceil && r.z < 1 && (r.rect[0] < u0 - 2 || r.rect[2] > u1 + 2));
    // an elevated platform is open above its windscreens, under a canopy; a cut is walled to the street; a subway box to its roof
    const walls = buildWalls(part, s.rect, s.floor, el && plat ? Math.max(plat.z + el.dims.windscreen_h, STREET_Z - (under ? 1.5 : 0)) : s.ceil, fin, plat ? plat.z - s.floor : 0, rooms, null, line.color || P.cap, bay, (si % 7) * 0.06, line.tablet ?? (line.station || '').toUpperCase(), line.color || P.concrete, ways, boxes, dressed);
    for (const m of walls) typed(m, fin.type, m.userData.wall.bare ? 'Past the end of the platform the finish stops and the tunnel is bare concrete; where exactly is estimated.' : fin.extra, fin.over);
    wallMeshes.push(...walls);
    if (el) canopies(part, mine.filter(r => r.kind === 'platform' && shellOf(r) === s), el, slabs, line.paint, p => shelter(spec, p, s, el), top => [...rooms.filter(r => r.ramp && Math.min(r.ramp.z0, r.ramp.z1) < top - 1 && Math.max(r.ramp.z0, r.ramp.z1) > s.ceil - 0.1).map(r => r.rect), ...lifts.filter(l => l.e.z0 < top - 1 && l.e.z1 > s.ceil - 0.1).map(l => l.at)]);
    for (const t of own) {
      // where the track runs is its own claim (pipeline/rules.py track_src): derived from GTFS or placed by hand
      const k = track(t, trackT.dims), where = t.src && { cls: t.src.class, refs: t.src.refs };
      typed(part.mesh(k.rails, null), trackT, t.src?.refs[0]?.note, where).userData.lod = 1.2; typed(part.mesh(k.ties, null), trackT, '', where).userData.lod = 2;
      const inv = invert(t, s.floor); if (inv) typed(part.mesh(inv, null), trackT);
      if (t.through) continue; // an express track: trains pass without stopping, so none is berthed here
      const tr = train(spec, t, spec.tracks.filter(x => x.line === t.line).indexOf(t)); root.add(tr.group); parts.trains.push(tr);
    }
    // running tunnels past each end: trackbed, rails and two low walls, open on top so trains read inside
    // (an elevated line: the deck runs on as a viaduct, open at the sides)
    const tun = new Part(`${s.id}-tunnel`, { ...typeInfo(el || boxT, `Drawn straight for up to ${TUNNEL} ft past the station, then on the MTA’s own alignment (station/approach.js).`), t: `${line.name} ${run}`, cls: 'estimated' });
    for (const t of own) {
      const T = tunnelOf(spec, t);
      for (const [x0, x1] of [[t.range[0] - T[0], t.range[0]], [t.range[1], t.range[1] + T[1]]]) {
        if (x1 - x0 < 1) continue;
        const k = track({ ...t, range: [x0, x1] }, trackT.dims); typed(tun.mesh(k.rails, null), trackT).userData.lod = 1.2; typed(tun.mesh(k.ties, null), trackT).userData.lod = 2;
        const ends = [x0, ...(t.axis === 'v' ? [v0, v1] : [u0, u1]).filter(x => x > x0 + 0.1 && x < x1 - 0.1), x1]; // its walls start where the station's end
        for (let i = 1; i < ends.length; i++) typed(tun.mesh(tunnelBox({ ...t, range: [ends[i - 1], ends[i]] }, el && !cut ? { ...boxT.dims, wall_h: 0 } : boxT.dims, el && !cut ? undefined : walled(t, (ends[i - 1] + ends[i]) / 2)), null), el || boxT);
        slabs.push([t.rail - 0.9 - boxT.dims.floor_t, t.rail - 0.9]);
      }
    }
    if (!el) for (const [t, o, c0, c1, x0, x1] of between(spec, own, half)) {
      const top = t.rail + boxT.dims.wall_h + 0.03, at = ([c, x]) => (t.axis === 'v' ? V(c, x, top) : V(x, c, top)), m = typed(tun.mesh(solid([[boxGeo(...(t.axis === 'v' ? [c0, c1, x0, x1] : [x0, x1, c0, c1]), t.rail - 0.9 - boxT.dims.floor_t, t.rail + boxT.dims.wall_h), P.soil]]), null), boxT, `The ground between this tunnel and the one ${Math.round(Math.abs(o.at - t.at))} ft beside it, cut at the same height.`);
      m.userData.between = true; m.add(new LineSegments2(new LineSegmentsGeometry().setPositions(earthMarks([c0, c1, x0, x1], randFrom(`${s.id}-earth-${t.at}`)).flat().flatMap(p => at(p).toArray())), tun.thin));
    }
    if (el?.dims.wall_t) earthwork(tun, banks(spec, rooms).find(b => b.shell === s));
    else if (el?.id === 'steel_el') bents(tun, part, s, own.map(t => [t.range[0] - tunnelOf(spec, t)[0], t.range[1] + tunnelOf(spec, t)[1]]), el, rooms);
    tun.finish(); root.add(tun.group); tun.z = s.floor; parts.tunnels.push(tun);
    // side-platform stations: a row of steel columns between the two tracks, one per roof bent (there is no roof over an elevated one)
    if (!el && !(s.roof?.kind === 'vault' && (s.roof.spans || 1) === 1) && /side platforms/.test(line.layout || '') && own.length === 2 && own[0].axis === own[1].axis && own[0].rail === own[1].rail) {
      const bent = typeOf(spec, 'column', 'steel_bent'), step = bent.dims.spacing;
      const mid = (own[0].at + own[1].at) / 2, [a, b] = own[0].range, pts = [];
      for (let x = a + step / 2; x < b; x += step) pts.push(own[0].axis === 'v' ? [mid, x] : [x, mid]);
      typed(part.mesh(columns(pts, s.floor, s.ceil, bent.look, bent.dims.w, line.paint?.columns || P.steelDark, own[0].axis), null), bent).userData.lod = 2;
    }
    part.finish(); root.add(part.group); parts.shells.set(s.id, part);
    part.rooms = mine.filter(r => shellOf(r) === s).map(r => r.id);
    const o = lab(`<b>${esc(line.name)}</b> ${esc(line.station || line.street)}<small>${esc(line.layout)}${line.opened ? ` · opened ${esc(line.opened)}` : ''}</small>`, 'line');
    o.position.copy(V((u0 + u1) / 2, (v0 + v1) / 2, s.ceil + 6)); o.userData.scale = 'complex'; o.userData.part = part;
    root.add(o); labels.push(o);
  }

  // ----- rooms -----
  for (const r of mine) {
    if (r.kind === 'street') continue;
    const line = spec.lines[r.line] || {};
    const laid = r.kind === 'platform' && line.paint_src?.floor; // how its floor is known, on the platform's own card
    const part = new Part(r.id, infoFrom(r.name, [r.note, recordText(r.record), r.kind === 'street' ? '' : r.ramp ? `From ${levelLong(Math.max(r.ramp.z0, r.ramp.z1))} to ${levelLong(Math.min(r.ramp.z0, r.ramp.z1))}` : `Floor ${levelLong(r.z)}`].filter(Boolean).join('. ') + `.${laid ? ` ${laid.note}` : ''}`, laid ? { ...r.src, refs: [...(r.src?.refs || []), ...laid.refs] } : r.src));
    if (r.ramp) {
      stairs(spec, part, r);
      if (r.around || r.kind === 'escalator' || r.kind === 'stair' && !r.turn) npcs.push(...climbers(spec, part, r));
    }
    else {
      // a platform is solid down to the trackbed and sits SEAT above it
      const depth = r.kind === 'platform' ? (r.z - ((shellOf(r)?.floor ?? r.z - 4.5)) - SEAT) : FLOOR_T;
      const cut = r.holes.filter(h => { const st = rooms.find(x => x.ramp && x.rect === h); return !st || Math.abs(Math.min(st.ramp.z0, st.ramp.z1) - r.z) > 1; });
      const floorT = typeOf(spec, 'floor', r.floor);
      const f = part.mesh(slab(ringOf(r), cut, r.z, depth, floorTex(floorT.look, r.floor_color || floorT.color, r.floor_panel), P.concrete), 'ink', 30);
      f.userData.room = r.id; f.userData.deck = true; floors.push(f); slabs.push([r.z - depth, r.z]);
      // structure first (the column grid), then the estimated fittings in its bays; `keep` collects what's placed
      const colT = typeOf(spec, 'column', line.column), shafts = lifts.filter(l => l.host === r || l.host && r.z > l.e.z0 - 1 && r.z < l.e.z1 + 1 && overlap(l.at, r.rect, 0)).map(l => l.at), lobbies = lifts.filter(l => shafts.includes(l.at)).map(l => beforeDoors(l.e, l.side, elT.dims.w / 2)), keep = [...r.holes, ...shafts], wells = [...keep], grid = r.kind === 'platform' && columnGrid({ ...r, holes: [...keep, ...lobbies, ...landsOf(rooms, r.z, STEP_OFF)] }, colT.dims.spacing); keep.push(...lobbies, ...landsOf(rooms, r.z, STEP_OFF));
      if (grid && r.columns === false) grid.pts = []; // the bays still space what stands there
      // a picture leaves out the columns that would stand over the foot of a flight or a row of gates
      if (grid) grid.pts = offWay(spec, rooms, r, grid.pts);
      for (const fc0 of r.fare || []) {
        const fc = fareInBay(fc0, grid);
        // the array from its typed devices (library/typology.json), never a generic one
        const devs = fc.devices.flatMap(([id, n]) => Array(n).fill(spec.types.fare_control[id]));
        if (devs.length) {
        const m = whole(part.mesh(fc.line ? slanted(fc.line, fareArray('u', 0, 0, devs, r.z)) : fareArray(fc.axis, fc.at, fc.from, devs, r.z), null), Math.max(...devs.map(d => d.dims.h))); m.userData.lod = 1.5;
        const what = fc.devices.map(([id, n]) => `${n} × ${spec.types.fare_control[id].name}`).join(', ');
        const refs = [...new Map(fc.devices.flatMap(([id]) => spec.types.fare_control[id].src).map(x => [x.id, x])).values()];
        const facts = fc.devices.map(([id, n]) => [spec.types.fare_control[id].name, `${n}`]);
        m.userData.info = { t: 'Fare control', s: `${what}. ${fc.why}${fc.moved ? ' Set between two columns.' : ''}`, cls: fc.cls || 'estimated', refs, facts };
        keep.push(footprint(m));
        npcs.push(...payers(part, r, fc, spec.types.fare_control, keep, !stepFree(spec, r), kept(r)));
        }
        // railing shuts the rest of the line, to the walls and the stairs in its way (its end posts stand beside the gates, not in them)
        const railT = spec.types.fare_control.railing;
        for (const [a, b] of fc.rail || []) {
          const run = [rowAt(fc, a + 0.15), rowAt(fc, b - 0.15)], g = whole(typed(part.mesh(guard([run], r.z, railT.dims.h, railT.color, railT.dims.picket), null), railT), railT.dims.h);
          g.userData.lod = RAIL_PX; g.userData.car = true; keep.push(footprint(g));
          // from further off, where its bars would break up, it is a plain screen: gates with nothing beside them seem to stand loose
          const far = whole(part.mesh(slanted(run.flat(), solid([[boxGeo(0, b - a - 0.3, -0.1, 0.1, r.z, r.z + railT.dims.h), railT.color]])), null), railT.dims.h);
          far.userData.lodMax = RAIL_PX; far.userData.car = true; far.userData.info = g.userData.info; far.userData.mounted = true;
        }
      }
      if (grid) keep.push(...rooms.filter(q => q !== r && q.fare?.length && Math.abs(q.z - r.z) < 1 && overlap(q.rect, r.rect, 1)).flatMap(q => approach(q, spec.types.fare_control)));
      if (grid) platformDetails(spec, part, r, line, npcs, rats, shellOf(r), colT, grid, keep, wells, clearing(r));
      keeps.set(r.id, keep);
      for (const a of r.art || []) { const pm = part.mesh(wallPanel(ART[a.id], a.axis, r.rect[{ u0: 0, v0: 1, u1: 2, v1: 3 }[a.wall]], a.wall.endsWith('1') ? -1 : 1, a.at, a.at + a.w, r.z + 1.5, r.z + 1.5 + a.h), null); pm.userData.wallN = a.axis === 'v' ? [0, a.wall.endsWith('1') ? 1 : -1] : [a.wall.endsWith('1') ? 1 : -1, 0]; panels.push(pm); pm.userData.info = { ...infoFrom(a.name, a.note, r.src), facts: [['Artwork', a.name]] }; }
      // guards where a stair opens through this floor: three sides, open at the stair's arrival end
      for (const h of r.holes) {
        const st = rooms.find(x => x.ramp && x.rect === h);
        if (!st || Math.abs(Math.max(st.ramp.z0, st.ramp.z1) - r.z) >= 1) continue;
        if (h.ring) { guardRound(spec, part, st, turnedSides(st, threeSides(runOf(st), highEnd(st))), r.z); continue; }
        const c = [Math.max(h[0], r.rect[0]), Math.max(h[1], r.rect[1]), Math.min(h[2], r.rect[2]), Math.min(h[3], r.rect[3])];
        const onWall = ([[a0, b0], [a1, b1]]) => (a0 === a1 && (a0 === r.rect[0] || a0 === r.rect[2])) || (b0 === b1 && (b0 === r.rect[1] || b0 === r.rect[3]));
        const sides = threeSides(c, highEnd(st)).filter(e => !onWall(e));
        if (sides.length) guardRound(spec, part, st, sides, r.z);
      }
      if (r.shell) {
        const fin = finishOf(!line.finish || line.el ? 'fulton-center' : line.finish, line, `In ${r.name}.`);
        const walls = buildWalls(part, r.rect, r.z, r.z + r.ceil, fin, 0, rooms, r, P.cap, null, 0.03 + (rooms.indexOf(r) % 7) * 0.06, '', P.concrete, ways, boxes);
        for (const m of walls) typed(m, fin.type, fin.extra, fin.over);
        wallMeshes.push(...walls);
        // furnished from the walls in: columns, then what stands or hangs there, then people in what is left
        const all = roomColumns(r, colT.dims.spacing, [...keep, ...approach(r, spec.types.fare_control, RUN), ...doorsteps(r)], feetOf(r, rooms)), pts = offWay(spec, rooms, r, all), top = r.z + r.ceil, cw = colT.dims.w / 2;
        if (pts.length) { typed(part.mesh(columns(pts, r.z, top, colT.look, colT.dims.w, line.paint?.columns || P.steelDark, 'u'), null), colT, 'Placed by rule in a wide room; positions estimated.').userData.lod = 1.6; }
        keep.push(...all.map(([u, v]) => [u - cw, v - cw, u + cw, v + cw])); // the floor of a column left out stays taken, or a booth moves into it
        const runs = r.poly ? walls.map(m => m.userData.wall.run).filter(Boolean) : walls.map(m => { const { width: w, depth: d } = m.geometry.parameters, [nu, nv] = m.userData.wall.n, L = Math.max(nu ? d : w, 0), u = m.position.x, v = -m.position.z; return nu ? { axis: 'v', n: -nu, at: nu < 0 ? r.rect[0] : r.rect[2], a: v - L / 2, b: v + L / 2 } : { axis: 'u', n: -nv, at: nv < 0 ? r.rect[1] : r.rect[3], a: u - L / 2, b: u + L / 2 }; });
        fill(spec, part, r, line, { keep, wells, top, walls: runs, panels, steps: doorsteps(r) });
      }
      if (r.kind !== 'platform' && !r.transfer) {
        const [u0, v0, u1, v1] = r.rect, rnd = randFrom(r.id);
        keep.push(...clearing(r)); // nobody loiters in front of the gates, on a landing or at an elevator's doors
        const feet = r.fare?.length ? feetOf(r, rooms) : [], pitch = spec.types.fare_control?.turnstile?.dims.pitch || 3;
        const full = Math.round(Math.min(CROWD.room_max, Math.floor(areaOf(r) / CROWD.room_per)) * busy(spec));
        const here = [];
        for (let k = 0, on = 0; on < full && k < full * 4; k++) {
          let u = u0 + 3 + rnd() * (u1 - u0 - 6), v = v0 + 3 + rnd() * (v1 - v0 - 6), rot = rnd() * 6; const seed = whoIn(spec, r, Math.floor(rnd() * CROWD.looks));
          const stall = lookFor(seed).stays; if (feet.length && rnd() < CROWD.on_way && !stall) { // on the way from a stair to the gates, or back
            const [a, b] = feet[Math.floor(rnd() * feet.length)], f = r.fare[Math.floor(rnd() * r.fare.length)], g = rowAt(f, (f.line ? 0 : f.from) + rnd() * pitch * (f.devices.find(([id]) => id === 'turnstile')?.[1] || 1)), s = 0.1 + rnd() * 0.75;
            u = Math.min(u1 - 2, Math.max(u0 + 2, a + (g[0] - a) * s + (rnd() - 0.5) * 4)); v = Math.min(v1 - 2, Math.max(v0 + 2, b + (g[1] - b) * s + (rnd() - 0.5) * 4)); rot = Math.atan2(g[0] - a, b - g[1]) + (rnd() < 0.6 ? 0 : Math.PI);
          }
          if (clearOf(r, u, v, 2) && !keep.some(q => overlap([u, v, u, v], q, stall ? STALL : 1.5)) && !here.some(([a, b]) => Math.hypot(a - u, b - v) < APART)) { on++; here.push([u, v]); keep.push([u, v, u, v]); npcs.push(person(part, u, v, r.z, { seed, rot })); }
        }
      }
    }
    part.finish(); root.add(part.group); parts.rooms.set(r.id, part);
    const o = lab(`${esc(r.name)}<small>${r.ramp ? r.kind === 'escalator' ? 'escalators' : r.kind === 'ramp' ? typeOf(spec, ...r.type).dims.cab_l ? 'elevator' : 'ramp' : 'stairs' : levelShort(r.z)}</small>`, 'room');
    const cz = r.z ?? (r.ramp.z0 + r.ramp.z1) / 2;
    o.position.copy(V(...middleOf(r), cz + 7)); o.userData.scale = 'room'; o.userData.part = part;
    if (r.kind !== 'stair' && r.kind !== 'escalator' || r.entrance !== undefined) { root.add(o); labels.push(o); }
  }

  // ----- elevators (MTA asset inventory), drawn in the room of their lowest landing -----
  const landings = []; // where they reach the street
  for (const { e, host, at, side: faced } of lifts) {
    const part = host && parts.rooms.get(host.id); if (!part) continue;
    // the MTA position is approximate: slide the shaft along the room until it clears columns, gates and openings
    // along the room if it can, else across it (a railing down its length bars the way)
    const long = host.rect[3] - host.rect[1] > host.rect[2] - host.rect[0] ? 'v' : 'u';
    const shaft = side => elevator(e.u, e.v, e.z0, e.z1, elT.dims, elT.color, { side, stops: e.stops || [e.z0, e.z1] }), probe = shaft(faced);
    const clear = axis => clearShift(footprint(probe), [...(keeps.get(host.id) || []).filter(k => k !== at && !k.floor), ...landsOf(rooms, host.z, WAIT).filter(k => !overlap(k, at))], axis), first = clear(long), along = first === null ? (long === 'v' ? 'u' : 'v') : long, d = first ?? clear(along) ?? 0;
    const side = d ? doorSide(spec, { ...e, u: e.u + (along === 'u' ? d : 0), v: e.v + (along === 'v' ? d : 0) }, elT.dims.w / 2) : faced, m = side === faced ? probe : shaft(side); m.userData.lod = 0.8; m.userData.lift = { e, side, top: shaftTop(e.z1) };
    m.position.copy(V(along === 'u' ? d : 0, along === 'v' ? d : 0, 0));
    if (d) { // nobody was told it would move here
      const door = beforeDoors({ u: e.u + m.position.x, v: e.v - m.position.z }, side, elT.dims.w / 2, STAND, WIDE + BESIDE), inWay = ({ userData: { spot: s, staged } }) => !staged && s.room === host.id && overlap([s.u, s.v, s.u, s.v], door);
      for (const n of npcs.filter(inWay)) { n.removeFromParent(); npcs.splice(npcs.indexOf(n), 1); }
    }
    typed(m, elT, `${e.note} (MTA record). Stops at ${levelList(e.stops || [e.z0, e.z1])}.${e.moved ? ` Position ${e.moved}.` : ' Position from MTA data (approximate).'}${d ? ` Moved ${Math.abs(d)} ft clear of a column, gate or stair.` : ''}`,
      { t: `Elevator ${e.code}`, cls: e.src?.class || 'estimated', refs: e.src?.refs || [] });
    const core = shaftCore(e.u, e.v, e.z0, e.z1, elT.dims); core.position.copy(m.position); Object.assign(core.userData, { lod: 0.8, info: m.userData.info, mounted: true, skip: 'section' });
    for (const x of [m, core]) { part.group.add(x); part.lod.push(x); x.userData.part = part; }
    if (Math.abs(e.z1 - STREET_Z) > 2 || e.z1 - e.z0 < 3) continue;
    const box = elevator(e.u, e.v, STREET_Z, STREET_Z, { ...elT.dims, w: elT.dims.w + 0.6 }, elT.color, { side, stops: [STREET_Z] }, STREET_Z + elT.dims.door_h + 2); box.position.copy(m.position); box.userData.info = { t: 'Street landing', cls: 'estimated', refs: [], s: 'The house round the elevator on the sidewalk.' }; box.userData.at = [(at[0] + at[2]) / 2, (at[1] + at[3]) / 2]; m.userData.lift.step = beforeDoors({ u: e.u + m.position.x, v: e.v - m.position.z }, side, elT.dims.w / 2, WAIT, WIDE + BESIDE); part.group.add(box); onlyInPicture(part, box);
    const [du, dv] = [along === 'u' ? d : 0, along === 'v' ? d : 0]; landings.push({ first: host, lift: e, side, hole: [at[0] + du - 0.1, at[1] + dv - 0.1, at[2] + du + 0.1, at[3] + dv + 0.1] });
  }
  // a composed picture (tools/frame.mjs) shows some of the ways in: the sidewalk is laid for those, and the elevators inside its cut
  const pic = spec.picture, onShow = pic ? mine.filter(r => !r.ramp || Math.max(r.ramp.z0, r.ramp.z1) !== STREET_Z || pic.ways.includes(r.id)) : mine, rise = pic ? landings.filter(({ hole: h }) => overlap(h, pic.piece, -3)) : landings;
  const hallOf = f => { const z = Math.min(f.ramp.z0, f.ramp.z1), k = f.ramp.axis === 'u' ? 0 : 1, m = [(f.rect[0] + f.rect[2]) / 2, (f.rect[1] + f.rect[3]) / 2]; m[k] = f.ramp.z0 === z ? f.rect[k] - 1 : f.rect[k + 2] + 1; return mine.find(r => !r.ramp && Math.abs(r.z - z) < 1 && inside(r, ...m))?.id; };
  const easement = r => r.ramp && (!r.around || r.around === INDOORS) && spec.entrances.some(e => e.room === r.id && /Easement/.test(e.type)), ground = groundPieces(spec, onShow, rise);
  for (const p of ground) if (p.indoors = easement(p.first) && !p.ways.some(r => r.around && r.around !== INDOORS)) // a street stair beside it keeps them both outdoors
    p.rect = p.rect.map((x, i) => x + (`${'uv'[i % 2]}${i > 1 ? 1 : 0}` === highEnd(p.first) ? (i > 1 ? 1 : -1) * PIECE.lobby : 0));
  for (const p of pic?.eye ? ownStreet(oneWalk(ground, hallOf), pic.eye, rooms) : oneWalk(ground, hallOf)) {
    const part = parts.rooms.get(p.first.id); if (!part) continue;
    groundPiece(spec, part, p); wells(spec, part, p, onShow); if (p.indoors) lobby(spec, part, p); if (p.strip) { trees(part, p); if (!p.strip.bare) passersBy(spec, part, p); }
  }

  // ----- street lid with entrance openings -----
  {
    const street = rooms.find(r => r.kind === 'street');
    const lid = new Part('street', infoFrom('Street level', 'Streets drawn from the local grid; entrances from MTA data.', street.src));
    // the sidewalk opens over a street stair only until there is headroom under it
    const opened = street.holes.map(h => { const st = rooms.find(x => x.around && x.rect === h); return st ? Object.assign([...h], { ring: cornersOf(openingOf(runOf(st), st.ramp, typeOf(spec, 'entrance', st.around).dims)).map(q => turnedOut(st, ...q)) }) : h; });
    const f = lid.mesh(slab(ringOf(street), opened, STREET_Z, 2, P.sidewalk, P.concrete), 'ink', 30);
    f.userData.room = 'street'; floors.push(f);
    const SL = spec.view?.street_label || { u: ((spec.bounds?.[0] ?? 0) + (spec.bounds?.[2] ?? 0)) / 2, v: ((spec.bounds?.[1] ?? 0) + (spec.bounds?.[3] ?? 0)) / 2 };
    const plan = spec.street_plan;
    for (const [i, st] of spec.streets.entries()) {
      const [u0, v0, u1, v1] = st.rect;
      if (!plan) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(u1 - u0, v1 - v0), flat(P.road));
        // opaque and a hair apart: crossing roadways overlap without double-blending or z-fighting
        m.rotation.x = -Math.PI / 2; m.position.copy(V((u0 + u1) / 2, (v0 + v1) / 2, STREET_Z + 0.03 + i * 0.01)); m.renderOrder = 1;
        lid.mesh(m, null);
      }
      const o = lab(esc(st.name), 'street'); const vert = v1 - v0 > u1 - u0;
      o.position.copy(V(vert ? (u0 + u1) / 2 : SL.u, vert ? SL.v : (v0 + v1) / 2, 0.5)); o.userData.scale = 'street'; o.userData.part = lid;
      root.add(o); labels.push(o);
    }
    // the city's own roadway and curb lines where they are fetched (pipeline street_plan), else the layout's street rects
    if (plan) {
      const shape = ([outer, ...holes]) => Object.assign(new THREE.Shape(outer.map(([u, v]) => new THREE.Vector2(u, v))), { holes: holes.map(h => new THREE.Path(h.map(([u, v]) => new THREE.Vector2(u, v)))) });
      const g = new THREE.ShapeGeometry(plan.road.map(shape)); g.rotateX(-Math.PI / 2); g.translate(0, STREET_Z + 0.03, 0);
      const road = new THREE.Mesh(g, flat(P.road)); road.renderOrder = 1;
      road.userData.info = infoFrom('Roadway', 'Curb to curb, from the NYC Planimetric Database.', plan.src);
      lid.mesh(road, null);
      for (const c of plan.curbs) for (let k = 1; k < c.length; k++) lid.seg(V(c[k - 1][0], c[k - 1][1], STREET_Z + 0.06), V(c[k][0], c[k][1], STREET_Z + 0.06), 'thin');
    }
    // curbs, clipped at crossings
    if (!plan) for (const st of spec.streets) {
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
      if (rooms.some(r => r.id === e.room && r.around && r.around !== INDOORS)) continue; // it stands at its stair (sidewalk); a building's door has its own
      const where = `MTA entrance point (${e.type}) at ${e.lat.toFixed(5)}, ${e.lon.toFixed(5)}.${e.room ? ' Walkable in this drawing.' : ' Not yet connected in this drawing.'}`;
      // the record has no booth hours, so the globe colour is estimated: green, the common case
      const t = typeOf(spec, ...(e.type === 'Stair' ? ['entrance_globe', 'green'] : e.type === 'Station House' ? ['station_house', 'glass_pavilion'] : ['entrance_globe', 'door_globe']));
      const m = typed(entranceMarker(t, e.type === 'Stair'), t, `${where}${t.look === 'globe' ? ' Globe colour estimated: the MTA record has no booth hours.' : ''}`,
        { t: `Entrance: ${e.type}`, cls: e.src?.class || 'estimated', refs: e.src?.refs || [] });
      m.position.copy(V(e.u, e.v, e.z ?? STREET_Z)); ent.mesh(m, null);
    }
    ent.finish(); root.add(ent.group); parts.entrances = ent;
    // what stands over a deep station: its elevator house, drawn in the section and from the street; with the street lifted off, its outline only
    const land = new Part('land', null), mark = new Part('mark', null);
    for (const r of rooms) if (r.house) { const t = typeOf(spec, 'station_house', r.house); land.mesh(typed(lodge(r.rect, t), t), null); const [u0, v0, u1, v1] = r.rect, c = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]; c.forEach((p, i) => mark.inkPts.push(V(...p, 0), V(...c[(i + 1) % 4], 0))); }
    for (const p of [land, mark]) { p.finish(); root.add(p.group); parts[p.id] = p; }
  }

  // the player: yellow raincoat
  const youPart = new Part('you', { t: 'You', cls: 'artistic', s: 'Walk with WASD or click a floor.', refs: [] });
  const you = person(youPart, 0, 0, 0, { shirt: T.yellow, pants: '#2b2d42', hood: true }); youPart.finish(); root.add(youPart.group);

  root.traverse(o => { if (o.isMesh && !o.userData.fine) o.layers.enable(1); });
  return { root, parts, floors, slabs, walls: wallMeshes, panels, labels, npcs, rats, keeps, you, youPart, V };
}

// people caught mid-trip, for a picture (artistic; the app's own riders move, and these would only stand in the way there):
// on a street stair, and in the turnstiles with whoever comes behind. The MTA's count of turnstiles says how many.
const TRIP = { stair: [0.24, 0.54], lanes: 3, behind: [4, 6.5] }; // how far up a stair; a rider to every so many turnstiles; ft behind one another
const staged = (part, u, v, z, rot, seed) => { const g = person(part, u, v, z, { seed, rot }); g.visible = false; g.userData.staged = true; g.children[0].userData.base = z; return g; };
// no two of them the same figure while there are others left
const trip = new Set(), another = (seed, walks) => { if (trip.size > 16) trip.clear(); let s = seed; for (let i = 0; i < CROWD.looks && (trip.has(lookFor(s).id) || lookFor(s).stays || walks && lookFor(s).seated); i++) s++; trip.add(lookFor(s).id); return s; };
function climbers(spec, part, r) {
  const rnd = randFrom(`${r.id}-trip`), [u0, v0, u1, v1] = runOf(r), u = r.ramp.axis === 'u', E = r.kind === 'escalator' && typeOf(spec, ...r.type).dims, long = u ? u1 - u0 : v1 - v0, lo = Math.min(r.ramp.z0, r.ramp.z1);
  // an escalator carries one abreast, on steps that run level at both ends
  const onStep = k => { const flat = Math.min(E.flat_steps * E.step_depth, long * 0.2); return lo + Math.min(1, Math.max(0, (k * long - flat) / (long - 2 * flat))) * Math.abs(r.ramp.z1 - r.ramp.z0) + 0.3; };
  return TRIP.stair.map((k, i) => { const s = (r.ramp.z1 > r.ramp.z0 ? k : 1 - k) + (rnd() - 0.5) * 0.1, a = E ? 0.5 : i ? 0.3 : 0.7, at = turnedOut(r, ...(u ? [u0 + (u1 - u0) * s, v0 + (v1 - v0) * a] : [u0 + (u1 - u0) * a, v0 + (v1 - v0) * s])); return staged(part, ...at, E ? onStep(r.ramp.z1 > r.ramp.z0 ? s : 1 - s) : footZ(r, ...at), FACE[`${r.ramp.axis}${rnd() < 0.5 ? 0 : 1}`], another(Math.floor(rnd() * CROWD.looks), true)); });
}
function payers(part, r, fc, types, keep, walks, ways) {
  const t = types.turnstile, n = fc.devices.find(([id]) => id === 'turnstile')?.[1] || 0, rnd = randFrom(`${r.id}-gates`), out = [], from = (fc.line ? 0 : fc.from) + (fc.devices[0]?.[0] === 'emergency_gate' ? types.emergency_gate.dims.w + 0.6 : 0), across = fc.axis === 'u' || fc.line ? 'v' : 'u';
  for (let i = 0; i < n - 1; i += TRIP.lanes) {
    const a = from + (i + Math.floor(rnd() * Math.min(TRIP.lanes, n - 1 - i))) * t.dims.pitch + (t.dims.w + t.dims.pitch) / 2, way = rnd() < 0.6 ? 1 : -1;
    for (const off of [way * (rnd() - 0.5), -way * (TRIP.behind[0] + rnd() * (TRIP.behind[1] - TRIP.behind[0]))]) {
      const [u, v] = rowAt(fc, a, off), first = Math.abs(off) < 1; if (!first && (!clearOf(r, u, v, 1.5) || keep.slice(0, -1).some(k => overlap([u, v, u, v], k, 1.2)) || ways.some(k => overlap([u, v, u, v], k)))) continue;
      out.push(staged(part, u, v, r.z, FACE[`${across}${way > 0 ? 1 : 0}`], another(Math.floor(rnd() * CROWD.looks), walks))); out.at(-1).userData.paying = first;
    }
  }
  return out;
}
// the way a person turns to look out over a platform's edge
const seedOf = id => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 2147483646, 7) + 1;
const randFrom = id => { let s = seedOf(id); return () => (s = (s * 16807) % 2147483647) / 2147483647; };
const FACE = { u0: -Math.PI / 2, u1: Math.PI / 2, v0: 0, v1: Math.PI };
// everything in the room that is not its structure (typology family `amenity`, placed by place.js furnish)
function fill(spec, part, r, line, { grid = null, keep, wells, top, walls, panels = [], under = null, low = 0, steps = [] }) {
  const types = Object.values(spec.types.amenity || {}), rooms = spec.rooms;
  // the record counts a whole station: its rooms of the right kind share it evenly
  const share = t => {
    const has = q => t.place.on.includes(q.kind) && (t.place.where !== 'fare' || q.fare?.length), n = spec.amenities?.[r.line]?.[t.record_key];
    return n ? Math.ceil(n / rooms.filter(q => q.line === r.line && has(q)).length) : 0;
  };
  const signs = { routes: line.routes || [], color: line.color, colors: line.colors, text: line.station || '', top }, items = furnish(r, types, { grid, walls, keep, wells, share, top, doors: doorsOf(r, rooms), lanes: approach(r, spec.types.fare_control || {}), steps }).filter(i => !under || i.t.place.where !== 'hang' || !under(i.at.u, i.at.v, i.t.dims.w / 2) || r.z + i.t.dims.bottom + i.t.dims.h < low);
  const lights = items.filter(i => i.t.look === 'striplight');
  const put = (m, t, lod, h, mounted = false) => { whole(typed(part.mesh(m, null), t, t.record_key ? `The MTA counts ${spec.amenities[r.line][t.record_key]} at this station.` : ''), h); Object.assign(m.userData, { lod, cls: 'estimated', mounted }); for (const c of m.children) Object.assign(c.userData, { clipLift: h, info: m.userData.info, cls: 'estimated', mounted }); return m; };
  // a mesh for each kind of picture and way the walls face: art goes when the wall it hangs on is cut low
  const art = hang(r, Object.values(spec.types.wall_art || {}), { walls: walls || [], keep, behind: behindOf(items), seed: seedOf(r.id) });
  for (const t of new Set(art.map(i => i.t))) for (const [axis, n] of [['u', 1], ['u', -1], ['v', 1], ['v', -1]]) {
    const on = art.filter(i => i.t === t && i.at.axis === axis && i.at.n === n); if (!on.length) continue;
    const m = put(wallArt(t, on.map(i => i.at)), t, 2, t.dims.h + t.dims.bottom, true);
    m.userData.wallN = axis === 'u' ? [0, -n] : [-n, 0]; m.userData.hung = on.map(i => [i.at.u, i.at.v]); panels.push(m);
  }
  if (lights.length) put(mergeSolids(lights.map(i => amenity(i.t, i.at, { top }))), lights[0].t, 3, 0, true).userData.only = 'section'; // from above, a ceiling's lights would hang in mid-air
  for (const { t, at } of items) if (t.look !== 'striplight') { const m = put(amenity(t, at, signs), t, 2, top - r.z, !!t.dims.bottom); if (t.place.where.startsWith('fare')) Object.assign(m.userData, { sells: [at.u, at.v], queue: queueOf(t, at), body: footOf(t, at), turned: (at.axis === 'u' ? -at.n : at.n) < 0, hides: behindOf([{ t, at }])[0] }); }
}
const mergeSolids = ms => { const m = ms[0]; m.geometry = mergeGeometries(ms.map(x => x.geometry)); return m; };

// a mesh's plan footprint [u0, v0, u1, v1] (spec u, v from three x, -z)
const footprint = m => { m.geometry.computeBoundingBox(); m.updateMatrix(); const b = m.geometry.boundingBox.clone().applyMatrix4(m.matrix); return [b.min.x, -b.max.z, b.max.x, -b.min.z]; };
function platformDetails(spec, part, r, line, npcs, rats, shell, colT, grid, keep, wells, open) {
  const T = (f, id) => typeOf(spec, f, id), edgeT = T('platform_edge', 'tactile_24');
  const signT = T('sign', line.sign), binT = T('bin', 'platform_bin'), benchT = T('bench', 'oak_1973');
  const [u0, v0, u1, v1] = r.rect, { along, back } = grid, z = r.z, run = along ? 'v' : 'u';
  // columns stop under what they carry: a canopy's top is its own
  const el = shell && line.el && T('elevated', line.el), { top: lid, low } = el ? shelter(spec, r, shell, el) : { top: shell ? shell.ceil : z + 12, low: [] }, top = lid - (el ? el.dims.canopy_t : 0), cols = grid.pts;
  const under = (u, v, m = 1) => low.some(q => overlap([u, v, u, v], q, m)); // beneath a room built low across the platform
  // `mounted`: part of the surface it sits on (an edge strip in the floor, a plate on a column), never an overlap
  for (const e of r.edge || []) whole(typed(part.mesh(platformEdge(r.rect, e, z, edgeT.dims), null), edgeT), 0.5).userData.mounted = true;
  // a sign type with a `band` paints the column behind its plates (IRT: a cream band round the shaft)
  const band = signT.band && line.station && { z0: signT.dims.bottom - signT.dims.band, z1: signT.dims.bottom + signT.dims.h + signT.dims.band, color: signT.band };
  for (const [cs, top_] of [[cols.filter(c => !under(...c)), top], [cols.filter(c => under(...c)), shell ? shell.ceil : top]]) if (cs.length) typed(part.mesh(columns(cs, z, top_, colT.look, colT.dims.w, line.paint?.columns || P.steelDark, run, band), null), colT, line.paint_src?.columns.note).userData.lod = 1.6;
  const cw = colT.dims.w / 2; keep.push(...cols.map(([u, v]) => [u - cw, v - cw, u + cw, v + cw]));
  // station-name plates on every `every`th column, both faces across the platform, at the sign type's height
  const signName = line.station, every = signT.dims.every;
  if (signName) for (const [i, [cu, cv]] of cols.entries()) {
    if (i % every !== every >> 1 || under(cu, cv) && z + signT.dims.bottom + signT.dims.h > shell.ceil) continue; // no plate where the ceiling is lower than it
    const e = (r.edge || []).find(e => Math.abs((e[0] === 'u' ? cu : cv) - ({ u0, u1, v0, v1 })[e]) < back + 1); if (!e) continue;
    const sg = columnSign(cu, cv, z + signT.dims.bottom, e[0], signName, signT.dims, columnDepth(colT.look, colT.dims.w));
    // a plate is cut with its column, never left floating over a cut shaft
    const sm = typed(part.mesh(sg.children[0], null), signT, `Reads "${signName}".`); sm.userData.lod = 3; sm.userData.mounted = true; // unreadable smaller
    keep.push(footprint(sm));
  }
  // bins: standard on every platform (fittings.json bin.platform, R-bins), at bay centres, positions estimated; benches
  // only where a source shows them (r.benches), never assumed (inference.md), one bay over
  const mid = along ? (u0 + u1) / 2 : (v0 + v1) / 2, { pitch, first } = binT.dims;
  for (const [u, v] of inBays(grid, mid, pitch, first, keep)) {
    const cm = whole(typed(part.mesh(bin(u, v, z, binT.dims, binT.color), null), binT, 'Position estimated, mid-bay.'), binT.dims.h);
    cm.userData.cls = 'estimated'; cm.userData.lod = 2.5; keep.push(footprint(cm));
  }
  if (r.benches) for (const [u, v] of inBays(grid, mid, pitch, first + grid.pitch, keep)) {
    const bm = whole(typed(part.mesh(bench(u, v, z, run, benchT.dims), null), benchT), benchT.dims.back_h);
    bm.userData.cls = 'sourced'; bm.userData.lod = 2.5; keep.push(footprint(bm));
  }
  fill(spec, part, r, line, { grid, keep, wells, top, walls: [], under: low.length ? under : null, low: shell?.ceil });
  // people: anywhere on the platform that's free
  const rnd = randFrom(r.id), L = grid.a1 - grid.a0, W = along ? u1 - u0 : v1 - v0; let clear = [(u0 + u1) / 2, (v0 + v1) / 2];
  for (let k = 0; k < Math.ceil(L / CROWD.platform_per * busy(spec)); k++) {
    const s = grid.a0 + 20 + rnd() * (L - 40), c = mid + (rnd() - 0.5) * (W - 5), [pu, pv] = along ? [c, s] : [s, c];
    if (keep.some(k => overlap([pu, pv, pu, pv], k, 1.5)) || open.some(k => overlap([pu, pv, pu, pv], k))) continue;
    keep.push([pu, pv, pu, pv]); clear = [pu, pv];
    const e = (r.edge || [])[Math.floor(rnd() * (r.edge?.length || 1))];
    npcs.push(person(part, pu, pv, z, { seed: whoIn(spec, r, Math.floor(rnd() * CROWD.looks)), rot: e && rnd() < 0.7 ? FACE[e] + rnd() - 0.5 : rnd() * 6 }));
  }
  if (r.edge?.length && rnd() < CROWD.rat) for (let k = 0; k < 8; k++) {
    const s = grid.a0 + 20 + rnd() * (L - 40 - CROWD.rat_run), at = x => (along ? [mid, x] : [x, mid]), [a, b] = [at(s), at(s + CROWD.rat_run)];
    if (keep.some(q => overlap([...a, ...b], q, 0.5))) continue;
    const g = person(part, ...a, z, { look: dress('pizzarat', k) }); g.userData.run = [a, b].map(([u, v]) => ({ u, v, z })); rats.push(g); break;
  }
  if (r.edge?.length) for (let k = 0; k < CROWD.aboard; k++) npcs.push(person(part, ...clear, z, { seed: whoIn(spec, r, Math.floor(rnd() * CROWD.looks)), aboard: true }));
}
