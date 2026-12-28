// Shared drawing kit: palette, line weights, textures and provenance-tagged geometry helpers.
import * as THREE from 'three';
import { T } from './theme.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';

export const P = {
  ink: T.ink, paper: T.bg, cap: '#fbfbfa', cut: T.cut,
  tile: '#efe9dc', tileLine: '#d3cab8', teal: '#2f6f68', tealDark: '#24564f',
  floor: '#f0d0a4', edge: T.yellow, concrete: '#d3cfc6', concreteDark: '#b3b3b0',
  trough: '#343c6b', tie: '#6b4f3a', rail: '#a4a9ad', cover: '#b2976c',
  soil: '#e4bd78', soilDot: '#a87f4a', rock: '#8f97b4', rockLine: '#5d6b5f',
  asphalt: '#6e6b67', road: '#b3ada2', stripe: '#f3efe6', sidewalk: '#dcdcd8', curb: '#b9b9b4',
  steel: '#d6d9db', steelDark: '#b4b9bd', glass: '#33424d',
  wood: '#b07a45', can: '#4d5257', rat: '#8d8780', puddle: '#9fb3bd', land: '#fdfdfc', street: '#dcdcd7', park: '#e3ead6', leaf: '#5f7d49',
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

// ---------- floors: a material (library/typology.json floor family `look`) in the station's own colours ----------
const FT = 32; // px a foot
const mix = (hex, k) => '#' + new THREE.Color(hex).lerp(new THREE.Color(k > 0 ? '#ffffff' : '#3a3550'), Math.abs(k)).getHexString();
// a field of w × h ft pieces, each a hair lighter or darker than the next; `off` shifts every other row; `of` gives a piece its colour
const pieces = (g, S, w, h, off, joint, of) => {
  const rnd = lcg(17), nr = Math.round(S / (h * FT));
  for (let r = 0; r < nr; r++) for (let k = -1; k * w * FT < S; k++) {
    const x = (k + (r % 2) * off) * w * FT, c = of(k, r);
    g.fillStyle = mix(c, (rnd() - 0.5) * 0.12); g.fillRect(x, r * h * FT, w * FT + 1, h * FT + 1);
    g.strokeStyle = mix(c, joint); g.lineWidth = 1.5; g.strokeRect(x, r * h * FT, w * FT, h * FT);
  }
};
const chips = (g, S, n, colors, r0, r1) => {
  const rnd = lcg(5);
  for (let i = 0; i < n; i++) { g.fillStyle = colors[i % colors.length]; g.beginPath(); g.arc(rnd() * S, rnd() * S, r0 + rnd() * (r1 - r0), 0, 7); g.fill(); }
};
// a `panel` colour frames the field every 8 ft, one piece wide
const framed = (c, panel) => (k, r) => panel && (k === 0 || r === 0) ? panel : c;
export const FLOOR = {
  concrete: { cell: 8, draw: (g, S, c) => { pieces(g, S, 4, 4, 0, -0.32, () => c); chips(g, S, 90, [mix(c, -0.14), mix(c, 0.25)], 0.5, 1.3); } },
  granite: { cell: 6, draw: (g, S, c) => { pieces(g, S, 2, 2, 0, -0.35, () => c); chips(g, S, 900, [mix(c, -0.28), mix(c, 0.45), mix(c, -0.14)], 0.5, 1.2); } },
  tile: { cell: 8, draw: (g, S, c, panel) => pieces(g, S, 1, 1, 0, -0.25, framed(c, panel)) },
  porcelain: { cell: 4, draw: (g, S, c, panel) => pieces(g, S, 0.5, 0.5, 0, -0.2, framed(c, panel)) },
  brick: { cell: 4, draw: (g, S, c) => pieces(g, S, 2 / 3, 1 / 3, 0.5, -0.3, () => c) },
  terrazzo: { cell: 6, draw: (g, S, c) => { g.fillStyle = c; g.fillRect(0, 0, S, S); chips(g, S, 700, [mix(c, -0.35), mix(c, 0.6), mix(c, -0.18), mix(c, 0.3)], 0.8, 2.4); g.strokeStyle = mix(c, -0.3); g.lineWidth = 2; g.strokeRect(1, 1, S - 2, S - 2); } },
  marble: { cell: 6, draw: (g, S, c) => {
    g.fillStyle = c; g.fillRect(0, 0, S, S);
    const rnd = lcg(3); g.strokeStyle = mix(c, -0.14); g.lineWidth = 1.6;
    for (let i = 0; i < 5; i++) { let x = rnd() * S, y = 0; g.beginPath(); g.moveTo(x, y); while (y < S) { x += (rnd() - 0.5) * 30; y += 15; g.lineTo(x, y); } g.stroke(); }
    g.strokeStyle = mix(c, -0.1); g.lineWidth = 2; g.strokeRect(1, 1, S - 2, S - 2);
  } },
};
const floors = new Map();
export function floorTex(look, color, panel) {
  const key = `${look}|${color}|${panel || ''}`, f = FLOOR[look];
  if (!floors.has(key)) floors.set(key, { cell: f.cell, tex: canvasTex(f.cell * FT, f.cell * FT, (g, w) => f.draw(g, w, color, panel)) });
  return floors.get(key);
}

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
