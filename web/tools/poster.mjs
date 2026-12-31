// The poster: any station taken apart, floor by floor, on a sheet of its own from each of three sides (src/poster/layout.js
// ANGLES). A station's own file, src/poster/<id>.json, may name its floors and pick its close-ups; without one the rules do.
// Each floor is drawn alone, on clear paper, and laid over the ones below: it throws no shadow on what it was lifted
// from, and a guide passes behind the floor it rises to.
//   npm run build && npx vite preview --port 4173 &
//   node tools/poster.mjs <id> [--lay: only lay the sheet out again] [--angle crossing,cascade,spine] [--out dir] [--w 1600] [--dpr 1.5] [--pdf]
import { createRequire } from 'module';
import fs from 'fs';
import { GL, sheet, closeUp } from './frame.mjs';
import { SHEET, ANGLES, floorsOf, tierOf, footOf, headOf, guidesOf, arrange, layOut, crossings, crowdOf, nextStop } from '../src/poster/layout.js';
import { buildNav } from '../src/nav/navmesh.js';
import { sheetSvg, captionOf, tagOf, TITLES } from '../src/poster/sheet.js';
const { chromium } = createRequire(import.meta.url)('playwright');

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const id = process.argv[2], OUT = arg('--out', '/tmp/poster'), W = Number(arg('--w', 1600)), DPR = Number(arg('--dpr', 1)), BASE = process.env.URL || 'http://localhost:4173/?debug';
const at = f => new URL(f, import.meta.url), read = f => JSON.parse(fs.readFileSync(at(f))), own = `../src/poster/${id}.json`, hand = fs.existsSync(at(own)) ? read(own) : {};
const entry = read('../public/data/complexes/index.json').complexes.find(c => c.id === id), spec = read(`../public/data/complexes/${entry.file}`), { routes, stations } = read('../public/data/system.json'), DARK = new Set(['N', 'Q', 'R', 'W']);
const bullet = r => ({ id: r, color: (routes.find(x => x.id === r) || routes.find(x => x.id === 'GS') || routes[0]).color, dark: DARK.has(r) });
const linesOf = r => (r.line ? spec.lines[r.line].routes : r.name.split(' platform')[0].split(' ').filter(x => x.length === 1));
const rooms = spec.rooms.map(r => (r.kind === 'platform' ? { ...r, on: linesOf(r).join('') } : r)), floors = floorsOf(rooms, hand.floors), angles = ANGLES.filter(a => arg('--angle', a.id).split(',').includes(a.id)).map(a => ({ ...a, az: a.az + (spec.tracks[0].axis === 'u' ? 90 : 0) }));
for (const f of floors) f.routes = [...new Set(f.lines.join('').split(''))].map(bullet);
const { cell } = SHEET, cols = SHEET.w / cell, rows = SHEET.h / cell, guides = guidesOf(rooms, floors), LOOSE = 1.9; // the first look holds this many times the station's longest side
fs.mkdirSync(OUT, { recursive: true });

