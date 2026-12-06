// Shared drawing kit: palette, line weights, textures and provenance-tagged geometry helpers.
import * as THREE from 'three';
import { T } from './theme.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';

export const P = {
  ink: T.ink, paper: T.bg, cap: '#fbfbfa',
  tile: '#efe9dc', tileLine: '#d3cab8', teal: '#2f6f68', tealDark: '#24564f',
  floor: '#c2bfb6', floorLine: '#a6a299', edge: T.yellow, concrete: '#c8c7c2', concreteDark: '#a7a6a0',
  trough: '#6a655e', tie: '#6b4f3a', rail: '#a4a9ad', cover: '#b2976c',
  soil: '#c9a26a', soilDot: '#a87f4a', rock: '#7d8d7e', rockLine: '#5d6b5f',
  asphalt: '#6e6b67', stripe: '#f3efe6', sidewalk: '#dcdcd8', curb: '#b9b9b4',
  steel: '#d6d9db', steelDark: '#b4b9bd', glass: '#33424d', bullet: '#00933c', globe: '#4fae5c',
  wood: '#b07a45', can: '#4d5257', rat: '#8d8780', puddle: '#9fb3bd', land: '#fdfdfc',
  skin: ['#e9c39b', '#c98e62', '#8d5a3b', '#f1d2b4', '#5e3b26'],
  cloth: ['#e07a5f', '#e0b04a', '#3d5a80', '#2f6f68', '#7a8450', '#8e5572', '#f0e6d2', '#4a4e69', '#c44536', '#2b2d42'],
};

// ---------- line weights: bold silhouette, medium structure, thin detail ----------
export const lineMats = [];
export function lineMat(width, opts = {}) {
  const m = new LineMaterial({ color: P.ink, linewidth: width, transparent: true, ...opts });
  lineMats.push(m);
  return m;
}
export const L = {
  BOLD: lineMat(2.0),
  INK: lineMat(1.1),
  THIN: lineMat(0.55),
  DASH_BOLD: lineMat(2.0, { dashed: true, dashSize: 0.7, gapSize: 0.55 }),
  DASH: lineMat(1.1, { dashed: true, dashSize: 0.7, gapSize: 0.55 }),
  FAINT: lineMat(0.55, { opacity: 0.16 }),
};
const DASHED_OF = new Map([[L.BOLD, L.DASH_BOLD], [L.INK, L.DASH], [L.THIN, L.DASH]]);

// ---------- textures (one tile = `cell` feet) ----------
export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
function lcg(s) { return () => ((s = (s * 16807) % 2147483647) / 2147483647); }
export const TEX = {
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
  // floor types (library/typology.json floor family): one texture per look
  granite: { cell: 4, tex: canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#b9b8b3'; g.fillRect(0, 0, w, h);
    const rnd = lcg(11); for (let i = 0; i < 500; i++) { g.fillStyle = rnd() < 0.5 ? '#9d9c97' : '#d3d2cc'; g.fillRect(rnd() * w, rnd() * h, 1.5, 1.5); }
    g.strokeStyle = '#8f8e89'; g.lineWidth = 2;
    for (let k = 0; k <= 2; k++) { g.beginPath(); g.moveTo(k * 64, 0); g.lineTo(k * 64, h); g.stroke(); g.beginPath(); g.moveTo(0, k * 64); g.lineTo(w, k * 64); g.stroke(); }
  }) },
  porcelain: { cell: 2, tex: canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#d9d6ce'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#bdb8ad'; g.lineWidth = 2;
    for (let k = 0; k <= 4; k++) { g.beginPath(); g.moveTo(k * 32, 0); g.lineTo(k * 32, h); g.stroke(); g.beginPath(); g.moveTo(0, k * 32); g.lineTo(w, k * 32); g.stroke(); }
  }) },
  terrazzo: { cell: 6, tex: canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#cfcac0'; g.fillRect(0, 0, w, h);
    const rnd = lcg(5), chips = ['#8e877b', '#f1eee8', '#a89e8c', '#6f6a62'];
    for (let i = 0; i < 260; i++) { g.fillStyle = chips[i % 4]; g.beginPath(); g.arc(rnd() * w, rnd() * h, 0.8 + rnd() * 1.4, 0, 7); g.fill(); }
    g.strokeStyle = '#b3ada1'; g.lineWidth = 1; g.strokeRect(0.5, 0.5, w - 1, h - 1); // divider strips
  }) },
  marble: { cell: 6, tex: canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#f3f1ec'; g.fillRect(0, 0, w, h);
    const rnd = lcg(3); g.strokeStyle = '#d9d5cc'; g.lineWidth = 1.2;
    for (let i = 0; i < 5; i++) { let x = rnd() * w, y = 0; g.beginPath(); g.moveTo(x, y); while (y < h) { x += (rnd() - 0.5) * 18; y += 10; g.lineTo(x, y); } g.stroke(); }
    g.strokeStyle = '#e2ded6'; g.lineWidth = 1.5; g.strokeRect(0.5, 0.5, w - 1, h - 1);
  }) },
  soil: { cell: 6, tex: canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = P.soil; g.fillRect(0, 0, w, h);
    const rnd = lcg(7); g.fillStyle = P.soilDot;
    for (let i = 0; i < 90; i++) { g.beginPath(); g.arc(rnd() * w, rnd() * h, 1 + rnd() * 1.6, 0, 7); g.fill(); }
    g.strokeStyle = P.soilDot; g.lineWidth = 1.5;
    for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(rnd() * w, rnd() * h, 5 + rnd() * 4, 3 + rnd() * 2, rnd() * 3, 0, 7); g.stroke(); }
  }) },
  rock: { cell: 8, tex: canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = P.rock; g.fillRect(0, 0, w, h);
    g.strokeStyle = P.rockLine; g.lineWidth = 2;
    for (let k = -h; k < w; k += 16) { g.beginPath(); g.moveTo(k, h); g.lineTo(k + h, 0); g.stroke(); }
  }) },
  asphalt: { cell: 10, tex: canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = P.asphalt; g.fillRect(0, 0, w, h);
    const rnd = lcg(3); g.fillStyle = '#7a7772';
    for (let i = 0; i < 40; i++) g.fillRect(rnd() * w, rnd() * h, 2, 2);
  }) },
  sidewalk: { cell: 5, tex: canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = P.sidewalk; g.fillRect(0, 0, w, h);
    g.strokeStyle = P.curb; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, h - 2);
  }) },
};

