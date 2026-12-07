// Whole-NYC layer: land, every track at estimated depth (exaggerated), stations as mapped / not-yet-mapped markers.
import * as THREE from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { P, lineMat, segLines, L, canvasTex } from './ink.js';
import { depthOf, depthKnown } from './data/depth.js';

export const ROUTE_ALIAS = { GS: 'S', FS: 'S', H: 'S', SI: 'SIR', FX: 'F', '6X': '6', '7X': '7' };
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
    const under = lineMat(3.8, { color: P.ink, depthWrite: false });
    const col = lineMat(2.6, { color: r.color });
    trackMats.push(under, col);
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
    ptsFor(sets.todo, dotTex('#ffffff'), 7),
    ptsFor(sets.progress, dotTex('#f6d36b'), 10),
    ptsFor(sets.drawn, dotTex(P.edge), 15),
  ];
  markers[2].visible = false; // drawn stations are shown by their complex pin (ui/pins.js)

  // known depths (published or from MTA records) get labels: the hard facts in the system
  for (const s of sets.doc) {
    const d = document.createElement('div'); d.className = 'clab doc';
    d.innerHTML = `${s.name}<small>${s.z > 0 ? '+' : '−'}${Math.abs(s.z)} ft, ${depthOf(s).word}</small>`;
    const o = new CSS2DObject(d); o.position.set(s.x, s.z, -s.y); o.center.set(-0.08, 0.5); o.userData.detail = true; exag.add(o); labels.push(o);
  }

  const complexes = new Set(data.stations.map(s => s.complex)).size;
  return { root, exag, land, fillMat, coastMat, labels, trackMats, markers, routeById, stats: { complexes, stations: data.stations.length, routes: data.routes.length, doc: sets.doc.length } };
}