// ---------- what the close-ups show ----------
const mid = r => [(r.rect[0] + r.rect[2]) / 2, (r.rect[1] + r.rect[3]) / 2], size = r => (r.rect[2] - r.rect[0]) * (r.rect[3] - r.rect[1]), depth = z => `${Math.round(Math.abs(z))} ft ${z < 0 ? 'down' : 'up'}`, ramps = rooms.filter(r => r.ramp), rise = r => headOf(r) - footOf(r);
// down the middle of a platform, a quarter, half and three quarters of the way
const alongOf = r => { const [a, b, c, d] = r.rect, long = c - a > d - b, at = k => (r.poly ? [r.poly[Math.floor(k * r.poly.length / 2)], r.poly[r.poly.length - 1 - Math.floor(k * r.poly.length / 2)]].reduce((s, p) => [s[0] + p[0] / 2, s[1] + p[1] / 2], [0, 0]) : long ? [a + (c - a) * k, (b + d) / 2] : [(a + c) / 2, b + (d - b) * k]); return [0.25, 0.5, 0.75].map(k => [...at(k), r.z + 4]); };
// as high as a floor can be seen from without the one over it in the way
const under = (z, [a, b, c, d]) => Math.min(z + 13, ...rooms.filter(q => !q.ramp && q.kind !== 'street' && q.z > z + 4 && q.rect[0] < c && q.rect[2] > a && q.rect[1] < d && q.rect[3] > b).map(q => q.z - 0.5));
function closeUps() {
  const out = [], main = rooms.filter(r => r.kind === 'platform').sort((a, b) => size(b) - size(a));
  const gate = rooms.flatMap(r => (r.fare || []).map(f => ({ r, f, n: f.devices.reduce((s, d) => s + d[1], 0) }))).sort((a, b) => b.n - a.n)[0];
  if (gate) { const { r, f } = gate, [u, v] = f.line ? [(f.line[0] + f.line[2]) / 2, (f.line[1] + f.line[3]) / 2] : f.axis === 'u' ? [f.from + 1.5 * gate.n, f.at] : [f.at, f.from + 1.5 * gate.n]; out.push({ id: 'hall', name: 'Through the gates', note: `${rooms.flatMap(q => q.fare || []).flatMap(q => q.devices).reduce((s, d) => s + d[1], 0)} gates, ${depth(r.z)}`, look: [u, v, r.z + 3], top: under(r.z, r.rect), ft: 62, r: 112 }); }
  for (const f of floors) { const p = main.find(r => tierOf(floors, r.z) === f); if (p) out.push({ id: `p-${f.id}`, name: `On the ${f.routes.map(r => r.id).join(' ')}`, note: `Platform, ${depth(p.z)}`, along: alongOf(p), top: under(p.z, p.rect), ft: 60, r: 112 }); }
  const climb = ramps.filter(r => headOf(r) !== 0).sort((a, b) => rise(b) - rise(a))[0]; if (climb) out.push({ id: 'climb', name: 'The long climb', note: `${climb.kind === 'escalator' ? 'Escalators' : 'A stair'} rising ${Math.round(rise(climb))} ft`, look: [...mid(climb), (footOf(climb) + headOf(climb)) / 2], cut: null, top: headOf(climb) - 0.5, z: footOf(climb), ft: Math.max(45, rise(climb) * 2), r: 96 });
  // the entrance in the middle and those farthest out: whichever each sheet shows best
  const doors = spec.entrances.filter(e => e.type.startsWith('Stair') || e.type === 'Escalator'), far = (a, b) => (e, f) => f.u * a + f.v * b - e.u * a - e.v * b, some = doors.length ? [[...doors].sort((a, b) => Math.hypot(a.u, a.v) - Math.hypot(b.u, b.v))[0], ...[[1, 0], [-1, 0], [0, 1], [0, -1]].map(d => [...doors].sort(far(...d))[0])] : [];
  if (doors.length) out.push({ id: 'street', name: 'From the street', note: `One of ${spec.entrances.length} ways in`, along: [...new Set(some)].map(e => [e.u, e.v, 2]), cut: null, ft: 42, r: 84 });
  const mine = hand.bubbles || []; return [...out.filter(b => !mine.some(m => m.id === b.id && m.drop)).map(b => ({ ...b, ...mine.find(m => m.id === b.id) })), ...mine.filter(m => !m.drop && !out.some(b => b.id === m.id))];
}

const nav = buildNav(spec), crowd = crowdOf(nav.rooms, (r, u, v) => nav.contains(r, u, v));
// every train in and standing, on every line, and the halls with people in them: the same on the sheet and in the close-ups
const peopled = (p, above = false) => p.evaluate(({ crowd, above }) => {
  const { fx } = __nyt, S = new Set(), folk = []; fx.root.traverse(o => { if (o.userData.station) S.add(o.userData.station); if (o.userData.spot?.aboard) Object.defineProperty(o, 'visible', { get: () => false, set() {} }); else if (o.userData.spot && !o.userData.run && o.children[0]?.isSprite && o.children[0].userData.person !== 'you') folk.push(o); });
  for (const { cx } of S) for (const x of cx.parts.trains) { x.train.wear?.(x.train.routes?.[0]); Object.assign(x.train, { phase: 'dwell', low: x.train.stop, timer: 1e9 }); }
  for (const { cx } of S) if (cx.youPart) Object.defineProperty(cx.youPart.group, 'visible', { get: () => false, set() {} }); // nobody's own figure
  const own = [...S].find(x => x.root === fx.root) || [...S][0]; if (!folk.length) return;
  window.__top = 1e9; if (above) for (const { nav, cx } of S) for (const [rid, part] of cx.parts.rooms) { const r = nav.byId.get(rid), z = r.ramp ? Math.min(r.ramp.z0, r.ramp.z1) : r.z; let on = part.group.visible; Object.defineProperty(part.group, 'visible', { get: () => on && z < __top, set: v => { on = v; } }); } // a close-up looks in under the floor above
  const twin = o => { const all = []; o.traverse(x => all.push([x, x.userData])); for (const [x] of all) x.userData = {}; const k = o.clone(); for (const [x, u] of all) x.userData = u; k.children[0].userData = { ...o.children[0].userData }; return k; }; // three copies userData as text, which a loop in it breaks
  crowd.forEach((c, i) => { const part = own.cx.parts.rooms.get(c.room); if (!part) return; const g = twin(folk[(i * i * 31 + i * 7) % folk.length]); g.position.copy(own.at(c.u, c.v, c.z)); g.visible = true; part.group.add(g); });
}, { crowd, above });

