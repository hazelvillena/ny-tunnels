// Whole-NYC layer: land, every track at estimated depth (exaggerated), stations as mapped / not-yet-mapped markers.
import * as THREE from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { P, lineMat, segLines, L, canvasTex } from './ink.js';
import { T } from './theme.js';
import { createSea } from './render/sea.js';
import { createGround } from './render/ground.js';
import { depthKnown } from './data/depth.js';
import { ROUTE_ALIAS } from './data/routes.js';

export { ROUTE_ALIAS };
// stations drawn in a walkable complex, keyed by stop id → complex id; filled from data/complexes/index.json
export const MAPPED = {};
export const IN_PROGRESS = new Set([]);

function dotTex(fill, ring = P.ink, size = 64) {
  return canvasTex(size, size, (g, w) => {
    g.clearRect(0, 0, w, w);
    g.fillStyle = ring; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 1, 0, 7); g.fill();
    g.fillStyle = fill; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 9, 0, 7); g.fill();
  });
}

export function buildCity(data) {
  const root = new THREE.Group();          // not scaled
  const exag = new THREE.Group();          // scaled in Y by the depth exaggeration
  root.add(exag);
  const labels = [];
  const trackMats = [];

  // ---- land: fill (x-ray veil over the underground) + inked coast ----
  const land = new THREE.Group();
  root.add(land);
  const coastMat = L.INK.clone(); coastMat.transparent = true;
  const fillMat = new THREE.MeshBasicMaterial({ color: P.land, transparent: true, opacity: 0.62, depthWrite: false, side: THREE.DoubleSide });
  for (const ring of data.land) {
    const shape = new THREE.Shape(ring.pts.map(([x, y]) => new THREE.Vector2(x, y)));
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, fillMat);
    m.renderOrder = 5;
    land.add(m);
    const pts = [];
    for (let i = 0; i < ring.pts.length - 1; i++) {
      const [ax, ay] = ring.pts[i], [bx, by] = ring.pts[i + 1];
      pts.push(new THREE.Vector3(ax, 0, -ay), new THREE.Vector3(bx, 0, -by));
    }
    const coast = segLines(pts, coastMat);
    coast.renderOrder = 6;
    land.add(coast);
  }
  // the water, and the ground across it: bare paper with a quiet coast, so only water carries the dots
  const across = data.neighbors || [], sea = createSea(data.land, across, T.shade);
  land.add(sea.mesh);
  const farMat = new THREE.MeshBasicMaterial({ color: T.bg, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const farCoast = lineMat(0.7, { color: P.curb });
  for (const { pts } of across) {
    const m = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)))).rotateX(-Math.PI / 2), farMat);
    m.renderOrder = 4.2; land.add(m);
    const c = segLines(pts.slice(1).flatMap(([x, y], i) => [new THREE.Vector3(pts[i][0], 0, -pts[i][1]), new THREE.Vector3(x, 0, -y)]), farCoast);
    c.renderOrder = 4.4; land.add(c);
  }
  const ground = createGround(root, { street: P.street, park: P.park, dot: P.leaf });
  const boroLabels = { Manhattan: [9000, 30000], Brooklyn: [20000, -25000], Queens: [52000, 12000], Bronx: [30000, 62000], 'Staten Island': [-45000, -45000] };
  for (const [name, [x, y]] of Object.entries(boroLabels)) {
    const d = document.createElement('div'); d.className = 'boro'; d.textContent = name;
    const o = new CSS2DObject(d); o.position.set(x, 0, -y); root.add(o); labels.push(o);
  }

  // ---- tracks: inked underlay + route colour ----
  const routeById = {};
  for (const r of data.routes) {
    routeById[r.id] = r;
    // the ink underlay never writes depth, so the colour line drawn over it can't z-fight (landing jitter).
    // Both draw after the land veil, so routes keep their full MTA colour instead of fading under the ground.
    const col = lineMat(2.6, { color: r.color });
    const under = lineMat(3.8, { color: P.ink, depthWrite: false }); under.userData.edge = 1.2;
    trackMats.push(col, under);
    for (const ln of r.lines) {
      const pos = ln.flatMap(([x, y, z]) => [x, z, -y]);
      const g = new LineGeometry(); g.setPositions(pos);
      const a = new Line2(g, under); a.renderOrder = 7; exag.add(a);
      const b = new Line2(g, col); b.renderOrder = 8; exag.add(b);
    }
  }

  // ---- stations: plumb lines to the street + markers ----
  const drops = [];
  const sets = { drawn: [], progress: [], todo: [], doc: [] };
  for (const s of data.stations) {
    const p = new THREE.Vector3(s.x, s.z, -s.y);
    drops.push(p, new THREE.Vector3(s.x, 0, -s.y));
    const k = MAPPED[s.id] ? 'drawn' : IN_PROGRESS.has(s.id) ? 'progress' : 'todo';
    sets[k].push(s);
    if (depthKnown(s)) sets.doc.push(s);
  }
  const dropMat = lineMat(0.7, { color: '#8d877c', opacity: 0.6 });
  trackMats.push(dropMat);
  exag.add(segLines(drops, dropMat));
  const ptsFor = (list, tex, size) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(s => [s.x, s.z, -s.y]), 3));
    const m = new THREE.PointsMaterial({ size, sizeAttenuation: false, map: tex, transparent: true, alphaTest: 0.4, depthTest: false });
    const pts = new THREE.Points(g, m); pts.renderOrder = 10; pts.userData.list = list;
    exag.add(pts);
    return pts;
  };
  const markers = [
    // most stations are drawn inside, so those stay plain and the few still to draw are the ones marked
    ptsFor(sets.todo, dotTex(T.rule, T.quiet), 7),
    ptsFor(sets.progress, dotTex('#f6d36b'), 10),
    ptsFor(sets.drawn, dotTex(T.paper), 8),
  ];


  // the map draws bolder as you come near: far out the stops crowd, so the dots shrink and the lines stay in sight; close
  // over a neighbourhood a line is a band you can follow and a stop is a ring you can press. ft a px → times its usual size
  const BOLD = [[320, 0.4, 1], [160, 1, 1], [40, 1.15, 1.1], [15, 1.5, 1.6], [4, 2.4, 2.9]]; // [ft a px, stops, lines]
  const sizes = markers.map(m => m.material.size), widths = trackMats.map(m => m.linewidth);
  const bold = ftPerPx => {
    const i = Math.max(1, BOLD.findIndex(b => ftPerPx >= b[0])), [a, b] = ftPerPx < BOLD.at(-1)[0] ? [BOLD.at(-1), BOLD.at(-1)] : [BOLD[i - 1], BOLD[i]];
    const k = a === b ? 0 : Math.min(1, Math.max(0, Math.log(a[0] / ftPerPx) / Math.log(a[0] / b[0]))), at = j => a[j] + (b[j] - a[j]) * k;
    markers.forEach((m, j) => { m.material.size = sizes[j] * at(1); });
    // the ink shows the same hair either side however wide the colour is
    trackMats.forEach((m, j) => { m.linewidth = m.userData.edge ? widths[j - 1] * at(2) + m.userData.edge : widths[j] * at(2); });
  };
  const complexes = new Set(data.stations.map(s => s.complex)).size;
  return { root, exag, land, sea, fillMat, coastMat, farMats: [farMat, farCoast], labels, trackMats, markers, bold, ground, routeById, stats: { complexes, stations: data.stations.length, routes: data.routes.length, doc: sets.doc.length } };
}
