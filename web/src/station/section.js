// Section drawing: a vertical cut through the complex. Earth is solid poché (soil over rock), voids are
// the station boxes and passages the cut passes through, cut structure is white poché. Built on a grid of the
// void edges so overlapping rooms never break the fill.
import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { lineMat, P } from '../ink.js';
import { T } from '../theme.js';
import { esc } from '../core/html.js';
import { tunnelOf } from './tunnels.js';
import { ringOf, boundsOf, laid, slice } from '../core/shape.js';
import { levelTick } from '../data/level.js';

export const ACCENT = T.accent;
const POCHE = T.cut; // cut structure in white, edged in ink, so the cut is the brightest thing in the drawing
export const ROCK_Z = -65; // placeholder until the USGS bedrock surface is ingested
const ink = lineMat(1.5), thin = lineMat(0.6);

// axis 'v': plane v = at, viewer looks toward +v.  axis 'u': plane u = at, viewer looks toward -u.
export function buildSection(spec, nav, axis, at) {
  const BOTTOM = Math.min(-100, Math.floor((spec.view?.zRange?.[0] ?? -80) / 10) * 10 - 20); // ground drawn to below the deepest box
  const g = new THREE.Group();
  const sp = spec.frame?.bend || null, street = boundsOf(laid(ringOf(nav.rooms.find(r => r.kind === 'street')), sp));
  // where the cut passes through a room or a box: [[from, to]...] along it
  const through = r => slice(laid(ringOf(r), sp), axis, at);
  const [a0, a1] = axis === 'v' ? [street[0], street[2]] : [street[1], street[3]];
  const span = r => axis === 'v' ? [r[0], r[2], r[1], r[3]] : [r[1], r[3], r[0], r[2]]; // along0, along1, across0, across1
  const voids = [], solids = [];
  for (const s of spec.shells) for (const [x0, x1] of through(s)) { voids.push([x0, s.floor - 1.5, x1, s.ceil]); solids.push([x0 - 1.2, s.floor - 3, x1 + 1.2, s.ceil + 1.2]); }
  const rooms = nav.rooms.filter(r => !r.mate);
  for (const r of rooms) {
    if (r.kind !== 'street') for (const [x0, x1] of through(r)) {
      if (r.shell) { voids.push([x0, r.z, x1, r.z + (r.ceil || 10)]); solids.push([x0 - 1.2, r.z - 1.5, x1 + 1.2, r.z + (r.ceil || 10) + 1.2]); }
      if (r.kind === 'platform') { const sh = spec.shells.find(s => through(s).length && r.z > s.floor && r.z < s.ceil); solids.push([x0, sh ? sh.floor : r.z - 4.5, x1, r.z]); }
      if (r.ramp && !r.turn && r.ramp.axis !== axis) { const lo = Math.min(r.ramp.z0, r.ramp.z1), hi = Math.max(r.ramp.z0, r.ramp.z1); voids.push([x0, lo, x1, hi + 8]); }
    }
  }
  // running tunnels: one box per line and end, around all its tracks
  const tun = new Map();
  if (!sp) for (const t of spec.tracks) { // (a curved track leaves the cut)
    if (t.axis !== axis) { // runs along the cut (a cut at v = const runs along u)
      const [lo, hi] = tunnelOf(spec, t);
      for (const [k, x0, x1] of [['lo', t.range[0] - lo, t.range[0]], ['hi', t.range[1], t.range[1] + hi]]) {
        if (x1 - x0 < 1) continue;
        const key = t.line + k, b = tun.get(key) || { x0, x1, c0: Infinity, c1: -Infinity, z0: t.rail - 1.5, z1: t.rail + 15 };
        b.c0 = Math.min(b.c0, t.at - 7.8); b.c1 = Math.max(b.c1, t.at + 7.8); tun.set(key, b);
      }
    }
  }
  for (const b of tun.values()) if (at > b.c0 && at < b.c1) { voids.push([b.x0, b.z0, b.x1, b.z1]); solids.push([b.x0, b.z0 - 1.5, b.x1, b.z1 + 1.2]); }
  // grid of all edges
  const xs = [...new Set([a0, a1, ...voids.flatMap(v => [v[0], v[2]])])].filter(x => x >= a0 && x <= a1).sort((p, q) => p - q);
  const zs = [...new Set([0, BOTTOM, ROCK_Z, ...voids.flatMap(v => [v[1], v[3]])])].filter(z => z <= 0 && z >= BOTTOM).sort((p, q) => p - q);
  const inVoid = (x, z) => voids.some(v => x > v[0] && x < v[2] && z > v[1] && z < v[3]);
  const soil = [], rock = [];
  const quad = (arr, x0, z0, x1, z1) => arr.push(x0, z0, x1, z0, x1, z1, x0, z0, x1, z1, x0, z1);
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
    const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2;
    if (!inVoid(cx, cz)) quad(cz < ROCK_Z ? rock : soil, xs[i], zs[j], xs[i + 1], zs[j + 1]);
  }
  // place 2D profile coords (x along, y = z) onto the cut plane, nudged toward the viewer
  const place = (x, z, eps) => axis === 'v' ? new THREE.Vector3(x, z, -(at - eps)) : new THREE.Vector3(at + eps, z, -x);
  const mesh = (flat, color, eps, opacity = 1) => {
    const pos = [];
    for (let k = 0; k < flat.length; k += 2) { const p = place(flat[k], flat[k + 1], eps); pos.push(p.x, p.y, p.z); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: opacity < 1, opacity, polygonOffset: true, polygonOffsetFactor: -1 }));
    m.renderOrder = 5; m.layers.enable(1); m.userData.lightless = true; g.add(m); return m; // in the outline pass too: earth hides the ink of what is behind it, but shades nothing: the cut lets the light in
  };
  // earth takes its drawn stones and bedding on layer 3 (render/halftone.js); modelled surfaces stay flat
  const soilM = mesh(soil, P.soil, -0.3); soilM.layers.enable(3); soilM.userData.info = { t: 'Soil and fill', cls: 'estimated', s: `Fill and glacial soil above bedrock. Thickness is a placeholder until the USGS bedrock map is ingested.`, refs: [{ id: 'usgs-dr1176', class: 'planned' }] };
  const rockM = mesh(rock, P.rock, -0.3); rockM.layers.enable(3); rockM.userData.info = { t: 'Bedrock', cls: 'estimated', s: `Rock line drawn at ${-ROCK_Z} ft as a placeholder; USGS DR1176 will replace it.`, refs: [{ id: 'usgs-dr1176', class: 'planned' }] };
  // cut structure: solids minus voids, as bands
  const red = [];
  for (const s of solids) {
    const [x0, z0, x1, z1] = s;
    const inner = voids.find(v => v[0] >= x0 - 0.01 && v[2] <= x1 + 0.01 && v[1] >= z0 - 0.01 && v[3] <= z1 + 0.01 && (v[2] - v[0]) * (v[3] - v[1]) < (x1 - x0) * (z1 - z0));
    if (!inner) { quad(red, x0, z0, x1, z1); continue; }
    quad(red, x0, z0, x1, inner[1]); quad(red, x0, inner[3], x1, z1); quad(red, x0, inner[1], inner[0], inner[3]); quad(red, inner[2], inner[1], x1, inner[3]);
  }
  quad(red, a0, -2, a1, 0);
  mesh(red, POCHE, -0.2).userData.info = { t: 'Cut structure', cls: 'estimated', s: 'Walls, slabs and platforms where the section plane cuts them. Thicknesses are typical, not measured.', refs: [] };
  // ink: void outlines, ground, rock line, frame
  const segs = [], fine = [];
  const L2 = (arr, x0, z0, x1, z1) => { const a = place(x0, z0, -0.1), b = place(x1, z1, -0.1); arr.push(a.x, a.y, a.z, b.x, b.y, b.z); };
  for (const v of voids) { L2(segs, v[0], v[1], v[2], v[1]); L2(segs, v[2], v[1], v[2], v[3]); L2(segs, v[2], v[3], v[0], v[3]); L2(segs, v[0], v[3], v[0], v[1]); }
  for (const s of solids) { L2(fine, s[0], s[1], s[2], s[1]); L2(fine, s[2], s[1], s[2], s[3]); L2(fine, s[2], s[3], s[0], s[3]); L2(fine, s[0], s[3], s[0], s[1]); }
  L2(segs, a0, 0, a1, 0); L2(segs, a0, BOTTOM, a1, BOTTOM); L2(segs, a0, 0, a0, BOTTOM); L2(segs, a1, 0, a1, BOTTOM);
  for (let x = a0; x < a1; x += 24) L2(fine, x, ROCK_Z, Math.min(a1, x + 12), ROCK_Z);
  for (const [arr, mat] of [[segs, ink], [fine, thin]]) { const l = new LineSegments2(new LineSegmentsGeometry().setPositions(arr), mat); l.renderOrder = 6; g.add(l); }
  // labels: depth ruler, levels, streets
  const labels = [];
  const lab = (html, x, z, cls, center = [0, 0.5]) => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; const o = new CSS2DObject(d); o.position.copy(place(x, z, -0.1)); o.center.set(...center); g.add(o); labels.push(o); };
  const ruler = [];
  for (let z = Math.floor(Math.max(0, spec.view?.zRange?.[1] ?? 0) / 10) * 10; z > BOTTOM; z -= 10) { lab(z === 0 ? 'street 0 ft' : `${levelTick(z)} ft`, a0 - 6, z, 'tick', [0, 0.5]); ruler.push([labels.at(-1), z]); }
  // the depth ruler rides along the left edge of the screen (caller passes the along-coordinate there)
  const setRuler = x => { for (const [o, z] of ruler) o.position.copy(place(x, z, -0.1)); };
  lab(`rock line, est.`, a0 + 8, ROCK_Z - 3, 'tick');
  for (const r of rooms.filter(r => r.kind === 'platform' && through(r).length)) {
    const l = spec.lines[r.line], [x0, x1] = through(r)[0];
    lab(`<b style="color:${esc(l.color)}">●</b> ${esc(l.name)} <small>${levelTick(r.z)} ft</small>`, (x0 + x1) / 2, r.z + 13, 'lab sec', [0.5, 1]);
  }
  // the named spaces the cut passes through, in the middle of each
  for (const r of rooms.filter(r => ['concourse', 'mezzanine', 'passage'].includes(r.kind) && r.name && !/landing/i.test(r.name) && through(r).length)) {
    const [x0, x1] = through(r).sort((a, b) => b[1] - b[0] - a[1] + a[0])[0];
    if (x1 - x0 > 30) lab(`${esc(r.name)} <small>${levelTick(r.z)} ft</small>`, (x0 + x1) / 2, r.z + (r.ceil || 10) / 2, 'lab sec room', [0.5, 0.5]);
  }
  for (const st of spec.streets) {
    const [, , c0, c1] = span(st.rect); const [x0, x1] = span(st.rect);
    if (at > c0 && at < c1) continue; // the street we stand in
    if (x1 - x0 < 120) lab(esc(st.name), (x0 + x1) / 2, 3, 'lab street', [0.5, 1]);
  }
  // plane that clips away everything in front of the cut (local coords; caller moves it to world)
  const plane = axis === 'v' ? new THREE.Plane(new THREE.Vector3(0, 0, -1), -at) : new THREE.Plane(new THREE.Vector3(-1, 0, 0), at);
  return { group: g, plane, labels, setRuler, along: [a0, a1], viewDir: axis === 'v' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0) };
}