const chrome = await chromium.launch(GL);
// the app gives up sharpness on a slow device, and one drawing at print size looks like one: here every frame says it was on time
const b = { newContext: async o => { const c = await chrome.newContext(o); await c.addInitScript(() => { const raf = window.requestAnimationFrame.bind(window); let was = 0, now = 0; window.requestAnimationFrame = f => raf(t => { if (t !== was) { was = t; now += 1000 / 60; } f(now); }); }); return c; }, close: () => chrome.close() };
// ---------- one page takes the station apart ----------
async function apart(w, dpr) {
  const p = await sheet(b, BASE, w, dpr, w * 1.5); p.on('pageerror', e => console.log(e.message));
  await closeUp(p, id, { ft: 600, at: 'outside' }); await peopled(p);
  const lost = await p.evaluate(({ floors }) => {
    const { fx } = __nyt, root = fx.root, stations = new Set(), all = [], lost = [], v3 = fx.overview.target, tier = z => floors.find(f => z >= f.from && z < f.to), foot = r => (r.ramp ? Math.min(r.ramp.z0, r.ramp.z1) : r.z);
    root.updateMatrixWorld(true); root.traverse(o => { if (o.userData.station) stations.add(o.userData.station); });
    const show = (o, on) => Object.defineProperty(o, 'visible', { get: on, set() {} }), hide = o => show(o, () => false);
    const paint = (t, hex) => { const [r, g, b] = [1, 3, 5].map(i => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2); t.group.traverse(o => { const a = o.userData.lodMax && o.geometry?.attributes.color; if (!a) return; let top = 0; for (let i = 0; i < a.count; i++) top = Math.max(top, a.getX(i) + a.getY(i) + a.getZ(i)); for (let i = 0; i < a.count; i++) { const k = (a.getX(i) + a.getY(i) + a.getZ(i)) / top; a.setXYZ(i, r * k, g * k, b * k); } a.needsUpdate = true; }); };
    // a surveyed track goes with the platform it runs up to; one that serves no platform here is another drawing's
    const ends = [...stations].flatMap(S => S.spec.tracks.flatMap(t => t.range.map(e => { const q = S.root.localToWorld(S.at(t.axis === 'v' ? t.at : e, t.axis === 'v' ? e : t.at, t.rail)); const c = S.root.localToWorld(S.at(t.axis === 'v' ? t.at : (t.range[0] + t.range[1]) / 2, t.axis === 'v' ? (t.range[0] + t.range[1]) / 2 : t.at, t.rail)), l = Math.hypot(q.x - c.x, q.z - c.z); return { q, z: t.rail + 4, h: [(q.x - c.x) / l, (q.z - c.z) / l], color: S.spec.lines[t.line].color }; })));
    const tracks = [...stations].flatMap(S => S.cx.parts.tunnels.filter(t => t.id.startsWith('track-'))), floorOf = new Map(), outs = [];
    const pts = new Map(tracks.map(t => { const m = []; let bed = null; t.group.traverse(o => { if (!bed && o.isMesh && !o.isInstancedMesh) bed = o; }); const a = bed?.geometry.attributes.position; for (let i = 0; a && i < a.count; i++) m.push(v3.clone().fromBufferAttribute(a, i).applyMatrix4(bed.matrixWorld)); return [t, m]; }));
    for (const { q, z, h, color } of ends) { let best = null; for (const [t, m] of pts) for (const x of m) { const d = Math.hypot(x.x - q.x, x.z - q.z); if (Math.abs(x.y - q.y) < 14 && d < 60 && (!best || d < best.d)) best = { t, d }; } if (best) { floorOf.set(best.t, tier(z).id); outs.push({ t: best.t, q, h, floor: tier(z).id }); paint(best.t, color); } }
    const put = (part, floor, track = false) => { if (!floor) { lost.push(part.id); return; } const holder = new root.constructor(); part.group.parent.add(holder); holder.add(part.group); const x = { part, holder, floor, track, on: true }; all.push(x); show(part.group, () => x.on); }; // a train places itself on every frame: lift what it stands in
    for (const { nav, cx } of stations) {
      for (const [id, part] of cx.parts.rooms) if (nav.byId.get(id).kind !== 'street') put(part, tier(foot(nav.byId.get(id))).id);
      for (const [, part] of cx.parts.shells) put(part, tier(Math.min(...part.rooms.map(q => foot(nav.byId.get(q))))).id);
      for (const part of cx.parts.trains) put(part, tier(part.train.t.rail + 4).id);
      for (const part of cx.parts.tunnels) if (!part.id.startsWith('track-')) put(part, tier(part.z + 4).id); else if (floorOf.has(part)) put(part, floorOf.get(part), true); else hide(part.group);
    }
    for (const t of tracks) t.group.traverse(o => { if (o.userData.lodMax) o.userData.lodMax = 1e9; else if (o.userData.lod >= 1.2) o.userData.lod = 1e9; }); // beyond the station a track is its line's colour, as on the map
    for (const o of __nyt.scene.children) if (o !== root && !o.isLight && !o.isCamera) hide(o); // the city is another drawing
    const rest = ms => new Promise(r => setTimeout(r, ms)), src = document.querySelector('#stage canvas');
    window.__p = {
      all,
      // where each floor's tracks leave, each way: the farthest point of them still on the sheet
      ways: lift => { const c = __nyt.camera, out = []; c.updateMatrixWorld(); for (const { t, q, h, floor } of outs) { const at = []; for (const x of pts.get(t)) { const far = (x.x - q.x) * h[0] + (x.z - q.z) * h[1]; if (far < 25) continue; const s = x.clone(); s.y += lift[floor]; s.project(c); const p = [(s.x + 1) / 2, (1 - s.y) / 2]; if (p[0] > 0.05 && p[0] < 0.95 && p[1] > 0.035 && p[1] < 0.965) at.push([far, p]); } out.push({ floor, heading: [h[0], -h[1]], at: at.sort((a, b) => b[0] - a[0]).map(x => x[1]) }); } return out; },
      look: async (at, a, ft) => { const az = a.az * Math.PI / 180, el = a.el * Math.PI / 180, dir = v3.clone().set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).applyQuaternion(root.quaternion); __nyt.rig.view(root.localToWorld(v3.clone().set(...at)), dir, ft, false); const c = __nyt.camera; for (let was = '', still = 0; still < 4;) { await new Promise(requestAnimationFrame); const now = `${c.matrixWorld.elements}${c.zoom}`; still = now === was ? still + 1 : 0; was = now; } await rest(300); },
      shot: async on => { for (const x of all) x.on = on(x); await rest(250); for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame); const k = document.createElement('canvas'); k.width = src.width; k.height = src.height; const g = k.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0); return g.getImageData(0, 0, k.width, k.height); },
      clear: (d, paper) => { const P = paper.data, D = d.data; for (let i = 0; i < D.length; i += 4) if (Math.abs(D[i] - P[i]) + Math.abs(D[i + 1] - P[i + 1]) + Math.abs(D[i + 2] - P[i + 2]) < 7) D[i + 3] = 0; return d; },
      where: (u, v, z) => { const c = __nyt.camera; c.updateMatrixWorld(); const q = root.localToWorld(v3.clone().set(u, z, -v)).project(c); return [(q.x + 1) / 2, (1 - q.y) / 2]; },
      // the middle of the sheet, moved by so many ft across it and down it: a point of the station's own frame
      moved: (at, dx, dy) => { const c = __nyt.camera; c.updateMatrixWorld(); const R = v3.clone().setFromMatrixColumn(c.matrixWorld, 0), U = v3.clone().setFromMatrixColumn(c.matrixWorld, 1); return root.worldToLocal(root.localToWorld(v3.clone().set(...at)).addScaledVector(R, dx).addScaledVector(U, -dy)).toArray(); },
    };
    return lost;
  }, { floors });
  if (lost.length) console.log('on no floor:', lost.join(' '));
  return p;
}
// what each floor covers on the paper, `n` cells across: { floor: { w, h, on } }, the rooms and the tracks apart
const masks = (p, w, h) => p.evaluate(async ({ ids, w, h }) => {
  const P = __p, paper = await P.shot(() => false), out = {}, small = d => { const k = document.createElement('canvas'), g = k.getContext('2d', { willReadFrequently: true }), on = Array(w * h).fill(0); for (let i = 3, n = 0; i < d.data.length; i += 4, n++) if (d.data[i]) on[Math.min(h - 1, Math.floor(Math.floor(n / d.width) * h / d.height)) * w + Math.min(w - 1, Math.floor((n % d.width) * w / d.width))] = 1; return { w, h, on }; };
  for (const id of ids) { out[id] = small(P.clear(await P.shot(x => x.floor === id && !x.track), paper)); }
  return out;
}, { ids: floors.map(f => f.id), w, h });

