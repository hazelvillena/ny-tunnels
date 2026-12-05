// Hero chunk: Fulton St (4 5) platform as an inked isometric cutaway.
// Local units: feet. Y up, 0 = street. +X runs along Broadway (compass bearing ~30 deg), +Z across it.
import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { P, L, Kit, addOutline, segLines } from './ink.js';
import { SRC } from './sources.js';

export const INFO = {
  station: { t: 'Fulton St (4 5) station box', cls: 'sourced', s: 'Station, line and opening year (1905): MTA station data and Wikipedia. Two tracks, two side platforms.', src: ['mta-stations', 'mta-gtfs'] },
  dims: { t: 'Platform and track layout', cls: 'derived', s: 'Widths use typical 1904–08 IRT dimensions (about 12 ft platforms, 13 ft track bays). Not measured at this station yet.', src: [] },
  depth: { t: 'Depth below Broadway', cls: 'estimated', s: 'About 22 ft to platform, 26 ft to top of rail. Rule: 1905 cut-and-cover IRT. No published figure for this station yet.', src: [] },
  soil: { t: 'Soil and fill', cls: 'estimated', s: 'Fill and glacial soil over Manhattan schist. Thickness will be read from the USGS bedrock-surface map in Phase 2.', src: ['usgs-dr1176'] },
  rock: { t: 'Manhattan schist (rock line)', cls: 'estimated', s: 'Drawn at about 34 ft as a placeholder. USGS DR1176 gives the real bedrock surface; Phase 2 replaces this.', src: ['usgs-dr1176'] },
  plaque: { t: 'Steamboat plaques', cls: 'sourced', s: 'Fulton St IRT walls carry plaques of Robert Fulton’s steamboat. Their design and spacing here are drawn, not traced.', src: [] },
  train: { t: '4 train (R142-type cars)', cls: 'derived', s: 'R142 cars run on the 4: 51 ft long, 8 ft 9 in wide (Wikipedia rolling stock table). Drawn simplified.', src: ['wiki-rolling-stock', 'mta-rolling-stock'] },
  street: { t: 'Broadway at street level', cls: 'derived', s: 'Street above the station, placed from the GTFS station position. Lanes simplified.', src: ['mta-gtfs'] },
  entrance: { t: 'Street stair and green globes', cls: 'derived', s: 'Real entrance positions come from the MTA Entrances and Exits dataset in Phase 1. One stair is placed here for the drawing.', src: ['mta-entrances'] },
  life: { t: 'People, benches, trash, rats', cls: 'artistic', s: 'Atmosphere only. Not a claim about this station.', src: [] },
};

