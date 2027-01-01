// Section drawing: a vertical cut through the complex. What the knife meets (station/profile.js) is white poché edged in
// the heaviest ink; the ground around it is soil over rock, hatched in render/halftone.js.
import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { lineMat, P } from '../ink.js';
import { T } from '../theme.js';
import { esc } from '../core/html.js';
import { tunnelOf } from './tunnels.js';
import { profile, clip, AIR, EARTH, SOLID, HOLLOW } from './profile.js';
import { ringOf, boundsOf, laid, slice } from '../core/shape.js';
import { levelTick } from '../data/level.js';

export const ACCENT = T.accent;
const POCHE = T.cut; // cut structure in white, edged in ink, so the cut is the brightest thing in the drawing
export const ROCK_Z = -65; // placeholder until the USGS bedrock surface is ingested
// css px, heaviest where the knife goes: structure against the ground, structure against open space, then the parts of the
// track, then the finest. A line stays thin beside what it draws (`FT`: at most this wide on the ground), so it thins
// as you zoom out and small parts never fill with ink
export const WEIGHT = { edge: 2.5, cut: 1.9, part: 0.7, fine: 0.4 };
const FT = { edge: 0.6, cut: 0.42, part: 0.05, fine: 0.03 }, LEAST = { edge: 1.3, cut: 0.9, part: 0.25, fine: 0.2 };
export const weightAt = pxPerFt => Object.fromEntries(Object.entries(WEIGHT).map(([k, w]) => [k, Math.min(w, Math.max(LEAST[k], FT[k] * pxPerFt))]));
const bold = lineMat(WEIGHT.edge), ink = lineMat(WEIGHT.cut), seen = lineMat(WEIGHT.part), thin = lineMat(WEIGHT.fine), here = lineMat(3, { color: T.accent });
export function weigh(pxPerFt) { const w = weightAt(pxPerFt); bold.linewidth = w.edge; ink.linewidth = w.cut; seen.linewidth = w.part; thin.linewidth = w.fine; }
const HOLLOW_FILL = '#a5a3b3', SOFFIT = '#e3dfd3', BEAM = '#cdc8ba'; // under a platform, in its own shade; the underside of a roof; the next beam, facing you

// how a section shows a train: `move`, how far the train's own plane goes toward the viewer so that it slices no car, and
// `out`, the cars left out. Each car: [nearest, farthest ft from the cut, cosine of its angle to square]. A car met square,
// or side on, shows whole; one at a slant (on a curve) would slide sideways through the wall, and one that comes far
// toward a viewer who looks a little from the side leans over it, so those go and the next car shows
const SLANT = 4 * Math.PI / 180, LEAN = 6;
export function carsAt(cars) {
  const met = m => cars.filter(([lo, hi]) => lo < m && hi > m), first = met(0);
  if (first.some(([, , c]) => c < Math.cos(SLANT) && c > Math.sin(SLANT))) return { move: 0, out: cars.map(c => first.includes(c)) };
  if (first.some(([lo, , c]) => c >= Math.cos(SLANT) && lo < -LEAN) && cars.some(([lo]) => lo > 0)) return { move: 0, out: cars.map(c => first.includes(c)) };
  let m = 0; for (let on = first; on.length; on = met(m)) m = Math.min(...on.map(([lo]) => lo)) - 0.1;
  return { move: 0 - m, out: cars.map(() => false) };
}