async function draw(a, small, big, shots) {
  const rects = rooms.filter(r => !r.ramp && r.kind !== 'street').map(r => r.rect), lo = [0, 1].map(k => Math.min(...rects.map(r => r[k]))), hi = [2, 3].map(k => Math.max(...rects.map(r => r[k])));
  const C = [(lo[0] + hi[0]) / 2, floors.at(-1).z / 2, -(lo[1] + hi[1]) / 2], ft0 = Math.hypot(hi[0] - lo[0], hi[1] - lo[1]) * LOOSE;
  let set = hand.angles?.[a.id];
  if (!set) {
    await small.evaluate(({ C, a, ft0 }) => { for (const x of __p.all) x.holder.position.y = 0; return __p.look(C, a, ft0); }, { C, a, ft0 });
    set = arrange(floors, await masks(small, cols, rows), { ft: ft0 / rows, el: a.el, area: [30, 44, SHEET.w - 30, SHEET.h - 60] });
  }
  const per = set.ft / SHEET.h;
  // the same view, floors lifted: what the drawing covers, then the drawing
  const res = await big.evaluate(async ({ C, a, set, ft0, floors, guides, out, cols, rows }) => {
    const P = __p, gone = id => out.some(o => (o.id.endsWith('*') ? id.startsWith(o.id.slice(0, -1)) : o.id === id));
    for (const x of P.all) x.holder.position.y = set.lift[x.floor];
    if (set.at) await P.look([set.at[0], set.at[2], -set.at[1]], a, set.ft); else { await P.look(C, a, ft0); await P.look(P.moved(C, set.dx, set.dy), a, set.ft); }
    const paper = await P.shot(() => false), layers = [], busy = Array(cols * rows).fill(0), seen = {}, whole = {}, sizes = [paper.width];
    for (const f of [...floors].reverse()) {
      let img = null; const cells = [];
      if (P.all.some(x => x.floor === f.id)) {
        const d = P.clear(await P.shot(x => x.floor === f.id && !gone(x.part.id)), paper), k = document.createElement('canvas'), n = new Uint16Array(cols * rows); sizes.push(d.width); k.width = d.width; k.height = d.height; k.getContext('2d').putImageData(d, 0, 0); img = k.toDataURL('image/png');
        for (let y = 0; y < d.height; y++) for (let x = 0; x < d.width; x++) if (d.data[(y * d.width + x) * 4 + 3]) n[Math.floor(y * rows / d.height) * cols + Math.floor(x * cols / d.width)]++;
        n.forEach((c, i) => { if (c > 2) { busy[i] = 1; for (const s of [...Object.values(seen), ...Object.values(whole)]) s.delete(i); cells.push(i); } });
        whole[f.id] = new Set(cells);
        if (P.all.some(x => x.floor === f.id && x.track)) { // a floor is named by its rooms, not by a track far down the line
          const r = P.clear(await P.shot(x => x.floor === f.id && !x.track), paper), own = cells.filter(i => r.data[(Math.floor((Math.floor(i / cols) + 0.5) * r.height / rows) * r.width + Math.floor((i % cols + 0.5) * r.width / cols)) * 4 + 3]); cells.length = 0; cells.push(...own);
        }
        for (const i of cells) busy[i] = 2;
      }
      seen[f.id] = new Set(cells);
      layers.push({ id: f.id, img, guides: guides.filter(g => g.from === f.id).map(g => [...P.where(g.u, g.v, g.z + set.lift[g.from]), ...P.where(g.u, g.v, g.z + set.lift[g.to])]) });
    }
    return { layers, busy, sizes, ways: P.ways(set.lift), all: Object.fromEntries(Object.entries(whole).map(([k, s]) => [k, [...s]])), seen: Object.fromEntries(Object.entries(seen).map(([k, s]) => [k, [...s]])) };
  }, { C, a, set, ft0, floors, guides, out: hand.out || [], cols, rows });
  if (new Set(res.sizes).size > 1) throw new Error(`${a.id}: the drawing changed size part way (${res.sizes})`);
  const full = res.busy.filter(Boolean).length / res.busy.length; if (full > 0.75) throw new Error(`${a.id}: the paper moved between two pictures (${Math.round(full * 100)}% drawn on)`);
  const S = ([x, y]) => [x * SHEET.w, y * SHEET.h], where = async ([u, v, z]) => S(await big.evaluate(q => __p.where(...q), [u, v, z + set.lift[tierOf(floors, z).id]]));
  for (const l of res.layers) l.guides = l.guides.map(g => [...S(g.slice(0, 2)), ...S(g.slice(2))]);
  // names: each floor by a corner of its own floor that shows
  const seen = Object.fromEntries(Object.entries(res.seen).map(([k, l]) => [k, new Set(l)])), shows = (f, [x, y]) => x > 60 && x < 940 && y > 60 && y < 1440 && seen[f.id].has(Math.floor(y / cell) * cols + Math.floor(x / cell));
  const onSheet = list => big.evaluate(l => l.map(q => __p.where(...q)), list).then(l => l.map(S));
  const corners = {}; for (const f of floors) { const own = rooms.filter(r => !r.ramp && r.kind !== 'street' && tierOf(floors, r.z) === f && (r.kind === 'platform') === (f.name === 'Platforms')); corners[f.id] = (await onSheet(own.flatMap(r => { const c = mid(r); return (r.poly || [[r.rect[0], r.rect[1]], [r.rect[2], r.rect[1]], [r.rect[2], r.rect[3]], [r.rect[0], r.rect[3]]]).flatMap(([u, v]) => [0.08, 0.2].map(k => [u + (c[0] - u) * k, v + (c[1] - v) * k, r.z + set.lift[f.id]])); }))).filter(p => shows(f, p)); }
  const pips = f => { const l = corners[f.id]; return l.length ? [[1, 0], [-1, 0], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]].map(([a, b]) => l.reduce((m, p) => (p[0] * a + p[1] * b > m[0] * a + m[1] * b ? p : m))) : []; };
  const tags = floors.filter(f => f.size).map(f => { const down = ramps.filter(r => tierOf(floors, footOf(r)) === f && tierOf(floors, headOf(r)) !== f).length; return { id: `f-${f.id}`, name: f.name, lines: f.routes, notes: [depth(f.z), down ? `${down} ${down > 1 ? 'ways' : 'way'} up from here` : null].filter(Boolean), at: pips(f) }; }).filter(t => t.at.length);
  // where the trains go: a name at each end, by the farthest track that shows
  const here = stations.find(s => s.id === entry.anchor_stop);
  const open = Object.fromEntries(Object.entries(res.all).map(([k, l]) => [k, new Set(l)])), clear = (f, l) => l.map(S).find(([x, y]) => open[f.id].has(Math.floor(y / cell) * cols + Math.floor(x / cell)));
  for (const f of floors) { const mine = res.ways.filter(w => w.floor === f.id), done = []; for (const w of mine) { if (done.some(h => h[0] * w.heading[0] + h[1] * w.heading[1] > 0)) continue; done.push(w.heading); const to = nextStop(stations, here, f.routes.map(r => r.id), w.heading), same = mine.filter(x => x.heading[0] * w.heading[0] + x.heading[1] * w.heading[1] > 0).map(x => clear(f, x.at)).filter(Boolean); if (to && same.length) tags.push({ id: `to-${f.id}-${done.length}`, lines: f.routes, name: `to ${to}`, notes: [], at: same }); } }
  // the smaller halls, by name
  for (const r of rooms) if (!r.ramp && r.kind !== 'platform' && r.kind !== 'street' && !floors.some(f => f.name === r.name || (f.size && f.z === r.z)) && size(r) > 2500) { const at = await where([...mid(r), r.z]); if (shows(tierOf(floors, r.z), at)) tags.push({ id: `r-${r.id}`, name: '', notes: [r.name, `${depth(r.z)}`], at: [at] }); }
  // a close-up taken at several spots is tied to one that shows on this sheet
  const bubbles = []; for (const s of shots) { const alts = []; for (const x of s.alts) { const z = s.z ?? x.spot[2], f = tierOf(floors, z), [at] = (await onSheet([[x.spot[0], x.spot[1], x.spot[2] + set.lift[f.id]]])); alts.push({ at, img: x.img, seen: shows(f, at) }); } bubbles.push({ ...s, alts: alts.some(x => x.seen) ? alts.filter(x => x.seen) : alts }); }
  const busy = res.busy; for (const g of res.layers.flatMap(l => l.guides)) for (let y = Math.min(g[1], g[3]); y < Math.max(g[1], g[3]); y += cell) { const i = Math.floor(y / cell) * cols + Math.floor(g[0] / cell); if (i >= 0 && i < busy.length) busy[i] = 2; }
  fs.writeFileSync(`${OUT}/${a.id}.json`, JSON.stringify({ layers: res.layers, busy, tags, bubbles, per, set }));
}
// the sheet, laid out from what was drawn: quick, so it can be done over alone (--lay)
async function lay(a) {
  const { layers, busy, tags, bubbles, per, set } = JSON.parse(fs.readFileSync(`${OUT}/${a.id}.json`)), said = closeUps(); for (const x of bubbles) Object.assign(x, (({ name, note, r }) => ({ name, note, r }))(said.find(c => c.id === x.id) || x));
  const shown = bubbles.map(x => ({ ...x, alts: x.alts.filter(({ at }) => at[0] > 0 && at[0] < SHEET.w && at[1] > 0 && at[1] < SHEET.h) })).filter(x => x.alts.length);
  const laid = layOut(TITLES, shown.map(x => ({ id: x.id, r: x.r, ...captionOf(x), at: x.alts.map(y => y.at) })), tags.map(t => ({ id: t.id, ...tagOf(t), at: t.at, must: t.id.startsWith('f-') })), busy); if (!laid) { console.log(a.id, 'no room for the bubbles'); return; }
  const { put, k, shape } = laid;
  const none = Object.keys(put).filter(i => !put[i]); if (none.length) console.log(a.id, 'no room for', none.join(' '));
  const mine = [...new Set(floors.flatMap(f => f.routes.map(r => r.id)))].map(bullet), name = hand.title || entry.name.split('-');
  const svg = sheetSvg({ layers, per, fonts, shape, at: put.title || { x: 270, y: 1300 }, bubbles: shown.filter(x => put[x.id]).map(x => ({ ...x, r: put[x.id].r, put: put[x.id], img: x.alts.find(y => y.at === put[x.id].line[1]).img })), tags: tags.filter(t => put[t.id]).map(t => ({ ...t, put: put[t.id] })),
    title: { rows: name, lines: mine, facts: [`${(entry.riders / 1e6).toFixed(1)} million riders a year`, `${spec.entrances.length} ways in, ${ramps.length} stairs and escalators`], depths: floors.filter(f => f.size || f.id === 'street').map(f => ({ name: f.routes.length ? f.routes.map(r => r.id).join(' ') : f.name, z: f.z, color: f.routes[0]?.color })),
      small: [`${a.name}. Every floor is lifted straight up from where it lies; a red dash joins each stair to where it lands. Drawn from open data; depths and halls are partly estimated.`] } });
  const lines = Object.values(put).map(x => x?.line).filter(Boolean); if (crossings(lines).length) console.log(a.id, 'leaders cross');
  fs.writeFileSync(`${OUT}/${a.id}.svg`, svg);
  const p = await (await b.newContext({ viewport: { width: W, height: W * 1.5 }, deviceScaleFactor: DPR })).newPage(); await p.setContent(`<style>@page{size:24in 36in;margin:0}html,body{margin:0;height:100%}svg{display:block}</style>${svg}`); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
  await p.screenshot({ path: `${OUT}/${a.id}.png` }); if (process.argv.includes('--pdf')) await p.pdf({ path: `${OUT}/${a.id}.pdf`, width: '24in', height: '36in', printBackground: true, pageRanges: '1' });
  console.log(a.id, JSON.stringify({ ft: Math.round(set.ft), lift: Object.fromEntries(Object.entries(set.lift).map(([k, v]) => [k, Math.round(v)])), k: +k.toFixed(2) })); await p.close();
}
const face = (family, weight, file) => `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff2;base64,${fs.readFileSync(at(`../node_modules/${file}`)).toString('base64')})}`;
const fonts = face('Archivo', '100 900', '@fontsource-variable/archivo/files/archivo-latin-wght-normal.woff2') + [500, 700].map(w => face('Archivo Narrow', w, `@fontsource/archivo-narrow/files/archivo-narrow-latin-${w}-normal.woff2`)).join('');

