// Section drawing: a vertical cut through the complex. What the knife meets (station/profile.js) is white poché edged in
// the heaviest ink; the ground around it is soil over rock, hatched in render/halftone.js.
import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { lineMat, P } from '../ink.js';
import { T } from '../theme.js';
import { esc } from '../core/html.js';
import { profile, EARTH, SOLID, HOLLOW } from './profile.js';
import { ringOf, boundsOf, laid, slice } from '../core/shape.js';
import { levelTick } from '../data/level.js';

export const ACCENT = T.accent;
const POCHE = T.cut; // cut structure in white, edged in ink, so the cut is the brightest thing in the drawing
export const ROCK_Z = -65; // placeholder until the USGS bedrock surface is ingested
// css px, heaviest where the knife goes: structure against the ground, structure against open space, then what is only
// seen (render/outline.js PEN), then the finest
export const WEIGHT = { edge: 2.5, cut: 1.9, fine: 0.5 };
const bold = lineMat(WEIGHT.edge), ink = lineMat(WEIGHT.cut), thin = lineMat(WEIGHT.fine);
const HOLLOW_FILL = '#a5a3b3', SOFFIT = '#e3dfd3', BEAM = '#cdc8ba'; // under a platform, in its own shade; the underside of a roof; the next beam, facing you

// axis 'v': plane v = at, viewer looks toward +v.  axis 'u': plane u = at, viewer looks toward -u.
export function buildSection(spec, nav, axis, at) {
  const BOTTOM = Math.min(-100, Math.floor((spec.view?.zRange?.[0] ?? -80) / 10) * 10 - 20); // ground drawn to below the deepest box
  const g = new THREE.Group();
  const sp = spec.frame?.bend || null, street = boundsOf(laid(ringOf(nav.rooms.find(r => r.kind === 'street')), sp));
  // where the cut passes through a room or a box: [[from, to]...] along it
  const through = r => slice(laid(ringOf(r), sp), axis, at);
  const [a0, a1] = axis === 'v' ? [street[0], street[2]] : [street[1], street[3]];
  const span = r => axis === 'v' ? [r[0], r[2], r[1], r[3]] : [r[1], r[3], r[0], r[2]]; // along0, along1, across0, across1
  const rooms = nav.rooms.filter(r => !r.mate), cut = profile(spec, nav, axis, at, [a0, a1], BOTTOM);
  const quad = (arr, x0, z0, x1, z1, za = z1, zb = z1) => arr.push(x0, z0, x1, z0, x1, zb, x0, z0, x1, zb, x0, za);
  const soil = [], rock = [], white = [], dark = [], soffit = [], steel = [], beam = [], beamUp = [];
  for (const c of cut.cells) {
    if (c.kind === EARTH) { const m = Math.min(c.z1, Math.max(c.z0, ROCK_Z)); if (m > c.z0) quad(rock, c.x0, c.z0, c.x1, m); if (c.z1 > m) quad(soil, c.x0, m, c.x1, c.z1); }
    if (c.kind === SOLID) quad(white, c.x0, c.z0, c.x1, c.z1);
    if (c.kind === HOLLOW) quad(dark, c.x0, c.z0, c.x1, c.z1);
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
  // earth takes its hatching on layer 3 (render/halftone.js); modelled surfaces stay flat
  const soilM = mesh(soil, P.soil, -0.3); soilM.layers.enable(3); soilM.userData.info = { t: 'Soil and fill', cls: 'estimated', s: `Fill and glacial soil above bedrock. Thickness is a placeholder until the USGS bedrock map is ingested.`, refs: [{ id: 'usgs-dr1176', class: 'planned' }] };
  const rockM = mesh(rock, P.rock, -0.3); rockM.layers.enable(3); rockM.userData.info = { t: 'Bedrock', cls: 'estimated', s: `Rock line drawn at ${-ROCK_Z} ft as a placeholder; USGS DR1176 will replace it.`, refs: [{ id: 'usgs-dr1176', class: 'planned' }] };
  const segs = [], outer = [], fine = [];
  const L2 = (arr, x0, z0, x1, z1, eps = -0.1) => { const a = place(x0, z0, eps), b = place(x1, z1, eps); arr.push(a.x, a.y, a.z, b.x, b.y, b.z); };
  for (const s of cut.cut) L2(segs, ...s);
  for (const s of cut.edge) L2(outer, ...s);
  for (const v of cut.vaults) {
    for (const [p, q, zp, zq, z] of v.fill) white.push(p, zp, q, zq, q, z, p, zp, q, z, p, z);
    for (const [p, z, q, zp, zq] of v.soffit) quad(soffit, p, z, q, z, zp, zq);
    for (const s of v.line) L2(segs, ...s);
    for (const [x, z0, z1] of v.steel) { quad(steel, x - 0.35, z0, x + 0.35, z0 + 0.16); quad(steel, x - 0.35, z1 - 0.16, x + 0.35, z1); quad(steel, x - 0.09, z0, x + 0.09, z1); }
    for (const [x0, z0, x1, z1] of v.beyond) { const up = z0 >= v.ceil - 0.01; quad(up ? beamUp : beam, x0, z0, x1, z1); L2(fine, x0, z0, x1, z0, up ? -0.1 : -2.4); L2(fine, x0, z1, x1, z1, up ? -0.1 : -2.4); }
  }
  const roof = cut.roofs.find(r => r.src.note)?.src;
  mesh(white, POCHE, -0.2).userData.info = { t: 'Cut structure', cls: 'estimated', s: `Walls, slabs and platforms where the section plane cuts them. Thicknesses are typical, not measured.${roof ? ` Roof: ${roof.note}` : ''}`, refs: roof?.refs || [] };
  if (dark.length) mesh(dark, HOLLOW_FILL, -0.2);
  if (soffit.length) mesh(soffit, SOFFIT, -0.15);
  if (beam.length) mesh(beam, BEAM, -2.5); // in its place, a bay's half beyond the cut
  if (beamUp.length) mesh(beamUp, BEAM, -0.15); // above the modelled ceiling, which would hide it
  if (steel.length) mesh(steel, P.ink, -0.12);
  L2(outer, a0, BOTTOM, a1, BOTTOM); L2(outer, a0, 0, a0, BOTTOM); L2(outer, a1, 0, a1, BOTTOM);
  for (let x = a0; x < a1; x += 24) L2(fine, x, ROCK_Z, Math.min(a1, x + 12), ROCK_Z);
  for (const [arr, mat] of [[fine, thin], [segs, ink], [outer, bold]]) if (arr.length) { const l = new LineSegments2(new LineSegmentsGeometry().setPositions(arr), mat); l.renderOrder = 6; g.add(l); }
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