const SHADE = [0.80, 0.80, 1.0, 0.66, 0.91, 0.91]; // +x -x +y -y +z -z

export function faceMat(color, texKey, repU, repV, shade) {
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(shade), transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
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

export function addOutline(mesh, mat = L.INK, angle = 25) {
  const g = new LineSegmentsGeometry().fromEdgesGeometry(new THREE.EdgesGeometry(mesh.geometry, angle));
  const l = new LineSegments2(g, mat);
  l.computeLineDistances();
  l.userData.mat = mat;
  mesh.add(l);
  return l;
}

export function segLines(points, mat = L.THIN) {
  const l = new LineSegments2(new LineSegmentsGeometry().setPositions(points.flatMap(p => [p.x, p.y, p.z])), mat);
  l.computeLineDistances();
  return l;
}

// A Kit draws provenance-tagged geometry into a group.
export class Kit {
  constructor(parent) { this.parent = parent; this.registry = []; this.info = null; this.seed = 12; }
  rnd() { return ((this.seed = (this.seed * 16807) % 2147483647) / 2147483647); }
  pick(a) { return a[Math.floor(this.rnd() * a.length)]; }
  tag(mesh, cls, info, parent) {
    mesh.userData.cls = cls;
    mesh.userData.info = info || this.info;
    (parent || this.parent).add(mesh);
    this.registry.push(mesh);
    return mesh;
  }
  // Axis-aligned box from extents; faces: {px,nx,py,ny,pz,nz: color | {color, tex}}
  B(x0, x1, y0, y1, z0, z1, color, opt = {}) {
    const w = x1 - x0, h = y1 - y0, d = z1 - z0;
    const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    const mats = ['px', 'nx', 'py', 'ny', 'pz', 'nz'].map((k, i) => {
      let f = (opt.faces && opt.faces[k]) || { color, tex: opt.tex };
      if (typeof f === 'string') f = { color: f };
      return faceMat(f.color || color, f.tex, dims[i][0], dims[i][1], opt.flat ? 1 : SHADE[i]);
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats);
    mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    if (opt.outline !== false) addOutline(mesh, opt.line || L.INK);
    return this.tag(mesh, opt.cls || 'derived', opt.info, opt.parent);
  }
  cyl(x, y0, y1, z, r, color, opt = {}) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(opt.rTop ?? r, r, y1 - y0, opt.seg || 14), faceMat(color, null, 1, 1, 0.95));
    mesh.position.set(x, (y0 + y1) / 2, z);
    addOutline(mesh, opt.line || L.THIN, 40);
    return this.tag(mesh, opt.cls || 'artistic', opt.info, opt.parent);
  }
  ball(x, y, z, r, color, opt = {}) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 10), faceMat(color, null, 1, 1, 1));
    mesh.position.set(x, y, z);
    const hull = new THREE.Mesh(new THREE.SphereGeometry(r * 1.13, 16, 10), new THREE.MeshBasicMaterial({ color: P.ink, side: THREE.BackSide, transparent: true }));
    hull.userData.isHull = true;
    mesh.add(hull);
    return this.tag(mesh, opt.cls || 'artistic', opt.info, opt.parent);
  }
  plane(w, h, draw, px = 64) {
    const tex = canvasTex(Math.round(w * px), Math.round(h * px), draw);
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide });
    m.userData.base = m.color.clone();
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  }
}

// Truth mode: fade artistic, lighten + dash estimated, grey derived, keep sourced.
export function applyTruth(registry, on) {
  const grey = new THREE.Color('#d9d4c8'), white = new THREE.Color('#ffffff');
  for (const mesh of registry) {
    const cls = mesh.userData.cls;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      const base = m.userData.base || m.color;
      m.color.copy(base); m.opacity = 1;
      if (!on) continue;
      if (cls === 'artistic') m.opacity = 0.14;
      else if (cls === 'estimated') m.color.lerp(white, 0.55);
      else if (cls === 'derived') m.color.lerp(grey, 0.45);
    }
    for (const ch of mesh.children) {
      if (ch.isLineSegments2 && ch.userData.mat) {
        const base = ch.userData.mat;
        ch.material = !on ? base : cls === 'artistic' ? L.FAINT : cls === 'estimated' ? (DASHED_OF.get(base) || base) : base;
      }
      if (ch.userData.isHull) ch.material.opacity = on && cls === 'artistic' ? 0.12 : 1;
    }
  }
}