// each close-up is tried from several sides, and at several spots along a platform; the one with the most drawn and the least
// blank paper is kept. They are the same on every sheet, so they are kept beside it (--again to choose afresh)
async function closeUpsDrawn() {
  const kept = `${OUT}/close-ups.json`, old = fs.existsSync(kept) && !process.argv.includes('--again') ? JSON.parse(fs.readFileSync(kept)) : {}, todo = closeUps(), out = [];
  const key = c => JSON.stringify(c), queue = todo.filter(c => old[c.id]?.key !== key(c));
  const best = async (p, c) => {
    const ways = c.turn !== undefined ? [c] : [35, -35, 145, 215].flatMap(turn => (c.along || [c.look]).map(look => ({ ...c, look, turn }))); const tops = new Map();
    for (const w of ways) {
      const { r, name, note, along, z, top, id: _, ...how } = w; await p.evaluate(t => { window.__top = t; }, top ?? 1e9); await closeUp(p, id, how);
      const s = await p.evaluate(() => {
        const { fx, rig } = __nyt, t = fx.root.worldToLocal(rig.target().clone()), src = document.querySelector('#stage canvas'), k = Object.assign(document.createElement('canvas'), { width: 120, height: 120 }), g = k.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0, 120, 120);
        const d = g.getImageData(0, 0, 120, 120).data; let blank = 0, busy = 0, n = 0;
        for (let i = 0; i < 14400; i++) { const x = i % 120, y = i / 120 | 0; if (Math.hypot(x - 60, y - 60) > 59) continue; n++; const [R, G, B] = [d[4 * i], d[4 * i + 1], d[4 * i + 2]]; if (Math.abs(R - 237) < 5 && Math.abs(G - 237) < 5 && Math.abs(B - 235) < 5) blank++; busy += Math.min(90, Math.abs(R - d[4 * i + 4]) + Math.abs(G - d[4 * i + 5]) + Math.abs(B - d[4 * i + 6])); }
        const f = document.createElement('canvas'); f.width = src.width; f.height = src.height; f.getContext('2d').drawImage(src, 0, 0);
        return { score: busy / n / 30 - 2 * blank / n, spot: [t.x, -t.z, t.y], img: f.toDataURL('image/webp', 0.93), turn: null };
      });
      const k = JSON.stringify(w.look), was = tops.get(k); if (!was || s.score > was.score) tops.set(k, { score: s.score, spot: s.spot, img: s.img });
    }
    return { alts: [...tops.values()].sort((a, b) => b.score - a.score) };
  };
  if (queue.length) await Promise.all([0, 1, 2].map(async () => { const p = await sheet(b, BASE, 460, 1.6 * Math.max(1, DPR)); await closeUp(p, id, { ft: 600, at: 'outside' }); await peopled(p, true); for (let c; (c = queue.shift());) { old[c.id] = { key: key(c), ...await best(p, c) }; fs.writeFileSync(`${OUT}/close-${c.id}.webp`, Buffer.from(old[c.id].alts[0].img.split(',')[1], 'base64')); fs.writeFileSync(kept, JSON.stringify(old)); } await p.close(); }));
  for (const c of todo) out.push({ ...c, alts: old[c.id].alts }); return out;
}
const t0 = Date.now(), log = s => console.log(s, ((Date.now() - t0) / 1000).toFixed(0) + 's');
if (!process.argv.includes('--lay')) {
  const [shots, small, big] = await Promise.all([closeUpsDrawn(), angles.every(a => hand.angles?.[a.id]) ? null : apart(400, 1), apart(W, DPR)]); log('ready');
  for (const a of angles) { await draw(a, small, big, shots); log(a.id); }
}
await Promise.all(angles.map(lay)); log('laid out'); await b.close();