const PAST = 60; // ft of level ground drawn past the foot of a hill
// feet between the depths named down the ruler, so no two touch at `px` css px to the foot
export const tickEvery = px => [10, 20, 50, 100].find(d => d * px >= 17) || 200;
// axis 'v': plane v = at, viewer looks toward +v.  axis 'u': plane u = at, viewer looks toward -u.
export function buildSection(spec, nav, axis, at) {
  const BOTTOM = Math.min(-100, Math.floor((spec.view?.zRange?.[0] ?? -80) / 10) * 10 - 20), DEEP = BOTTOM - 300; // the depth ruler ends below the deepest box; the ground runs on past the foot of a tall screen
  const g = new THREE.Group();
  const sp = spec.frame?.bend || null, street = boundsOf(laid(ringOf(nav.rooms.find(r => r.kind === 'street')), sp));
  // where the cut passes through a room or a box: [[from, to]...] along it
  const through = r => slice(laid(ringOf(r), sp), axis, at);
  let [a0, a1] = axis === 'v' ? [street[0], street[2]] : [street[1], street[3]];
  for (const h of axis === 'v' ? spec.hills || [] : []) if (at > h.across[0] && at < h.across[1]) { a0 = Math.min(a0, h.to[0] - PAST); a1 = Math.max(a1, h.to[0] + PAST); }
  const span = r => axis === 'v' ? [r[0], r[2], r[1], r[3]] : [r[1], r[3], r[0], r[2]]; // along0, along1, across0, across1
  const rooms = nav.rooms.filter(r => !r.mate), cut = profile(spec, nav, axis, at, [a0, a1], DEEP);
  const quad = (arr, x0, z0, x1, z1, za = z1, zb = z1) => arr.push(x0, z0, x1, z0, x1, zb, x0, z0, x1, zb, x0, za);
  const soil = [], rock = [], white = [], dark = [], soffit = [], steel = [], beam = [], beamUp = [];
  for (const c of cut.cells) {
    if (c.kind === EARTH) { const m = Math.min(c.z1, Math.max(c.z0, ROCK_Z)); if (m > c.z0) quad(rock, c.x0, c.z0, c.x1, m); if (c.z1 > m) quad(soil, c.x0, m, c.x1, c.z1); }
    if (c.kind === SOLID) quad(white, c.x0, c.z0, c.x1, c.z1);
    if (c.kind === HOLLOW) quad(dark, c.x0, c.z0, c.x1, c.z1);
  }
  const fan = (arr, p) => { for (let i = 2; i < p.length; i++) arr.push(...p[0], ...p[i - 1], ...p[i]); };
  for (const { kind, poly } of cut.pieces) {
    if (kind === EARTH) for (const [arr, side] of [[rock, ([, z]) => ROCK_Z - z], [soil, ([, z]) => z - ROCK_Z]]) { const p = clip(poly, side); if (p) fan(arr, p); }
    else fan(kind === HOLLOW ? dark : white, poly);
  }
  for (const [x, z0, z1] of cut.girders) { quad(steel, x - 0.5, z0, x + 0.5, z0 + 0.2); quad(steel, x - 0.5, z1 - 0.2, x + 0.5, z1); quad(steel, x - 0.08, z0, x + 0.08, z1); }
  // place 2D profile coords (x along, y = z) onto the cut plane, nudged toward the viewer
  const place = (x, z, eps) => axis === 'v' ? new THREE.Vector3(x, z, -(at - eps)) : new THREE.Vector3(at + eps, z, -x);
  const mesh = (flat, color, eps, inked = true) => {
    const pos = [];
    for (let k = 0; k < flat.length; k += 2) { const p = place(flat[k], flat[k + 1], eps); pos.push(p.x, p.y, p.z); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }));
    m.renderOrder = 5; if (inked) m.layers.enable(1); m.userData.lightless = true; g.add(m); return m; // in the outline pass too: earth hides the ink of what is behind it, but shades nothing: the cut lets the light in
  };
  // the ground stands a hair before the cut, so a track that crosses it at a slant leaves no slivers on it, and the lines before that
  const GROUND = 0.02, LINE = 0.04;
  // earth takes its hatching on layer 3 (render/halftone.js); modelled surfaces stay flat
  const soilM = mesh(soil, P.soil, GROUND); soilM.layers.enable(3); soilM.userData.info = { t: 'Soil and fill', cls: 'estimated', s: `Fill and glacial soil above bedrock. Thickness is a placeholder until the USGS bedrock map is ingested.${cut.ground ? ' The slope of the hill follows surveyed ground heights.' : ''}`, refs: [...(cut.ground ? spec.hills[0].src.refs : []), { id: 'usgs-dr1176', class: 'planned' }] };
  const rockM = mesh(rock, P.rock, GROUND); rockM.layers.enable(3); rockM.userData.info = { t: 'Bedrock', cls: 'estimated', s: `Rock line drawn at ${-ROCK_Z} ft as a placeholder; USGS DR1176 will replace it.`, refs: [{ id: 'usgs-dr1176', class: 'planned' }] };
  const segs = [], outer = [], fine = [], parts = [];
  const L2 = (arr, x0, z0, x1, z1, eps = LINE) => { const a = place(x0, z0, eps), b = place(x1, z1, eps); arr.push(a.x, a.y, a.z, b.x, b.y, b.z); };
  for (const s of cut.cut) L2(segs, ...s);
  for (const s of cut.small) L2(parts, ...s);
  for (const s of cut.edge) L2(outer, ...s);
  for (const v of cut.vaults) {
    for (const [p, q, zp, zq, z] of v.fill) white.push(p, zp, q, zq, q, z, p, zp, q, z, p, z);
    for (const [p, z, q, zp, zq] of v.soffit) quad(soffit, p, z, q, z, zp, zq);
    for (const s of v.line) L2(segs, ...s);
    for (const [x, z0, z1] of v.steel) { quad(steel, x - 0.35, z0, x + 0.35, z0 + 0.16); quad(steel, x - 0.35, z1 - 0.16, x + 0.35, z1); quad(steel, x - 0.09, z0, x + 0.09, z1); }
    for (const [x0, z0, x1, z1] of v.beyond) { const up = z0 >= v.ceil - 0.01; quad(up ? beamUp : beam, x0, z0, x1, z1); L2(fine, x0, z0, x1, z0, up ? -0.02 : -2.4); L2(fine, x0, z1, x1, z1, up ? -0.02 : -2.4); }
  }
  // tracks, cut across: rails on their plates and wood blocks in the concrete bed, the drain between, and the contact
  // rail under its board; past the end of the box, the tunnel they run into
  const wood = [], board = [], drain = [], metal = [], rect = (arr, x0, z0, x1, z1) => { quad(arr, x0, z0, x1, z1); for (const e of [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]]) L2(parts, ...e); };
  const track = Object.values(spec.types?.track || {})[0], railCut = track ? THREE.ShapeUtils.triangulateShape(track.dims.rail.map(([x, y]) => new THREE.Vector2(x, y)), []).flat().map(i => track.dims.rail[i]) : [];
  const rail = (x, z, k = 1) => { for (const v of railCut) metal.push(x + v[0] * k, z + v[1] * k); };
  for (const { t: tr, x, bed, dims: d, open: el } of cut.tracks) {
    const c = d.gauge / 2 + 0.11, top = tr.rail - d.rail_h, side = tr.dir > 0 ? 1 : -1, s3 = c + d.third_rail_off, in0 = d.trough_w / 2;
    for (const s of [-1, 1]) {
      const long = s === side, L = long ? d.long_block_len : d.block_len, [p, q] = [x + s * in0, x + s * (in0 + L)].sort((a, b) => a - b);
      if (!el || s < 0) rect(wood, el ? x - d.tie_len / 2 : p, bed - d.tie_h, el ? x + d.tie_len / 2 : q, bed);
      if (!el) for (const k of [0.36, 0.7]) L2(fine, p + 0.12, bed - d.tie_h * k, q - 0.3 * k, bed - d.tie_h * k);
      quad(metal, x + s * c - d.plate_w / 2, bed, x + s * c + d.plate_w / 2, top); rail(x + s * c, top);
    }
    if (!el) quad(drain, x - in0, bed - d.trough_d, x + in0, bed);
    const h = x + side * s3, out = h + side * 0.62;
    rect(white, h - 0.14, bed, h + 0.14, top + 0.2); rail(h, top + 0.2, 1.15); // on its insulator
    const bz = tr.rail + d.board_z, [b0, b1] = [h - d.board_w / 2, h + d.board_w / 2]; rect(board, Math.min(b0, out - 0.05), bz, Math.max(b1, out + 0.05), bz + d.board_t); quad(metal, out - 0.05, bed, out + 0.05, bz);
  }
  const mouths = [], tunnel = Object.values(spec.types?.tunnel_box || {})[0]?.dims;
  if (tunnel?.clear_h) for (const s of spec.shells) {
    const run = cut.tracks.filter(k => !k.open && k.t.line === s.line && k.t.rail > s.floor && k.t.rail < s.ceil && !sp), dir = axis === 'v' ? 1 : -1, end = axis === 'v' ? s.rect[3] : s.rect[0]; if (!run.length) continue;
    const go = run.filter(k => tunnelOf(spec, k.t)[dir > 0 ? 1 : 0] > 1).sort((a, b) => a.x - b.x), away = Math.min(Math.abs(end - at), ...go.map(k => Math.abs(k.t.range[dir > 0 ? 1 : 0] - at))) - 0.35; if (away < 1) continue;
    const edges = rooms.filter(r => r.kind === 'platform' && r.line === s.line).flatMap(through).flat(), lo = k => Math.max(k.x - tunnel.w / 2, ...edges.filter(e => e < k.x)), hi = k => Math.min(k.x + tunnel.w / 2, ...edges.filter(e => e > k.x));
    for (const k of go) mouths.push([lo(k), k.bed, hi(k), Math.min(k.t.rail + tunnel.clear_h, s.ceil - 0.8), -away]);
  }
  // a station on a curve turns out of sight: behind all of it is the dark, not the page
  if (sp) for (const s of spec.shells) for (const [x0, x1] of through(s)) { const m = [], far = axis === 'v' ? Math.max(...laid(ringOf(s), sp).map(p => p[1])) - at : at - Math.min(...laid(ringOf(s), sp).map(p => p[0])); quad(m, x0, s.floor, x1, s.ceil); mesh(m, P.trough, -far - 5); }
  // neighbours share one mouth, as they share one tunnel
  for (let i = 1; i < mouths.length; i++) { const a = mouths[i - 1], b = mouths[i]; if (b[0] < a[2] + 0.01 && a[4] === b[4]) { mouths.splice(i - 1, 2, [a[0], Math.min(a[1], b[1]), b[2], Math.max(a[3], b[3]), a[4]]); i--; } }
  for (const [x0, z0, x1, z1, eps] of mouths) { const m = []; quad(m, x0, z0, x1, z1); mesh(m, P.trough, eps); for (const e of [[x0, z0, x0, z1], [x0, z1, x1, z1], [x1, z1, x1, z0]]) L2(fine, ...e, eps + 0.05); }
  if (drain.length) mesh(drain, HOLLOW_FILL, -0.05, false);
  if (wood.length) mesh(wood, track.colors.wood, -0.04, false);
  if (board.length) mesh(board, track.colors.board, -0.03, false);
  if (metal.length) mesh(metal, P.ink, -0.03, false); // its own lines draw it: the outline pass would ring each part in heavy ink
  const roof = cut.roofs.find(r => r.src.note)?.src;
  mesh(white, POCHE, -0.06).userData.info = { t: 'Cut structure', cls: 'estimated', s: `Walls, slabs and platforms where the section plane cuts them. Thicknesses are typical, not measured.${roof ? ` Roof: ${roof.note}` : ''}`, refs: roof?.refs || [] };
  if (dark.length) mesh(dark, HOLLOW_FILL, -0.05);
  if (soffit.length) mesh(soffit, SOFFIT, -0.05);
  if (beam.length) mesh(beam, BEAM, -2.5); // in its place, a bay's half beyond the cut
  if (beamUp.length) mesh(beamUp, BEAM, -0.05); // above the modelled ceiling, which would hide it
  if (steel.length) mesh(steel, P.ink, -0.03);
  const top = x => cut.ground ? cut.ground.z(x) : 0;
  L2(outer, a0, DEEP, a1, DEEP); for (const a of [a0, a1]) L2(outer, a, top(a), a, DEEP);
  for (let x = a0; x < a1; x += 24) if (top(x) > ROCK_Z) L2(fine, x, ROCK_Z, Math.min(a1, x + 12), ROCK_Z);
  for (const [arr, mat] of [[fine, thin], [parts, seen], [segs, ink], [outer, bold]]) if (arr.length) { const l = new LineSegments2(new LineSegmentsGeometry().setPositions(arr), mat); l.renderOrder = 6; g.add(l); }
  // labels: depth ruler, levels, streets
  const labels = [];
  const lab = (html, x, z, cls, center = [0, 0.5]) => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; const o = new CSS2DObject(d); o.position.copy(place(x, z, -0.1)); o.center.set(...center); g.add(o); labels.push(o); };
  const ruler = [];
  for (let z = Math.floor(Math.max(0, spec.view?.zRange?.[1] ?? 0) / 10) * 10; z > BOTTOM; z -= 10) { lab(z === 0 ? 'street 0 ft' : `${levelTick(z)} ft`, a0 - 6, z, 'tick', [0, 0.5]); ruler.push([labels.at(-1), z]); }
  // the depth ruler rides along the left edge of the screen (caller passes the along-coordinate there)
  const setRuler = (x, px) => { const by = tickEvery(px); for (const [o, z] of ruler) { o.position.copy(place(x, z, -0.1)); if (z % by) o.visible = false; } };
  lab(`rock line, est.`, a0 + 8, ROCK_Z - 3, 'tick');
  // names stand in the ground beside what they name, on a short leader, never over the drawing; one per line and level.
  // Along a platform there is no side, so the line's name goes in the hollow under it
  const { kindAt } = cut, free = (x, z) => [EARTH, AIR].includes(kindAt(x, z));
  const beside = (html, [x0, x1], z) => {
    const right = free(x1 + 3, z) && free(x1 + 9, z); if (!right && !(free(x0 - 3, z) && free(x0 - 9, z))) return;
    lab(`<span class="lab sec">${html}</span>`, right ? x1 + 1.2 : x0 - 1.2, z, '', [right ? 0 : 1, 0.5]);
    labels.at(-1).userData.over = [right ? x1 + 3 : x0 - 3, z]; const d = labels.at(-1).element; d.style.cssText += `display:flex;align-items:center;flex-direction:${right ? 'row' : 'row-reverse'}`; d.insertAdjacentHTML('afterbegin', '<i style="width:18px;border-top:1px solid var(--ink)"></i>');
  };
  const depth = r => `<small style="display:inline">${levelTick(r.z)} ft</small>`, named = new Set(), whole = r => cut.roofs.map(R => R.box).filter(b => r.z > b[1] - 0.1 && r.z < b[3] && through(r).some(([p, q]) => q > b[0] && p < b[2]))[0];
  for (const r of rooms.filter(r => r.kind === 'platform' && through(r).length)) {
    const l = spec.lines[r.line], [x0, x1] = through(r)[0], b = whole(r), key = `${r.line}|${Math.round(r.z)}`, html = `<b style="color:${esc(l.color)}">●</b> ${esc(l.name)} ${depth(r)}`;
    if (named.has(key)) continue; named.add(key);
    if (x1 - x0 > 100) lab(html, (x0 + x1) / 2, r.z - 2.7, 'lab sec', [0.5, 0.5]); else beside(html, b ? [b[0], b[2]] : spec.shells.filter(s => r.z > s.floor && r.z < s.ceil).flatMap(through)[0] || [x0, x1], r.z + 5);
  }
  for (const r of rooms.filter(r => ['concourse', 'mezzanine', 'passage'].includes(r.kind) && r.name && !/landing/i.test(r.name) && through(r).length)) {
    const [x0, x1] = through(r).sort((a, b) => b[1] - b[0] - a[1] + a[0])[0];
    if (x1 - x0 > 30) beside(`${esc(r.name)} ${depth(r)}`, [x0, x1], r.z + r.ceil / 2);
  }
  for (const st of spec.streets) {
    const [, , c0, c1] = span(st.rect); const [x0, x1] = span(st.rect);
    if (at > c0 && at < c1) continue; // the street we stand in
    if (x1 - x0 < 120) lab(esc(st.name), (x0 + x1) / 2, 3, 'lab street', [0.5, 1]);
  }
  // the level you are on: a red line along its floors, and its name on the longest of them
  let marked = null;
  const tagAt = (tag, [a, b, z], x = (a + b) / 2) => tag.position.copy(place(x, z - 1.6, -0.1));
  const mark = l => {
    if (marked) { g.remove(marked.line, marked.tag); marked.line.geometry.dispose(); labels.splice(labels.indexOf(marked.tag), 1); marked.tag.element.remove(); marked = null; }
    const runs = l ? l.rooms.flatMap(r => through(r).map(([a, b]) => [a, b, r.z])).sort((a, b) => b[1] - b[0] - a[1] + a[0]) : []; if (!runs.length) return;
    const arr = []; for (const [a, b, z] of runs) L2(arr, a, z - 0.4, b, z - 0.4, 0.2);
    const line = new LineSegments2(new LineSegmentsGeometry().setPositions(arr), here); line.renderOrder = 7; g.add(line);
    lab(`${esc(l.name)} ${levelTick(l.z)} ft`, 0, 0, 'lab here', [0.5, 0]); tagAt(labels.at(-1), runs[0]); marked = { line, tag: labels.at(-1), runs };
  };
  // how to look at it on a phone: its room by `x`, across the screen, clear of the tray at the bottom
  const ROOM = [40, 80], RISE = 0.08; // ft across, the least and the most; how far up the screen, of its width
  const on = (x, wide = 0) => { // wide: the ft across to keep
    if (!marked) return null;
    const off = ([a, b]) => Math.max(a - x, x - b, 0), run = marked.runs.reduce((p, q) => (off(q) < off(p) ? q : p)), [a, b, z] = run, span = wide || Math.min(ROOM[1], Math.max(ROOM[0], (b - a) * 1.15)), half = span / 2, mid = b - a < span ? (a + b) / 2 : Math.max(a + half, Math.min(b - half, x)); tagAt(marked.tag, run, mid);
    return { x: mid, z: z + 5 - RISE * span, span };
  };
  // plane that clips away everything in front of the cut (local coords; caller moves it to world)
  const plane = axis === 'v' ? new THREE.Plane(new THREE.Vector3(0, 0, -1), -at) : new THREE.Plane(new THREE.Vector3(-1, 0, 0), at);
  // what to look at first: the station box the cut runs through nearest `x`, with the halls over and under it, and the street when it is near
  const NEAR = 30;
  const frame = x => {
    const boxes = [...cut.roofs.map(r => r.box), ...cut.stages], off = b => Math.max(b[0] - x, x - b[2], 0), main = (cut.stages.length ? cut.stages : boxes).reduce((a, b) => (!a || off(b) < off(a) || off(b) === off(a) && b[2] - b[0] > a[2] - a[0] ? b : a), null);
    if (!main) return null;
    if (cut.ground) { const b = boxes.concat(cut.ground.line.slice(1, -1).map(([p, z]) => [p, z, p, z])), [l, r, lo, hi] = [Math.min(...b.map(q => q[0])), Math.max(...b.map(q => q[2])), Math.min(...b.map(q => q[1])), Math.max(...b.map(q => q[3]))]; return { x: (l + r) / 2, w: r - l, z: (lo + hi) / 2, h: hi - lo, all: true }; } // the slope and all that lies under it
    const near = boxes.filter(b => b[0] < main[2] && b[2] > main[0]).sort((a, b) => b[3] - a[3]).reduce((s, b) => (Math.max(b[1] - s[1], s[0] - b[3]) < NEAR ? [Math.min(s[0], b[1]), Math.max(s[1], b[3])] : s), [main[1], main[3]]);
    const top = Math.abs(near[1]) < NEAR ? Math.max(near[1], 0) : near[1], bottom = near[0] > 0 && near[0] < NEAR ? 0 : near[0];
    // as wide as all it shows, unless a hall runs on too far to fit
    const seen = boxes.filter(b => b[1] < near[1] && b[3] > near[0] && b[0] < main[2] && b[2] > main[0]), l = Math.min(...seen.map(b => b[0])), r = Math.max(...seen.map(b => b[2])), [p, q] = r - l < 1.6 * (main[2] - main[0]) ? [l, r] : [main[0], main[2]];
    return { x: (p + q) / 2, w: q - p, z: (top + bottom) / 2, h: top - bottom };
  };
  return { group: g, plane, mark, on, ground: cut.ground, kindAt, frame, labels, setRuler, along: [a0, a1], viewDir: axis === 'v' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0) };
}