export function buildFulton() {
  const group = new THREE.Group();
  const kit = new Kit(group);
  const B = kit.B.bind(kit);
  const labels = [];
  const walkSurfaces = [];
  const npcs = [];

  const X0 = -60, X1 = 60, CUT = -10, NEAR_CUT = -18;
  const PLAT = -22, RAIL = -26, PIT = -27, ROCK = -34, BOTTOM = -42;
  const ZF = -30, ZN = 30, T1 = 9.5, T2 = -9.5;
  const PA = [16, 28], PB = [-28, -16];
  const LX1 = -30;

  // ===== earth (bold silhouette) =====
  kit.info = INFO.soil;
  B(X0, X1, BOTTOM, ROCK, ZF - 20, ZN + 6, P.rock, { tex: 'rock', cls: 'estimated', info: INFO.rock, line: L.BOLD });
  B(X0, X1, ROCK, PIT, ZF, ZN, P.soil, { tex: 'soil', cls: 'estimated', line: L.BOLD });
  B(X0, X1, ROCK, -1, ZF - 20, ZF, P.soil, { tex: 'soil', cls: 'estimated', line: L.BOLD });
  B(X0, X1, ROCK, NEAR_CUT, ZN, ZN + 6, P.soil, { tex: 'soil', cls: 'estimated', line: L.BOLD });

  // ===== street =====
  kit.info = INFO.street;
  B(X0, X1, -1, 0.5, ZF - 20, ZF - 4, P.sidewalk, { tex: 'sidewalk', faces: { px: { color: P.concrete }, pz: P.curb }, line: L.BOLD });
  const lid = new THREE.Group();
  group.add(lid);
  B(X0, LX1, CUT, -8, ZF, ZN + 6, P.concrete, { cls: 'estimated', info: INFO.depth, parent: lid, faces: { px: P.cap }, line: L.BOLD });
  B(X0, LX1, -8, -1, ZF, ZN + 6, P.soil, { tex: 'soil', cls: 'estimated', info: INFO.soil, parent: lid, line: L.BOLD });
  B(X0, LX1, -1, 0, ZF - 4, ZN + 6, P.asphalt, { tex: 'asphalt', parent: lid, faces: { px: P.concreteDark, pz: P.concreteDark }, line: L.BOLD });
  for (let x = X0 + 2; x < LX1 - 2; x += 8) B(x, x + 4, 0, 0.06, 7.6, 8.4, P.stripe, { outline: false, parent: lid, flat: true });
  for (let z = ZF; z < ZN + 4; z += 3) B(X0 + 4, X0 + 12, 0, 0.06, z, z + 1.6, P.stripe, { outline: false, parent: lid, flat: true });

  // ===== station box =====
  kit.info = INFO.station;
  B(X0, X1, PIT, CUT, ZF, ZF + 2, P.concrete, { faces: { pz: { color: P.tile, tex: 'wallTile' }, py: P.cap, px: P.cap }, cls: 'sourced' });
  B(X0, X1, PIT, NEAR_CUT, ZN - 2, ZN, P.concrete, { faces: { nz: { color: P.tile, tex: 'wallTile' }, py: P.cap, px: P.cap }, cls: 'sourced' });
  B(X0, LX1, CUT, 0.5, ZF, ZF + 2, P.concrete, { faces: { pz: { color: P.tile, tex: 'wallTile' }, py: P.cap, px: P.cap }, info: INFO.entrance });
  B(X0, LX1, PLAT, 0.5, PB[1], PB[1] + 0.8, P.concrete, { faces: { nz: { color: P.tile, tex: 'wallTile' }, py: P.cap, px: P.cap }, info: INFO.entrance });

  // mosaic band, name tablets, plaques
  const wallZ = ZF + 2 + 0.06;
  B(X0, X1, -15.2, -14.4, ZF + 2, ZF + 2.12, P.teal, { outline: false, cls: 'sourced', flat: true });
  B(X0, X1, -13.6, -13.2, ZF + 2, ZF + 2.12, P.teal, { outline: false, cls: 'sourced', flat: true });
  for (const x of [-18, 18, 48]) {
    const m = kit.plane(9, 2.4, (g, W, H) => {
      g.fillStyle = P.tealDark; g.fillRect(0, 0, W, H);
      g.fillStyle = P.cap; g.fillRect(8, 8, W - 16, H - 16);
      g.fillStyle = P.tealDark; g.font = `800 ${H * 0.52}px Archivo, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('FULTON ST', W / 2, H / 2 + 2);
    });
    m.position.set(x, -18.3, wallZ + 0.02);
    kit.tag(m, 'sourced', INFO.station); addOutline(m, L.THIN, 10);
  }
  for (const x of [-3, 33]) {
    const m = kit.plane(3.2, 3.2, (g, W, H) => {
      g.fillStyle = '#c96f3b'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#e8d9b5'; g.fillRect(10, 10, W - 20, H - 20);
      g.strokeStyle = P.ink; g.lineWidth = 4; g.fillStyle = '#3d5a80';
      g.beginPath(); g.moveTo(W * 0.18, H * 0.62); g.lineTo(W * 0.82, H * 0.62); g.lineTo(W * 0.72, H * 0.74); g.lineTo(W * 0.28, H * 0.74); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#7a3b2e'; g.fillRect(W * 0.46, H * 0.3, W * 0.08, H * 0.32); g.strokeRect(W * 0.46, H * 0.3, W * 0.08, H * 0.32);
      g.beginPath(); g.arc(W * 0.66, H * 0.6, W * 0.09, Math.PI, 0); g.stroke();
      g.strokeStyle = '#3d5a80'; g.lineWidth = 3; g.beginPath(); g.moveTo(W * 0.1, H * 0.8);
      for (let i = 0; i < 8; i++) g.quadraticCurveTo(W * (0.15 + i * 0.1), H * 0.86, W * (0.2 + i * 0.1), H * 0.8);
      g.stroke();
    });
    m.position.set(x, -17.6, wallZ + 0.02);
    kit.tag(m, 'sourced', INFO.plaque); addOutline(m, L.THIN, 10);
  }

  // ===== platforms + tracks =====
  kit.info = INFO.dims;
  B(X0, X1, PIT - 0.6, PIT, PB[1], PA[0], P.trough, { faces: { px: P.concreteDark } });
  for (const [z0, z1, edgeZ] of [[PA[0], PA[1], PA[0]], [PB[0], PB[1], PB[1]]]) {
    const plat = B(X0, X1, PIT - 0.6, PLAT, z0, z1, P.concrete, { faces: { py: { color: P.floor, tex: 'floor' }, px: P.cap } });
    walkSurfaces.push(plat);
    const ez0 = edgeZ === PA[0] ? edgeZ : edgeZ - 2;
    B(X0, X1, PLAT, PLAT + 0.08, ez0, ez0 + 2, P.edge, { flat: true, line: L.THIN });
  }
  for (const tz of [T1, T2]) {
    for (let x = X0 + 1; x < X1; x += 2.5) B(x, x + 0.9, PIT, PIT + 0.55, tz - 4.2, tz + 4.2, P.tie, { line: L.THIN });
    for (const dz of [-2.35, 2.35]) B(X0, X1, PIT + 0.55, RAIL, tz + dz - 0.18, tz + dz + 0.18, P.rail, { line: L.THIN });
    const side = tz > 0 ? -1 : 1;
    B(X0, X1, PIT + 0.55, RAIL + 0.2, tz + side * 4.2 - 0.25, tz + side * 4.2 + 0.25, P.rail, { line: L.THIN });
    B(X0, X1, RAIL + 0.35, RAIL + 0.55, tz + side * 4.2 - 0.9, tz + side * 4.2 + 0.9, P.cover, { line: L.THIN });
  }
  for (let x = X0 + 7.5; x < X1; x += 15) {
    B(x - 0.6, x + 0.6, PIT, CUT, -0.5, 0.5, P.teal, { faces: { py: P.cap } });
    B(x - 1.2, x + 1.2, PIT, PIT + 1.2, -1, 1, P.concrete, { line: L.THIN });
    B(x - 0.5, x + 0.5, PLAT, CUT, PA[0] + 2.5, PA[0] + 3.3, P.teal, { faces: { py: P.cap } });
    if (x > LX1) B(x - 0.5, x + 0.5, PLAT, CUT, PB[1] - 3.3, PB[1] - 2.5, P.teal, { faces: { py: P.cap } });
  }
  for (const x of [22.5, -7.5]) {
    const m = kit.plane(4.2, 1.5, (g, W, H) => {
      g.fillStyle = '#151515'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff'; g.font = `700 ${H * 0.42}px Archivo, sans-serif`; g.textBaseline = 'middle'; g.fillText('Fulton St', 10, H * 0.5);
      for (const [i, n] of [[0, '4'], [1, '5']]) {
        const cx = W - H * 0.9 - i * H * 0.62, cy = H / 2;
        g.fillStyle = P.bullet; g.beginPath(); g.arc(cx, cy, H * 0.27, 0, 7); g.fill();
        g.fillStyle = '#fff'; g.font = `700 ${H * 0.34}px Archivo`; g.textAlign = 'center'; g.fillText(n, cx, cy + 1); g.textAlign = 'left';
      }
    });
    m.position.set(x, -14.5, PA[0] + 3.37);
    kit.tag(m, 'sourced', INFO.station); addOutline(m, L.THIN, 10);
  }

  // ===== stair to the street =====
  kit.info = INFO.entrance;
  {
    const steps = 32, run = (LX1 - X0) / steps, rise = -PLAT / steps;
    for (let i = 0; i < steps; i++) {
      const x1 = LX1 - i * run;
      B(x1 - run, x1, PLAT, PLAT + (i + 1) * rise, PB[0], PB[1], P.concrete, { faces: { py: P.floor, px: P.cap }, line: L.THIN });
    }
    group.add(segLines([new THREE.Vector3(LX1, PLAT + 3, PB[1] - 0.6), new THREE.Vector3(X0, 3, PB[1] - 0.6)], L.INK));
    for (let x = X0; x <= LX1; x += 2) B(x - 0.12, x + 0.12, 0.5, 3.6, PB[1] - 0.2, PB[1] + 0.2, P.tealDark, { line: L.THIN });
    B(X0, LX1, 3.4, 3.7, PB[1] - 0.25, PB[1] + 0.25, P.tealDark, { line: L.THIN });
    for (const z of [PB[0] + 1, PB[1] + 0.2]) {
      B(LX1 - 0.8, LX1 - 0.2, 0.5, 8.5, z - 0.3, z + 0.3, P.tealDark, { line: L.THIN });
      kit.ball(LX1 - 0.5, 9.4, z, 0.95, P.globe, { cls: 'derived', info: INFO.entrance });
    }
  }

  // ===== train =====
  kit.info = INFO.train;
  const train = new THREE.Group();
  group.add(train);
  {
    const y0 = RAIL + 1.0, y1 = y0 + 11.2, z0 = T1 - 4.3, z1 = T1 + 4.3;
    for (const [a, b] of [[-47, 4], [5, 57]]) {
      B(a, b, RAIL + 0.1, y0, z0 + 0.8, z1 - 0.8, '#3c3c3c', { parent: train, line: L.THIN });
      B(a, b, y0, y1, z0, z1, P.steel, { parent: train, faces: { py: P.steelDark } });
      for (const x of [a + 10, b - 18]) B(x, x + 8, y1, y1 + 0.9, z0 + 1.6, z1 - 1.6, P.steelDark, { parent: train, line: L.THIN });
      for (let i = 0; i < 4; i++) {
        const dx = a + 4 + i * ((b - a - 8) / 3);
        B(dx - 2.1, dx + 2.1, y0 + 0.6, y0 + 7.0, z1, z1 + 0.06, '#c4c9cc', { parent: train, line: L.THIN, flat: true });
        B(dx - 1.6, dx - 0.15, y0 + 4.0, y0 + 6.4, z1 + 0.06, z1 + 0.1, P.glass, { parent: train, outline: false, flat: true });
        B(dx + 0.15, dx + 1.6, y0 + 4.0, y0 + 6.4, z1 + 0.06, z1 + 0.1, P.glass, { parent: train, outline: false, flat: true });
        if (i < 3) { const wx = dx + (b - a - 8) / 6; B(wx - 3.2, wx + 3.2, y0 + 4.2, y0 + 7.2, z1, z1 + 0.08, P.glass, { parent: train, line: L.THIN, flat: true }); }
      }
      B(a, b, y0 + 8.3, y0 + 8.9, z1, z1 + 0.06, P.bullet, { parent: train, outline: false, flat: true });
    }
    const cab = kit.plane(8.6, 11.2, (g, W, H) => {
      g.fillStyle = '#c4c9cc'; g.fillRect(0, 0, W, H);
      g.fillStyle = P.glass; g.fillRect(W * 0.08, H * 0.38, W * 0.38, H * 0.24); g.fillRect(W * 0.56, H * 0.38, W * 0.36, H * 0.24);
      g.fillStyle = P.bullet; g.beginPath(); g.arc(W * 0.5, H * 0.24, W * 0.09, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.font = `700 ${W * 0.11}px Archivo`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('4', W * 0.5, H * 0.245);
      g.fillStyle = '#f6e7a1'; for (const x of [0.2, 0.8]) { g.beginPath(); g.arc(W * x, H * 0.8, W * 0.05, 0, 7); g.fill(); }
    });
    cab.rotation.y = Math.PI / 2;
    cab.position.set(57.05, RAIL + 6.6, T1);
    kit.tag(cab, 'derived', INFO.train, train); addOutline(cab, L.THIN, 10);
  }

  // ===== life (artistic) =====
  kit.info = INFO.life;
  const person = (x, y, z, rot = 0, opt = {}) => {
    const g = new THREE.Group();
    g.position.set(x, y, z); g.rotation.y = rot;
    group.add(g);
    const sit = opt.sit, legH = sit ? 1.4 : 2.7;
    const pants = opt.pants || kit.pick(P.cloth), shirt = opt.shirt || kit.pick(P.cloth), skin = kit.pick(P.skin);
    const o = { parent: g, cls: 'artistic', line: L.THIN };
    B(-0.35, 0.35, 0, legH, -0.5, -0.05, pants, o);
    B(-0.35, 0.35, 0, legH, 0.05, 0.5, pants, o);
    if (sit) B(-0.35, 1.3, legH - 0.5, legH, -0.5, 0.5, pants, o);
    B(-0.45, 0.45, legH, legH + 2.2, -0.65, 0.65, shirt, o);
    kit.ball(0, legH + 2.75, 0, 0.5, skin, { parent: g });
    if (opt.hood) kit.ball(0, legH + 2.95, 0, 0.56, shirt, { parent: g });
    if (kit.rnd() > 0.55 && !opt.hood) B(0.45, 0.95, legH + 0.6, legH + 1.8, -0.4, 0.4, kit.pick(P.cloth), o);
    if (opt.phone) B(-0.9, -0.5, legH + 1.6, legH + 2.1, -0.1, 0.1, '#222', o);
    if (!sit) npcs.push(g);
    return g;
  };
  const bench = (x, z) => {
    const o = { cls: 'artistic', line: L.THIN };
    B(x - 4, x + 4, PLAT + 1.5, PLAT + 1.8, z - 0.8, z + 0.8, P.wood, o);
    B(x - 4, x + 4, PLAT + 1.8, PLAT + 3.0, z + 0.6, z + 0.85, P.wood, o);
    for (const dx of [-3.4, 3.4]) B(x + dx - 0.15, x + dx + 0.15, PLAT, PLAT + 1.5, z - 0.6, z + 0.6, '#4b4b4b', o);
  };
  const can = (x, z) => {
    kit.cyl(x, PLAT, PLAT + 3, z, 0.95, P.can);
    kit.cyl(x, PLAT + 3, PLAT + 3.15, z, 1.0, '#6b7075');
    B(x - 0.4, x + 0.3, PLAT + 3.15, PLAT + 3.4, z - 0.3, z + 0.4, '#f3efe6', { cls: 'artistic', line: L.THIN });
  };
  bench(-12, 25.5); bench(30, 25.5); bench(-2, -25.5); bench(40, -25.5);
  can(-22, 26.4); can(14, 26.4); can(26, -26.4);
  B(4, 5.6, PLAT, PLAT + 0.05, 21, 22.1, '#f3efe6', { cls: 'artistic', line: L.THIN });
  kit.cyl(8, PLAT, PLAT + 0.5, 19.3, 0.2, '#f3efe6', { rTop: 0.26 });
  {
    const pud = new THREE.Mesh(new THREE.CircleGeometry(1, 24), new THREE.MeshBasicMaterial({ color: P.puddle, transparent: true }));
    pud.material.userData.base = pud.material.color.clone();
    pud.rotation.x = -Math.PI / 2; pud.scale.set(3.2, 1.6, 1); pud.position.set(-30, PLAT + 0.05, 22);
    addOutline(pud, L.THIN, 10); kit.tag(pud, 'artistic', INFO.life);
  }
  {
    const r = new THREE.Group(); r.position.set(18, PIT + 0.6, T2 + 1.2); r.rotation.y = 0.6; group.add(r);
    B(-0.5, 0.5, 0, 0.45, -0.22, 0.22, P.rat, { parent: r, cls: 'artistic', line: L.THIN });
    kit.ball(0.6, 0.25, 0, 0.22, P.rat, { parent: r });
    r.add(segLines([new THREE.Vector3(-0.5, 0.15, 0), new THREE.Vector3(-1.6, 0.05, 0.5)]));
  }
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
  person(-40, PLAT + 15, -22, Math.PI / 2);
  person(-48, 0.5, -40, 0.5);
  person(-20, 0.5, -38, 2.4, { phone: true });

  // the player: yellow raincoat
  const you = person(0, PLAT, 24, -0.6, { shirt: '#f2c230', pants: '#2b2d42', hood: true });
  npcs.splice(npcs.indexOf(you), 1);

  // ===== annotations =====
  const callout = (anchor, offset, html, cls = '') => {
    const a = new THREE.Vector3(...anchor), b = a.clone().add(new THREE.Vector3(...offset));
    const ln = segLines([a, b], L.THIN); group.add(ln);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), new THREE.MeshBasicMaterial({ color: P.ink }));
    dot.position.copy(a); group.add(dot);
    const div = document.createElement('div'); div.className = 'lab ' + cls; div.innerHTML = html;
    const obj = new CSS2DObject(div); obj.position.copy(b); group.add(obj);
    labels.push(ln, dot, obj);
  };
  callout([-45, 0.1, 10], [0, 14, -6], 'Broadway<small>street level, 0 ft</small>', 'big');
  callout([-20, PLAT, 27], [-6, 4, 16], 'Platform about −22 ft<small>top of rail about −26 ft (both estimated)</small>', 'est');
  callout([45, ROCK - 2, ZN + 6], [14, -8, 2], 'Rock line, Manhattan schist<small>placeholder at −34 ft, from USGS DR1176 in Phase 2</small>', 'est');
  callout([33, -17.6, ZF + 2], [0, 22, -4], 'Steamboat plaques<small>Robert Fulton’s steamboat, on the wall since 1905</small>');
  callout([57, RAIL + 9, T1], [12, 8, 2], '4 train<small>R142 cars, 51 ft long</small>');
  callout([-30.5, 9.4, PB[1]], [6, 8, -6], 'Street stair, green globes<small>exact entrances come from MTA data</small>');
  {
    const rx = X1 + 0.2, rz = ZF - 20.2, pts = [new THREE.Vector3(rx, 0, rz), new THREE.Vector3(rx, BOTTOM, rz)];
    for (let y = 0; y >= -40; y -= 5) pts.push(new THREE.Vector3(rx, y, rz), new THREE.Vector3(rx + (y % 10 === 0 ? 3 : 1.6), y, rz - (y % 10 === 0 ? 3 : 1.6)));
    const ln = segLines(pts, L.INK); group.add(ln); labels.push(ln);
    for (let y = 0; y >= -40; y -= 10) {
      const d = document.createElement('div'); d.className = 'tick'; d.textContent = y === 0 ? '0 ft' : `−${-y}`;
      const o = new CSS2DObject(d); o.position.set(rx + 5, y, rz - 5); o.center.set(0, 0.5); group.add(o); labels.push(o);
    }
  }

  return { group, lid, labels, registry: kit.registry, walkSurfaces, npcs, you, train, bounds: { PLAT, PA, PB, X0, X1, LX1 } };
}
