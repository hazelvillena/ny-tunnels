// The poster: any station taken apart, floor by floor, on a sheet of its own from each of three sides (src/poster/layout.js
// ANGLES). A station's own file, src/poster/<id>.json, may name its floors and pick its close-ups; without one the rules do.
// Each floor is drawn alone, on clear paper, and laid over the ones below: it throws no shadow on what it was lifted
// from, and a guide passes behind the floor it rises to.
//   npm run build && npx vite preview --port 4173 &
//   node tools/poster.mjs <id> [--lay: only lay the sheet out again] [--angle crossing,cascade: only these; without it, two versions that pass] [--out dir] [--w 1600] [--dpr 1.5] [--pdf]
import { createRequire } from 'module';
import fs from 'fs'; import { execFile } from 'child_process';
import { GL, sheet, closeUp } from './frame.mjs';
import { LEVEL, SHEET, ANGLES, VERSIONS, versions, settle, floorsOf, tierOf, footOf, headOf, guidesOf, arrange, layOut, dashes, faults, crowdOf, nextStop, nextStops, leaveBy, shaftsOf, framed } from '../src/poster/layout.js';
import { buildNav } from '../src/nav/navmesh.js';
import { bent } from '../src/core/bend.js';
import { runOf, turnedOut } from '../src/core/shape.js';
import { footZ } from '../src/station/stairs.js';
import { W as WIDE, H as HIGH, PX_PER_FT, FACINGS, FRAMES } from '../src/people/pixel.js';
import { sheetSvg, captionOf, tagOf, setGlyphs, wrap, TYPE, TITLES } from '../src/poster/sheet.js';
const { chromium } = createRequire(import.meta.url)('playwright');

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const id = process.argv[2], OUT = arg('--out', '/tmp/poster'), W = Number(arg('--w', 1600)), DPR = Number(arg('--dpr', 1)), BASE = process.env.URL || 'http://localhost:4173/?debug';
const at = f => new URL(f, import.meta.url), read = f => JSON.parse(fs.readFileSync(at(f))), own = `../src/poster/${id}.json`, hand = fs.existsSync(at(own)) ? read(own) : {};
const entry = read('../public/data/complexes/index.json').complexes.find(c => c.id === id), drawings = read('../public/data/complexes/index.json').complexes, spec = read(`../public/data/complexes/${entry.file}`), { routes, stations } = read('../public/data/system.json'), DARK = new Set(['N', 'Q', 'R', 'W']);
// a route with no colour of its own on record (W) wears that of the routes it runs with; a shuttle (S) the shuttles' grey
const colorOf = r => (routes.find(x => x.id === r) || routes.find(x => r !== 'S' && stations.some(s => s.routes.includes(r) && s.routes.includes(x.id))) || routes.find(x => x.id === 'GS') || routes[0]).color, bullet = r => ({ id: r, color: colorOf(r), dark: DARK.has(r) });
// where a point of the plan really lies: a station on a curve is laid out as if it were straight
const real = ([u, v, ...z]) => [...bent(spec.frame.bend, u, v).slice(0, 2), ...z];
const linesOf = r => (r.line ? spec.lines[r.line].routes : r.name.split(' platform')[0].split(' ').filter(x => x.length === 1));
const rooms = spec.rooms.map(r => (r.kind === 'platform' ? { ...r, on: linesOf(r).join('') } : r)), floors = floorsOf(rooms, hand.floors), asked = arg('--angle'), angles = ANGLES.filter(a => (!asked || asked.split(',').includes(a.id)) && (!process.argv.includes('--lay') || fs.existsSync(`${arg('--out', '/tmp/poster')}/${a.id}.json`))).map(a => ({ ...a, az: a.az + (spec.tracks[0].axis === 'u' ? 90 : 0), wide: !!hand.angles?.[a.id]?.wide }));
// a side marked `wide` in the station's file goes on a landscape sheet, in a run of its own
const LAND = angles.length > 0 && angles.every(a => a.wide); if (LAND) [SHEET.w, SHEET.h] = [SHEET.h, SHEET.w];
const PX = [W * SHEET.w / 1000, W * SHEET.h / 1000], INCH = [SHEET.w, SHEET.h].map(n => `${n * 24 / 1000}in`);
for (const f of floors) f.routes = [...new Set(f.lines.join('').split(''))].map(bullet);
const { cell } = SHEET, cols = SHEET.w / cell, rows = SHEET.h / cell, lifts = [...new Map(drawings.filter(c => c.id === id || (c.hub && c.hub.id === entry.hub?.id)).flatMap(c => { const d = c.id === id ? spec : read(`../public/data/complexes/${c.file}`); return (d.equipment || []).filter(e => e.kind === 'elevator').map(e => { const [u, v] = d === spec ? real([e.u, e.v]) : framed(bent(d.frame.bend, e.u, e.v), d.frame, spec.frame); return [e.code, { ...e, u, v }]; }); })).values()], guides = [...guidesOf(rooms, floors, spec.frame.bend), ...shaftsOf(lifts, floors)], RUN = 100, LOOSE = 1.9; // ft a tunnel is drawn past its platforms; the first look holds this many times the station's longest side
fs.mkdirSync(OUT, { recursive: true });

// ---------- what the close-ups show ----------
const mid = r => [(r.rect[0] + r.rect[2]) / 2, (r.rect[1] + r.rect[3]) / 2], size = r => (r.rect[2] - r.rect[0]) * (r.rect[3] - r.rect[1]), depth = z => `${Math.round(Math.abs(z))} ft ${z < 0 ? 'down' : 'up'}`, ramps = rooms.filter(r => r.ramp), rise = r => headOf(r) - footOf(r);
// down the middle of a platform, a quarter, half and three quarters of the way
const alongOf = (r, ks = [0.25, 0.5, 0.75]) => { const [a, b, c, d] = r.rect, long = c - a > d - b, at = k => (r.poly ? [r.poly[Math.floor(k * r.poly.length / 2)], r.poly[r.poly.length - 1 - Math.floor(k * r.poly.length / 2)]].reduce((s, p) => [s[0] + p[0] / 2, s[1] + p[1] / 2], [0, 0]) : long ? [a + (c - a) * k, (b + d) / 2] : [(a + c) / 2, b + (d - b) * k]); return ks.map(k => [...at(k), r.z + 4]); };
// as high as a floor can be seen from without the one over it in the way
const under = (z, [a, b, c, d]) => Math.min(z + 13, ...rooms.filter(q => !q.ramp && q.kind !== 'street' && q.z > z + 4 && q.rect[0] < c && q.rect[2] > a && q.rect[1] < d && q.rect[3] > b).map(q => q.z - 0.5));
// how each kind of close-up is framed: `ft` across (a climb: times its rise), `low` how near the ground the eye is (1: as on the sheet), `r` its size on the sheet
const VIEW = { hall: { ft: 36, low: 0.62, r: 118 }, platform: { ft: 40, low: 0.62, r: 118 }, climb: { ft: 0.95, low: 0.9, r: 90 }, street: { ft: 32, low: 0.7, r: 92 } };
// each says the one thing worth noticing there, from what is on record; a note may depend on the spot shown
const called = f => (f.id === 'street' ? 'the street' : f.name === 'Platforms' ? `the ${f.routes.length > 4 ? 'upper' : f.routes.map(r => r.id).join(' ')} platform${rooms.filter(r => r.kind === 'platform' && tierOf(floors, r.z) === f).length > 1 ? 's' : ''}` : `the ${f.name.toLowerCase()}`);
const layouts = Object.fromEntries(drawings.filter(c => c.id === id || (c.hub && c.hub.id === entry.hub?.id)).flatMap(c => Object.values(read(`../public/data/complexes/${c.file}`).lines).map(l => [l.routes.join(''), l.layout || '']))); // how each line's tracks and platforms lie
const hereOf = stop => stations.find(s => s.id === drawings.find(c => c.id === stop).anchor_stop), stopAfter = (stop, on, heading) => nextStop(stations, hereOf(stop), on, heading);
const endsOf = on => { const c = drawings.filter(c => c.id === id || (c.hub && c.hub.id === entry.hub?.id)).find(c => Object.values(read(`../public/data/complexes/${c.file}`).lines).some(l => l.routes.join('') === on)); if (!c) return []; const b = read(`../public/data/complexes/${c.file}`).frame.bearing_deg * Math.PI / 180; return [1, -1].map(k => stopAfter(c.id, [...on], [k * Math.sin(b), k * Math.cos(b)])).filter(Boolean); }; // the next stop each way
const sayOf = (p, f) => {
  const l = layouts[p.on] || '', deep = depth(p.z);
  const ends = endsOf(p.on);
  if (/^4 tracks, two island/.test(l)) return { name: 'Island platforms', note: `${deep}. Local trains stop on one side of each platform, express trains on the other` };
  if (/^2 tracks, island/.test(l)) return ends.length === 2 ? { name: 'Island platform', note: `${deep}. Trains to ${ends[0]} on one side, to ${ends[1]} on the other` } : { name: 'Island platform', note: `${deep}, with a track each way` };
  return { name: 'Platform', note: [l, deep].filter(Boolean).join('. ') };
};
// what a hall is for: the floors its stairs reach
const linksOf = r => {
  const own = ramps.filter(q => [footOf(q), headOf(q)].some(z => Math.abs(z - r.z) < 2) && q.rect[0] < r.rect[2] + 20 && q.rect[2] > r.rect[0] - 20 && q.rect[1] < r.rect[3] + 20 && q.rect[3] > r.rect[1] - 20), to = [...new Set(own.map(q => tierOf(floors, Math.abs(footOf(q) - r.z) < 2 ? headOf(q) : footOf(q))))].sort((a, b) => a.z - b.z).map(called), by = own.every(q => q.kind === 'escalator') ? 'Escalators' : own.every(q => q.kind === 'stair') ? 'Stairs' : 'Stairs and escalators';
  return to.length > 1 ? `${by} link ${to[0]} to ${to.slice(1).join(' and ')}` : to.length ? `${by} to ${to[0]}` : '';
};
const climbOf = c => {
  const a = floors.indexOf(tierOf(floors, headOf(c))), b = floors.indexOf(tierOf(floors, footOf(c))), past = floors.slice(a + 1, b).find(f => f.routes.length), n = ramps.filter(r => r.kind === c.kind && footOf(r) === footOf(c) && headOf(r) === headOf(c) && Math.hypot(mid(r)[0] - mid(c)[0], mid(r)[1] - mid(c)[1]) < 25).length;
  return { name: `${c.kind === 'escalator' ? 'Escalator' : 'Stair'}${n > 1 ? 's' : ''} to ${called(floors[a])}`, note: `${c.kind === 'escalator' ? (n > 1 ? `${['Two', 'Three', 'Four'][n - 2] || n} escalators climb` : 'An escalator climbs') : 'A stair climbs'} ${Math.round(rise(c))} ft, from ${called(floors[b])}${past ? `, passing ${called(past)}` : ` to ${called(floors[a])}`}` };
};
// down the middle of a platform, where the most room is between one stair and the next
const betweenStairs = p => {
  const u = p.rect[2] - p.rect[0] > p.rect[3] - p.rect[1], [a, b] = u ? [p.rect[0], p.rect[2]] : [p.rect[1], p.rect[3]], [c, d] = u ? [p.rect[1], p.rect[3]] : [p.rect[0], p.rect[2]], i = u ? 0 : 1, on = ramps.filter(r => [footOf(r), headOf(r)].some(z => Math.abs(z - p.z) < 4) && r.rect[1 - i] < d && r.rect[3 - i] > c).map(r => [r.rect[i], r.rect[i + 2]]).sort((x, y) => x[0] - y[0]), gaps = []; let at = a;
  for (const [x, y] of [...on, [b, b]]) { if (x > at) gaps.push([at, x]); at = Math.max(at, y); }
  return alongOf(p, gaps.sort((x, y) => y[1] - y[0] - x[1] + x[0]).slice(0, 3).map(([x, y]) => ((x + y) / 2 - a) / (b - a)));
};
function closeUps() {
  const out = [], many = new Set(floors.flatMap(f => f.lines)).size > 1, main = rooms.filter(r => r.kind === 'platform').sort((a, b) => size(b) - size(a)), wide = rooms.flatMap(r => (r.fare || []).map(f => ({ r, f, n: f.devices.reduce((s, d) => s + d[1], 0) }))), most = Math.max(...wide.map(g => g.n));
  const middle = ({ f, n }) => (f.line ? [(f.line[0] + f.line[2]) / 2, (f.line[1] + f.line[3]) / 2] : f.axis === 'u' ? [f.from + 1.5 * n, f.at] : [f.at, f.from + 1.5 * n]), gates = wide.filter(g => g.n > 0.6 * most).sort((a, b) => b.n - a.n).slice(0, 5);
  if (gates.length) out.push({ id: 'hall', name: 'Fare gates', note: ([x, y]) => `${[...wide].sort((a, b) => Math.hypot(middle(a)[0] - x, middle(a)[1] - y) - Math.hypot(middle(b)[0] - x, middle(b)[1] - y))[0].n} of the station's ${wide.reduce((s, g) => s + g.n, 0)} gates${many ? '. One fare covers a change to any line inside' : ''}`, along: gates.map(g => [...middle(g), g.r.z + 3]), top: under(gates[0].r.z, gates[0].r.rect), ...VIEW.hall });
  for (const f of floors) { const p = main.find(r => tierOf(floors, r.z) === f); if (p) out.push({ id: `p-${f.id}`, ...sayOf(p, f), lines: [...p.on].map(bullet), along: betweenStairs(p), top: under(p.z, p.rect), ...VIEW.platform }); }
  const climbs = ramps.filter(r => headOf(r) !== 0).sort((a, b) => rise(b) - rise(a)), climb = climbs[0], like = climbs.filter((r, i) => rise(r) > 0.75 * rise(climb) && r.kind === climb.kind && !climbs.slice(0, i).some(q => Math.hypot(mid(q)[0] - mid(r)[0], mid(q)[1] - mid(r)[1]) < 25)).slice(0, 3);
  if (climb) out.push({ id: 'climb', ...climbOf(climb), along: like.map(r => [...mid(r), (footOf(r) + headOf(r)) / 2, headOf(r) - 0.5]), cut: null, z: footOf(climb), ...VIEW.climb, ft: Math.max(38, rise(climb) * VIEW.climb.ft) });
  // the ways in from the sidewalk, from the middle out, none beside another: whichever each sheet shows best
  const doors = spec.entrances.filter(e => !/passage/i.test(e.type)).map(e => rooms.find(r => r.id === e.room)).filter(r => r && headOf(r) === 0 && rise(r) < 30).sort((a, b) => Math.hypot(...mid(a)) - Math.hypot(...mid(b))), some = []; for (const r of doors) if (some.length < 7 && !some.some(q => Math.hypot(mid(q)[0] - mid(r)[0], mid(q)[1] - mid(r)[1]) < 60)) some.push(r);
  if (some.length) out.push({ id: 'street', name: 'Street entrance', note: ([x, y]) => { const r = [...some].sort((a, b) => Math.hypot(mid(a)[0] - x, mid(a)[1] - y) - Math.hypot(mid(b)[0] - x, mid(b)[1] - y))[0]; return `One of ${spec.entrances.length}. The stair goes down ${Math.round(rise(r))} ft to ${called(tierOf(floors, footOf(r)))}`; }, along: some.map(r => [...mid(r), -3]), up: some.map(r => FLIGHTS.find(f => f.id === r.id).d), over: Math.min(...some.map(footOf)) - 6, cut: 'street', ...VIEW.street });
  const mine = hand.bubbles || []; return [...out.filter(b => !mine.some(m => m.id === b.id && m.drop)).map(b => ({ ...b, ...mine.find(m => m.id === b.id) })), ...mine.filter(m => !m.drop && !out.some(b => b.id === m.id))];
}

// each stair's way up on the plan, and what hangs from ceilings
const FLIGHTS = ramps.map(r => { const [a, b, c, d] = runOf(r), k = Math.sign(r.ramp.z1 - r.ramp.z0), u = r.ramp.axis === 'u', p = real(turnedOut(r, u ? a : (a + c) / 2, u ? (b + d) / 2 : b)), q = real(turnedOut(r, u ? c : (a + c) / 2, u ? (b + d) / 2 : d)); return { id: r.id, top: headOf(r), foot: footOf(r), at: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], d: [(q[0] - p[0]) * k, (q[1] - p[1]) * k] }; });
const flightOf = (kind, [x, y]) => { const l = kind === 'climb' ? ramps.filter(r => headOf(r) !== 0) : kind === 'street' ? ramps.filter(r => headOf(r) === 0) : []; if (!l.length) return null; const near = l.sort((a, b) => Math.hypot(real(mid(a))[0] - x, real(mid(a))[1] - y) - Math.hypot(real(mid(b))[0] - x, real(mid(b))[1] - y))[0]; return FLIGHTS.find(f => f.id === near.id); }, climbs = (kind, at) => flightOf(kind, at)?.d; // the stair in a close-up, and which way it climbs
const LIFTS = Object.values(spec.types.elevator || {}).map(t => t.name); // from the street, a cut shaft is a blank box in front
const HUNG = Object.values(spec.types.amenity || {}).filter(t => t.dims?.bottom && t.look !== 'striplight').map(t => t.name);
const nav = buildNav(spec), crowd = crowdOf(nav.rooms, (r, u, v) => nav.contains(r, u, v), { looks: closeUps().flatMap(c => c.views?.map(v => v[0]) || c.along || [c.look]) }).map(c => (c.on ? { ...c, z: footZ(nav.byId.get(c.room), c.u, c.v) } : c));
// every train in and standing, on every line, and the halls with people in them: the same on the sheet and in the close-ups
const peopled = (p, above = false) => p.evaluate(({ crowd, above, body }) => {
  const { fx } = __nyt, S = new Set(), folk = []; fx.root.traverse(o => { if (o.userData.station) S.add(o.userData.station); if (o.userData.spot?.aboard) Object.defineProperty(o, 'visible', { get: () => false, set() {} }); else if (o.userData.spot && !o.userData.run && o.children[0]?.isSprite && o.children[0].userData.person !== 'you') folk.push(o); });
  for (const { cx } of S) for (const x of cx.parts.trains) { x.train.wear?.(x.train.routes?.[0]); Object.assign(x.train, { phase: 'dwell', low: x.train.stop, timer: 1e9 }); }
  for (const { cx } of S) if (cx.youPart) Object.defineProperty(cx.youPart.group, 'visible', { get: () => false, set() {} }); // nobody's own figure
  const cast = [...new Map(folk.map(o => [o.children[0].userData.look?.id, o])).values()]; // one of each kind of rider, dealt in turn: nobody stands beside a double
  const own = [...S].find(x => x.root === fx.root) || [...S][0]; if (!folk.length) return;
  window.__top = window.__bed = 1e9; window.__low = -1e9; window.__off = new Set(); if (above) for (const { nav, cx } of S) for (const [rid, part] of cx.parts.rooms) { const r = nav.byId.get(rid), z = r.ramp ? Math.min(r.ramp.z0, r.ramp.z1) : r.z; let on = part.group.visible; Object.defineProperty(part.group, 'visible', { get: () => on && z < __top && z > __low && !__off.has(rid), set: v => { on = v; } }); } // a close-up looks in under the floor above
  if (above) for (const { nav, cx } of S) for (const [part, z] of [...cx.parts.trains.map(x => [x, x.train.t.rail]), ...cx.parts.tunnels.map(x => [x, x.z]), ...[...cx.parts.shells.values()].map(x => [x, Math.min(...x.rooms.map(q => { const r = nav.byId.get(q); return r.ramp ? Math.min(r.ramp.z0, r.ramp.z1) : r.z; }))])]) { let on = part.group.visible; Object.defineProperty(part.group, 'visible', { get: () => on && z < __bed && z > __low, set: v => { on = v; } }); } // and under its tracks
  const twin = o => { const all = []; o.traverse(x => all.push([x, x.userData])); for (const [x] of all) x.userData = {}; const k = o.clone(); for (const [x, u] of all) x.userData = u; k.children[0].userData = { ...o.children[0].userData }; return k; }; // three copies userData as text, which a loop in it breaks
  const wheels = o => { const l = o.children[0].userData.look; return l?.seated || l?.carry?.some(x => /cart/.test(x)); }; // nobody takes a wheelchair or a cart down a stair
  const partOf = id => { for (const { cx } of S) if (cx.parts.rooms.has(id)) return cx.parts.rooms.get(id); };
  window.__cut = 1e9; window.__street = false; own.root.updateMatrixWorld(true);
  // the app draws only the people it made, and by its own zoom: these stand for the picture, each facing a way of their own
  const worn = new Map(), dressed = (s, i) => {
    const col = [0, 2, 0, 2, 1, 3][i % 6] * body.frames + (i % 3 ? 0 : 1 + i % (body.frames - 1)), alone = m => { const n = m.clone(), was = m.onBeforeCompile; n.onBeforeCompile = (sh, r) => { was(sh, r); sh.uniforms.uFade = { value: 1 }; }; n.customProgramCacheKey = m.customProgramCacheKey; n.clippingPlanes = null; n.map = m.map.clone(); n.map.offset.set(col / body.cols, 0); return n; };
    if (!worn.has(i)) worn.set(i, [alone(s.material), alone(s.userData.occluder)]); [s.material, s.userData.occluder] = worn.get(i); s.visible = true;
    s.onBeforeRender = (r, scene, cam) => { const y = cam.matrixWorld.elements[9], k = Math.max(0.6, Math.sqrt(Math.max(0, 1 - y * y))); s.scale.set(k * body.w, k * body.h, 1); s.updateMatrixWorld(true); };
  };
  for (const o of folk) Object.defineProperty(o, 'visible', { get: () => false, set() {} }); // the app's own riders give way to these
  crowd.forEach((c, i) => { let who; const part = partOf(c.room); if (!part) return; who = i * 5 % cast.length; if (cast.length % 5 === 0) who = i % cast.length; while (c.on && wheels(cast[who])) who = (who + 1) % cast.length; const g = twin(cast[who]), s = g.children[0]; dressed(s, who); if (c.on) s.castShadow = false; g.position.copy(part.group.worldToLocal(own.root.localToWorld(own.at(c.u, c.v, c.z)))); Object.defineProperty(g, 'visible', { get: () => (c.walk ? window.__street : c.z + 5 < window.__cut) && !g.userData.near, set() {} }); g.userData.part = part; part.group.add(g); }); // whoever stands above a view's cut is left out of it
}, { crowd, above, body: { w: WIDE / PX_PER_FT, h: HIGH / PX_PER_FT, frames: FRAMES.length, cols: FACINGS.length * FRAMES.length } });

const chrome = await chromium.launch(GL);
// the app gives up sharpness on a slow device, and one drawing at print size looks like one: here every frame says it was on time
const b = { newContext: async o => { const c = await chrome.newContext(o); await c.addInitScript(() => { const raf = window.requestAnimationFrame.bind(window); let was = 0, now = 0; window.requestAnimationFrame = f => raf(t => { if (t !== was) { was = t; now += 1000 / 60; } f(now); }); }); return c; }, close: () => chrome.close() };
// ---------- one page takes the station apart ----------
async function apart(w, dpr) {
  const p = await sheet(b, BASE, w * SHEET.w / 1000, dpr, w * SHEET.h / 1000); p.on('pageerror', e => console.log(e.message));
  await closeUp(p, id, { ft: 600, at: 'outside' }); await peopled(p);
  const lost = await p.evaluate(({ floors }) => {
    const { fx } = __nyt, root = fx.root, stations = new Set(), all = [], lost = [], v3 = fx.overview.target, tier = z => floors.find(f => z >= f.from && z < f.to), foot = r => (r.ramp ? Math.min(r.ramp.z0, r.ramp.z1) : r.z);
    root.updateMatrixWorld(true); root.traverse(o => { if (o.userData.station) stations.add(o.userData.station); });
    const show = (o, on) => Object.defineProperty(o, 'visible', { get: on, set() {} }), hide = o => show(o, () => false);
    const paint = (t, hex) => { const [r, g, b] = [1, 3, 5].map(i => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2); t.group.traverse(o => { const a = o.userData.lodMax && o.geometry?.attributes.color; if (!a) return; let top = 0; for (let i = 0; i < a.count; i++) top = Math.max(top, a.getX(i) + a.getY(i) + a.getZ(i)); for (let i = 0; i < a.count; i++) { const k = (a.getX(i) + a.getY(i) + a.getZ(i)) / top; a.setXYZ(i, r * k, g * k, b * k); } a.needsUpdate = true; }); };
    // a surveyed track goes with the platform it runs up to; one that serves no platform here is another drawing's
    const ends = [...stations].flatMap(S => S.spec.tracks.flatMap(t => t.range.map(e => { const q = S.root.localToWorld(S.at(t.axis === 'v' ? t.at : e, t.axis === 'v' ? e : t.at, t.rail)); const c = S.root.localToWorld(S.at(t.axis === 'v' ? t.at : (t.range[0] + t.range[1]) / 2, t.axis === 'v' ? (t.range[0] + t.range[1]) / 2 : t.at, t.rail)), l = Math.hypot(q.x - c.x, q.z - c.z), n = e === t.range[0] ? e + 20 : e - 20, w = S.root.localToWorld(S.at(t.axis === 'v' ? t.at : n, t.axis === 'v' ? n : t.at, t.rail)), m = Math.hypot(q.x - w.x, q.z - w.z); return { q, way: [(q.x - w.x) / m, (q.z - w.z) / m], z: t.rail + 4, h: [(q.x - c.x) / l, (q.z - c.z) / l], line: S.spec.lines[t.line], stop: S.spec.id }; })));
    const tracks = [...stations].flatMap(S => S.cx.parts.tunnels.filter(t => t.id.startsWith('track-'))), floorOf = new Map(), outs = [];
    const pts = new Map(tracks.map(t => { const m = []; let bed = null; t.group.traverse(o => { if (!bed && o.isMesh && !o.isInstancedMesh) bed = o; }); const a = bed?.geometry.attributes.position; for (let i = 0; a && i < a.count; i++) m.push(v3.clone().fromBufferAttribute(a, i).applyMatrix4(bed.matrixWorld)); return [t, m]; }));
    for (const { q, z, h, line, stop } of ends) { let best = null; for (const [t, m] of pts) for (const x of m) { const d = Math.hypot(x.x - q.x, x.z - q.z); if (Math.abs(x.y - q.y) < 14 && d < 60 && (!best || d < best.d)) best = { t, d }; } if (best) { floorOf.set(best.t, tier(z).id); outs.push({ t: best.t, q, h, floor: tier(z).id, routes: line.routes, stop }); paint(best.t, line.color); } }
    const put = (part, floor, track = false) => { if (!floor) { lost.push(part.id); return; } const holder = new root.constructor(); part.group.parent.add(holder); holder.add(part.group); const x = { part, holder, floor, track, on: true }; all.push(x); show(part.group, () => x.on); }; // a train places itself on every frame: lift what it stands in
    for (const { nav, cx } of stations) {
      for (const [id, part] of cx.parts.rooms) if (nav.byId.get(id).kind !== 'street') { put(part, tier(foot(nav.byId.get(id))).id); if (nav.byId.get(id).ramp && all.at(-1)?.part === part) all.at(-1).stair = true; }
      for (const [, part] of cx.parts.shells) put(part, tier(Math.min(...part.rooms.map(q => foot(nav.byId.get(q))))).id);
      for (const part of cx.parts.trains) put(part, tier(part.train.t.rail + 4).id), all.at(-1).train = true;
      for (const part of cx.parts.tunnels) if (!part.id.startsWith('track-')) put(part, tier(part.z + 4).id); else if (floorOf.has(part)) put(part, floorOf.get(part), true); else hide(part.group);
    }
    for (const { cx } of stations) for (const t of cx.parts.trains) t.group.traverse(o => { const u = o.userData; if (!u.car) return; if (u.lod) u.lod = 1e-3; else if (u.lodMax) u.lodMax = -1; }); // and a train its cars, however far off
    for (const t of tracks) t.group.traverse(o => { if (o.userData.lodMax) o.userData.lodMax = 1e9; else if (o.userData.lod >= 1.2) o.userData.lod = 1e9; }); // beyond the station a track is its line's colour, as on the map
    for (const o of __nyt.scene.children) if (o !== root && !o.isLight && !o.isCamera) hide(o); // the city is another drawing
    const rest = ms => new Promise(r => setTimeout(r, ms)), src = document.querySelector('#stage canvas');
    window.__p = {
      all, ends: () => ends.map(e => ({ routes: e.line.routes, stop: e.stop, heading: [e.h[0], -e.h[1]] })),
      // a tunnel runs RUN ft past the platforms, and is cut square there; past an end where no rider goes, it is not drawn at all
      end: (dead, RUN) => { window.__run = RUN; for (const [i, e] of ends.entries()) { const run = dead[i] ? 0 : RUN; for (const [t] of [...pts].filter(([t, m]) => floorOf.has(t) && ((dead[i] && outs.some(o => o.t === t && o.stop === e.stop && o.routes === e.line.routes)) || m.some(x => Math.abs(x.y - e.q.y) < 14 && Math.hypot(x.x - e.q.x, x.z - e.q.z) < 60)))) t.group.traverse(o => {
        const g = o.geometry; if (!g?.attributes || o.isInstancedMesh) return; o.updateWorldMatrix(true, false); const back = o.matrixWorld.clone().invert(), v = v3.clone(), held = () => { const x = v.x - e.q.x, y = v.z - e.q.z, [a, c] = e.way, on = x * a + y * c, far = Math.hypot(x, y), side = y * a - x * c, d = on - run; if (d > 0) { v.x -= d * a; v.z -= d * c; } else if (run && on > 0 && far > 1.5 * run) { v.x = e.q.x + x * 1.5 * run / far; v.z = e.q.z + y * 1.5 * run / far; } else if (!run && Math.abs(side) > 40) { const k = side - 40 * Math.sign(side); v.x += k * c; v.z -= k * a; } else return false; return true; }; // one that turns away stops as near
        const cut = a => Array.from({ length: a.count }, (_, k) => { v.fromBufferAttribute(a, k).applyMatrix4(o.matrixWorld); if (!held()) return false; v.applyMatrix4(back); a.setXYZ(k, v.x, v.y, v.z); return true; });
        const { instanceStart: a, instanceEnd: z, position: p } = g.attributes; if (a && z) { const A = cut(a), Z = cut(z); A.forEach((x, k) => { if (x && Z[k]) z.setXYZ(k, a.getX(k), a.getY(k), a.getZ(k)); }); (a.data || a).needsUpdate = true; (z.data || z).needsUpdate = true; return; }
        if (!p) return; const past = cut(p), at = g.index ? [...g.index.array] : past.map((_, k) => k), keep = []; p.needsUpdate = true;
        for (let k = 0; k < at.length; k += 3) if (!at.slice(k, k + 3).every(n => past[n])) keep.push(at[k], at[k + 1], at[k + 2]);
        if (!o.isLineSegments) { g.setIndex(keep); g.clearGroups(); } }); } },
      // where each floor's tracks leave, each way: the farthest point of them still on the sheet
      ways: lift => { const c = __nyt.camera, out = []; c.updateMatrixWorld(); for (const { t, q, h, floor, routes, stop } of outs) { const at = []; for (const x of pts.get(t)) { const far = (x.x - q.x) * h[0] + (x.z - q.z) * h[1]; if (far < 25 || far > window.__run - 8) continue; const by = pts.get(t).filter(y => Math.hypot(y.x - x.x, y.z - x.z) < 17), s = x.clone(); s.x = by.reduce((n, y) => n + y.x, 0) / by.length; s.z = by.reduce((n, y) => n + y.z, 0) / by.length; s.y += lift[floor]; s.project(c); const p = [(s.x + 1) / 2, (1 - s.y) / 2]; if (p[0] > 0.02 && p[0] < 0.98 && p[1] > 0.015 && p[1] < 0.985) at.push([far, p]); } out.push({ floor, routes, stop, q: [q.x, -q.z], heading: [h[0], -h[1]], at: at.sort((a, b) => b[0] - a[0]).map(x => x[1]) }); } return out; },
      look: async (at, a, ft) => { const az = a.az * Math.PI / 180, el = a.el * Math.PI / 180, dir = v3.clone().set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).applyQuaternion(root.quaternion); __nyt.rig.view(root.localToWorld(v3.clone().set(...at)), dir, ft, false); const c = __nyt.camera; for (let was = '', still = 0; still < 4;) { await new Promise(requestAnimationFrame); const now = `${c.matrixWorld.elements}${c.zoom}`; still = now === was ? still + 1 : 0; was = now; } await rest(300); },
      shot: async on => { for (const x of all) x.on = on(x); await rest(250); for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame); const k = document.createElement('canvas'); k.width = src.width; k.height = src.height; const g = k.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0); return g.getImageData(0, 0, k.width, k.height); },
      clear: (d, paper) => { const P = paper.data, D = d.data; for (let i = 0; i < D.length; i += 4) if (Math.abs(D[i] - P[i]) + Math.abs(D[i + 1] - P[i + 1]) + Math.abs(D[i + 2] - P[i + 2]) < 7) D[i + 3] = 0; return d; },
      right: () => { const R = v3.clone().setFromMatrixColumn(__nyt.camera.matrixWorld, 0).applyQuaternion(root.quaternion.clone().invert()); return [R.x, R.z]; },
      where: (u, v, z) => { const c = __nyt.camera; c.updateMatrixWorld(); const q = root.localToWorld(v3.clone().set(u, z, -v)).project(c); return [(q.x + 1) / 2, (1 - q.y) / 2]; },
      // the middle of the sheet, moved by so many ft across it and down it: a point of the station's own frame
      moved: (at, dx, dy) => { const c = __nyt.camera; c.updateMatrixWorld(); const R = v3.clone().setFromMatrixColumn(c.matrixWorld, 0), U = v3.clone().setFromMatrixColumn(c.matrixWorld, 1); return root.worldToLocal(root.localToWorld(v3.clone().set(...at)).addScaledVector(R, dx).addScaledVector(U, -dy)).toArray(); },
    };
    return lost;
  }, { floors });
  // a track leaving where its line has no next stop carries no riders: it is another drawing's
  await p.evaluate(([d, run]) => __p.end(d, run), [(await p.evaluate(() => __p.ends())).map(e => !stopAfter(e.stop, e.routes, e.heading)), RUN]);
  if (lost.length) console.log('on no floor:', lost.join(' '));
  return p;
}
// what each floor covers on the paper, `n` cells across: { floor: { w, h, on } }, the rooms and the tracks apart
const masks = (p, w, h) => p.evaluate(async ({ ids, w, h }) => {
  const P = __p, paper = await P.shot(() => false), out = {}, small = d => { const k = document.createElement('canvas'), g = k.getContext('2d', { willReadFrequently: true }), on = Array(w * h).fill(0); for (let i = 3, n = 0; i < d.data.length; i += 4, n++) if (d.data[i]) on[Math.min(h - 1, Math.floor(Math.floor(n / d.width) * h / d.height)) * w + Math.min(w - 1, Math.floor((n % d.width) * w / d.width))] = 1; return { w, h, on }; };
  for (const id of ids) { out[id] = small(P.clear(await P.shot(x => x.floor === id && !x.track), paper)); }
  return out;
}, { ids: floors.map(f => f.id), w, h });

async function draw(a, small, big, shots, given) {
  const rects = rooms.filter(r => !r.ramp && r.kind !== 'street').map(r => r.rect), lo = [0, 1].map(k => Math.min(...rects.map(r => r[k]))), hi = [2, 3].map(k => Math.max(...rects.map(r => r[k])));
  const C = [(lo[0] + hi[0]) / 2, floors.at(-1).z / 2, -(lo[1] + hi[1]) / 2], ft0 = Math.hypot(hi[0] - lo[0], hi[1] - lo[1]) * LOOSE;
  let set = given || hand.angles?.[a.id];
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
    const paper = await P.shot(() => false), layers = [], roofs = {}, busy = Array(cols * rows).fill(0), seen = {}, whole = {}, sizes = [paper.width];
    for (const f of [...floors].reverse()) {
      let img = null, full = []; const cells = [];
      if (P.all.some(x => x.floor === f.id)) {
        const d = P.clear(await P.shot(x => x.floor === f.id && !gone(x.part.id)), paper), k = document.createElement('canvas'), n = new Uint16Array(cols * rows); sizes.push(d.width); k.width = d.width; k.height = d.height; k.getContext('2d').putImageData(d, 0, 0); img = k.toDataURL('image/png');
        for (let y = 0; y < d.height; y++) for (let x = 0; x < d.width; x++) if (d.data[(y * d.width + x) * 4 + 3]) n[Math.floor(y * rows / d.height) * cols + Math.floor(x * cols / d.width)]++;
        n.forEach((c, i) => { if (c > 2) { busy[i] = 1; for (const s of [...Object.values(seen), ...Object.values(whole)]) s.delete(i); cells.push(i); } });
        whole[f.id] = new Set(cells);
        if (P.all.some(x => x.floor === f.id && x.track)) { // a floor is named by its rooms, not by a track far down the line
          const r = P.clear(await P.shot(x => x.floor === f.id && !x.track), paper), own = cells.filter(i => r.data[(Math.floor((Math.floor(i / cols) + 0.5) * r.height / rows) * r.width + Math.floor((i % cols + 0.5) * r.width / cols)) * 4 + 3]); cells.length = 0; cells.push(...own);
        }
        if (P.all.some(x => x.floor === f.id && (x.train || x.stair))) { const bare = P.clear(await P.shot(x => x.floor === f.id && !x.train && !x.stair && !gone(x.part.id)), paper), D = d.data, B = bare.data; roofs[f.id] = Array.from({ length: cols * rows }, (_, i) => i).filter(i => { let n = 0; for (let a = 0.2; a < 1; a += 0.3) for (let b = 0.2; b < 1; b += 0.3) { const k = (Math.floor((Math.floor(i / cols) + a) * d.height / rows) * d.width + Math.floor((i % cols + b) * d.width / cols)) * 4; if (Math.abs(D[k] - B[k]) + Math.abs(D[k + 1] - B[k + 1]) + Math.abs(D[k + 2] - B[k + 2]) > 60) n++; } return n > 1; }); }
        full = cells.slice(); for (const i of cells) busy[i] = 2; for (const i of roofs[f.id] || []) busy[i] = 3;
      }
      seen[f.id] = new Set(cells);
      layers.push({ id: f.id, img, cells: full, guides: guides.filter(g => g.from === f.id).map(g => ({ id: g.id, from: g.from, to: g.to, a: P.where(g.u, g.v, g.z + set.lift[g.from]), b: P.where(g.u, g.v, g.z + set.lift[g.to]) })) });
    }
    return { layers, busy, sizes, roofs, ways: P.ways(set.lift), all: Object.fromEntries(Object.entries(whole).map(([k, s]) => [k, [...s]])), seen: Object.fromEntries(Object.entries(seen).map(([k, s]) => [k, [...s]])) };
  }, { C, a, set, ft0, floors, guides, out: hand.out || [], cols, rows });
  if (new Set(res.sizes).size > 1) throw new Error(`${a.id}: the drawing changed size part way (${res.sizes})`);
  const full = res.busy.filter(Boolean).length / res.busy.length; if (full > 0.75) throw new Error(`${a.id}: the paper moved between two pictures (${Math.round(full * 100)}% drawn on)`);
  const S = ([x, y]) => [x * SHEET.w, y * SHEET.h], where = async ([u, v, z]) => S(await big.evaluate(q => __p.where(...q), [u, v, z + set.lift[tierOf(floors, z).id]]));
  for (const l of res.layers) l.guides = l.guides.map(g => ({ ...g, a: S(g.a), b: S(g.b) }));
  // names: each floor by a corner of its own floor that shows
  const seen = Object.fromEntries(Object.entries(res.seen).map(([k, l]) => [k, new Set(l)])), roofed = Object.fromEntries(Object.entries(res.roofs).map(([k, l]) => [k, new Set(l)])), cellOf = ([x, y]) => Math.floor(y / cell) * cols + Math.floor(x / cell), shows = (f, [x, y], m = 60) => x > m && x < SHEET.w - m && y > m && y < SHEET.h - m && seen[f.id].has(Math.floor(y / cell) * cols + Math.floor(x / cell));
  const onSheet = list => big.evaluate(l => l.map(q => __p.where(...q)), list).then(l => l.map(S));
  // where a name may point: open floor of what it names, clear of its walls, stairs, gates and holes, seen past all that is over it
  const openOf = async (list, f, broad = 9, near = cell, m = 60) => {
    const pts = []; for (const r of list) {
      const n = nav.byId.get(r.id), [x0, y0, x1, y1] = r.rect, wide = r.kind === 'platform' ? 3 : broad, step = Math.max(6, Math.sqrt(size(r)) / 24), bars = [...lifts.filter(e => r.z >= Math.min(e.z0, e.z1) - 2 && r.z <= Math.max(e.z0, e.z1) + 2).map(e => [e.u - 9, e.v - 9, e.u + 9, e.v + 9]), ...ramps.filter(q => Math.abs(footOf(q) - r.z) < 2 || Math.abs(headOf(q) - r.z) < 2).map(q => q.rect), ...(r.fare || []).map(g => (g.line ? [Math.min(g.line[0], g.line[2]), Math.min(g.line[1], g.line[3]), Math.max(g.line[0], g.line[2]), Math.max(g.line[1], g.line[3])] : null)).filter(Boolean)];
      for (let u = x0 + step / 2; u < x1; u += step) for (let v = y0 + step / 2; v < y1; v += step) if ([[0, 0], [wide, 0], [-wide, 0], [0, wide], [0, -wide]].every(([a, b]) => nav.contains(n, u + a, v + b)) && !bars.some(q => u > q[0] - 5 && u < q[2] + 5 && v > q[1] - 5 && v < q[3] + 5)) pts.push(real([u, v, r.z + set.lift[f.id]]));
    }
    return (await onSheet(pts)).filter(p => shows(f, p, m) && !roofed[f.id]?.has(cellOf(p)) && [-1, 1].every(i => [-1, 1].every(j => shows(f, [p[0] + i * near, p[1] + j * near], m - near))));
  };
  const cornersOf = async (f, on) => { const own = rooms.filter(r => !r.ramp && r.kind !== 'street' && tierOf(floors, r.z) === f && (r.kind === 'platform') === (f.name === 'Platforms') && (!on || r.on === on)).sort((p, q) => size(q) - size(p)); if (f.name === 'Platforms') return openOf(own, f); for (const broad of [36, 28, 20, 9]) { const at = await openOf(own.slice(0, 1), f, broad); if (at.length > 3 || broad === 9) return at; } };
  const pips = l => (l.length ? [...Array.from({ length: 16 }, (_, i) => [Math.cos(i * Math.PI / 8), Math.sin(i * Math.PI / 8)]).map(([a, b]) => l.reduce((m, p) => (p[0] * a + p[1] * b > m[0] * a + m[1] * b ? p : m))), ...Array.from({ length: 10 }, (_, i) => l[Math.floor((i + 0.5) * l.length / 10)])] : []); // its edges all round, and some of its middle
  const tags = []; for (const f of floors.filter(f => f.size)) { const down = ramps.filter(r => tierOf(floors, footOf(r)) === f && tierOf(floors, headOf(r)) !== f).length, many = f.lines.length > 1;
    // lines that share a depth share a floor, and each still has its own name
    for (const on of many ? f.lines : [null]) { const at = pips(await cornersOf(f, on)); if (at.length) tags.push({ id: `f-${on ? `${f.id}-${on}` : f.id}`, name: f.name, lines: on ? [...on].map(bullet) : f.name === 'Platforms' ? f.routes : [], notes: [], at }); }
    if (f.name !== 'Platforms') for (const on of f.lines) { const own = rooms.filter(r => r.kind === 'platform' && r.on === on && tierOf(floors, r.z) === f), at = pips(await openOf(own, f, 9, cell, 16)), many = own.length > 1 ? 'Platforms' : 'Platform', to = endsOf(on), notes = [depth(own[0].z), ...(to.length ? wrap(`Trains to ${to.join(' and ')}`, 118, TYPE.note) : [])];
      // one that lies off the sheet is named where the hall that leads to it leaves
      const away = !at.length; if (away) { const [q] = await onSheet([real([...mid(own[0]), own[0].z + set.lift[f.id]])]), floor = await openOf(rooms.filter(r => !r.ramp && !['platform', 'street'].includes(r.kind) && tierOf(floors, r.z) === f), f); at.push(...floor.sort((a, b) => Math.hypot(a[0] - q[0], a[1] - q[1]) - Math.hypot(b[0] - q[0], b[1] - q[1])).slice(0, 8)); }
      if (at.length) tags.push({ id: `p-${f.id}-${on}`, name: away ? `Passage to ${many.toLowerCase()}` : many, lines: [...on].map(bullet), notes: away ? notes.slice(1) : notes, at }); } }
  // where the trains go: a name at each end, by the farthest track that shows
  const open = Object.fromEntries(Object.entries(res.all).map(([k, l]) => [k, new Set(l)])), clear = (f, l) => { const on = l.map(S).filter(([x, y]) => open[f.id].has(Math.floor(y / cell) * cols + Math.floor(x / cell))); return [0, 0.25, 0.5].map(k => on[Math.floor(k * on.length)]).filter(Boolean); }; // near where it leaves the sheet, or a little before
  for (const f of floors) for (const key of new Set(res.ways.filter(w => w.floor === f.id).map(w => w.routes.join('')))) { const mine = res.ways.filter(w => w.floor === f.id && w.routes.join('') === key), done = []; for (const w of mine) { if (done.some(h => h[0] * w.heading[0] + h[1] * w.heading[1] > 0)) continue; done.push(w.heading); const [first, ...more] = nextStops(stations, hereOf(w.stop), w.routes, w.heading), to = first?.to, side = x => x.q[0] * w.heading[1] - x.q[1] * w.heading[0], gone = mine.filter(x => x.heading[0] * w.heading[0] + x.heading[1] * w.heading[1] > 0).sort((a, b) => side(a) - side(b)), at = l => l.flatMap(x => clear(f, x.at)), id = `to-${f.id}-${key}-${done.length}`;
    // of four tracks side by side the outer two are the local's: each service is named on its own
    if (to) for (const t of leaveBy(gone, first, more)) if (at(t.on).length) tags.push({ id: id + t.id, lines: t.is[0].on.map(bullet), name: `to ${t.is[0].to}`, more: t.is.slice(1).map(m => ({ lines: m.on.map(bullet), name: `to ${m.to}` })), notes: [], at: at(t.on) }); } }
  // the smaller halls, by name
  for (const r of rooms) if (!r.ramp && r.kind !== 'platform' && r.kind !== 'street' && !floors.some(f => f.name === r.name || (f.size && f.z === r.z)) && size(r) > 2500) { const f = tierOf(floors, r.z); let at = pips(await openOf([r], f)); if (!at.length) at = pips(await openOf([r], f, 4, 2)); // a hall mostly hidden still has a name
    if (at.length) tags.push({ id: `r-${r.id}`, name: r.name, notes: [depth(r.z), ...wrap(linksOf(r), 118, TYPE.note)], at }); }
  // a close-up taken at several spots is tied to one that shows on this sheet
  const bubbles = [], [rx, rz] = await big.evaluate(() => __p.right()); for (const s of shots) { const alts = []; for (const x of s.alts) { const z = s.z ?? x.spot[2], f = tierOf(floors, z); let [at] = (await onSheet([[x.spot[0], x.spot[1], x.spot[2] + set.lift[f.id]]]));
    // a climb half hidden is tied to a part of it that shows, the nearest its middle
    if (s.id === 'climb' && !shows(f, at)) { const l = flightOf(s.id, x.spot), way = [0, 0.1, -0.1, 0.2, -0.2, 0.3, -0.3, 0.4, -0.4], on = await onSheet(way.map(k => [l.at[0] + l.d[0] * k, l.at[1] + l.d[1] * k, l.foot + (l.top - l.foot) * (0.5 + k) + 2 + set.lift[f.id]])); at = on.find(p => shows(f, p) && [-1, 1].every(i => shows(f, [p[0] + i * 5, p[1]]))) || at; }
    const d = climbs(s.id, x.spot); alts.push({ at, img: x.img, spot: x.spot, seen: shows(f, at), clear: [-1, 0, 1].every(i => [-1, 0, 1].every(j => shows(f, [at[0] + i * 14, at[1] + j * 14]))), like: x.right ? x.right[0] * rx + x.right[1] * rz : 1, same: !d || !x.right || (d[0] * x.right[0] - d[1] * x.right[1]) * (d[0] * rx - d[1] * rz) > 0 }); } const likest = (id, l) => (id === 'climb' || id.startsWith('p-') ? l.filter(x => x.like > Math.max(...l.map(y => y.like)) - 0.05) : l), pick = (l, k) => (l.some(x => x[k]) ? l.filter(x => x[k]) : l); bubbles.push({ ...s, alts: likest(s.id, pick(pick(pick(alts, 'seen'), 'clear'), 'same')) }); } // a stair leans in its lens as it does on the sheet
  { const b = spec.frame.bearing_deg * Math.PI / 180, [p, q] = await onSheet([[0, 0, 0], [-100 * Math.sin(b), 100 * Math.cos(b), 0]]), l = Math.hypot(q[0] - p[0], q[1] - p[1]); set.north = [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; } // u is east of v by a right angle, v bears `bearing_deg`
  fs.writeFileSync(`${OUT}/${a.id}.json`, JSON.stringify({ layers: res.layers, busy: res.busy, tags, bubbles, per, set })); return { set, busy: res.busy, bubbles, per };
}
// a floor's name, how deep it is, and the way out of it
const isOf = (f, z) => tierOf(floors, z) === f && Math.abs(z - f.z) < LEVEL; // a smaller hall lifted with it, at a depth of its own, keeps its own stairs
const floorSaid = (f, on) => {
  const own = rooms.filter(r => r.kind === 'platform' && tierOf(floors, r.z) === f && (!on || r.on === on)), to = new Map(); if (!on) for (const r of ramps) if (isOf(f, footOf(r)) && tierOf(floors, headOf(r)) !== f) { const h = tierOf(floors, headOf(r)); to.set(h, [...(to.get(h) || []), r.kind]); }
  const [best] = [...to].sort((a, b) => b[1].length - a[1].length), many = (k, l) => { const n = l.filter(x => (x === 'escalator') === (k === 'escalator')).length; return n && `${n} ${k}${n > 1 ? 's' : ''}`; }, below = [...new Set(ramps.filter(r => tierOf(floors, headOf(r)) === f && tierOf(floors, footOf(r)) !== f).map(r => tierOf(floors, footOf(r))))].sort((p, q) => q.z - p.z).map(called);
  const way = !best ? null : best[0].id === 'street' ? below.length && `Stairs down to ${below.join(' and ')}` : `${[many('stair', best[1]), many('escalator', best[1])].filter(Boolean).join(' and ')} up to ${called(best[0])}`;
  return { name: f.name === 'Platforms' && own.length === 1 ? 'Platform' : f.name, notes: [depth(f.z), ...(way ? wrap(way, 118, TYPE.note) : [])] };
};
// how wide each letter is, from the fonts the sheet is set in
let gauge; const advances = () => (gauge ??= (async () => {
  const p = await (await b.newContext({})).newPage(); await p.setContent(`<style>${fonts}</style>${[['Archivo', 700], ['Archivo Narrow', 500], ['Archivo Narrow', 700]].map(([f, w]) => `<p style="font:${w} 20px '${f}'">x</p>`).join('')}`); await p.evaluate(() => document.fonts.ready);
  const g = await p.evaluate(() => { const c = document.createElement('canvas').getContext('2d'), out = {}; for (const [k, f, w] of [['a700', 'Archivo', 700], ['n500', 'Archivo Narrow', 500], ['n700', 'Archivo Narrow', 700]]) { c.font = `${w} 100px '${f}'`; out[k] = {}; for (let i = 32; i < 256; i++) { const s = String.fromCharCode(i); out[k][s] = c.measureText(s).width / 100; } } return out; });
  await p.context().close(); return g;
})());
// the sheet, laid out from what was drawn: quick, so it can be done over alone (--lay)
async function lay(a) {
  const { layers, busy, tags, bubbles, per, set } = JSON.parse(fs.readFileSync(`${OUT}/${a.id}.json`)), said = closeUps(); setGlyphs(await advances());
  const noteOf = (x, spot) => (typeof x.note === 'function' ? x.note(spot) : x.note);
  for (const x of bubbles) { const c = said.find(c => c.id === x.id) || x; for (const y of x.alts) y.note = noteOf(c, y.spot); Object.assign(x, { name: c.name, r: c.r, lines: c.lines, note: x.alts.map(y => y.note).sort((p, q) => q.length - p.length)[0] }); } // room for the longest
  for (const t of tags) for (const f of floors) if (t.id === `f-${f.id}` || f.lines.some(on => t.id === `f-${f.id}-${on}`)) Object.assign(t, floorSaid(f, f.lines.length > 1 ? f.lines.find(on => t.id === `f-${f.id}-${on}`) : null));
  // a dash is drawn only where both its ends land, and nothing said covers it
  const kept = dashes(layers.flatMap(l => l.guides), floors, Object.fromEntries(floors.map(f => [f.id, new Set(layers.find(l => l.id === f.id)?.cells)]))); for (const l of layers) l.guides = kept.filter(g => g.from === l.id);
  for (const g of kept) for (let y = Math.min(g.a[1], g.b[1]); y < Math.max(g.a[1], g.b[1]); y += cell) busy[Math.floor(y / cell) * cols + Math.floor(g.a[0] / cell)] = 2;
  const shown = bubbles.map(x => ({ ...x, alts: x.alts.filter(({ at }) => at[0] > 0 && at[0] < SHEET.w && at[1] > 0 && at[1] < SHEET.h) })).filter(x => x.alts.length);
  // every floor is named: one of platforms by its bubble, when it has one, and not twice
  const on = l => l?.map(x => x.id).join(), twice = t => t.id.startsWith('f-') && shown.some(x => x.id.startsWith('p-') && x.lines?.length && on(x.lines) === on(t.lines)), names = tags.filter(t => !twice(t)), owed = i => /^[frp]-/.test(i);
  // what shows of every floor but a bubble's own: its lines are to go round it
  const top = new Map(); for (const f of [...floors].reverse()) for (const i of layers.find(l => l.id === f.id)?.cells || []) top.set(i, f.id); const others = {}, othersOf = f => (others[f.id] ??= new Set([...top].filter(([, k]) => k !== f.id).map(([i]) => i)));
  const laid = layOut(TITLES, shown.map(x => ({ id: x.id, r: x.r, ...captionOf(x), most: x.most, at: x.alts.map(y => y.at), shun: othersOf(tierOf(floors, x.z ?? x.alts[0].spot[2])) })), names.map(t => ({ id: t.id, ...tagOf(t), at: t.at, must: owed(t.id), wanted: /^to-/.test(t.id), shun: /^to-/.test(t.id) ? othersOf(floors.find(f => t.id.startsWith(`to-${f.id}-`))) : undefined })), busy, kept.map(g => [g.a, g.b])); if (!laid) { console.log(a.id, 'no room for the bubbles'); return false; }
  const { put, k, shape } = laid;
  const none = Object.keys(put).filter(i => !put[i]); if (none.length) console.log(a.id, 'no room for', none.join(' '));
  const mine = [...new Set(floors.flatMap(f => f.routes.map(r => r.id)))].map(bullet), name = hand.title || entry.name.split('-');
  const svg = sheetSvg({ layers, per, fonts, shape, at: put.title || { x: 270, y: 1300 }, bubbles: shown.filter(x => put[x.id]).map(x => { const y = x.alts.find(y => y.at === put[x.id].line[1]); return { ...x, r: put[x.id].r, put: put[x.id], img: y.img, note: y.note }; }), tags: names.filter(t => put[t.id]).map(t => ({ ...t, put: put[t.id] })),
    title: { rows: name, lines: mine, facts: [`${(entry.riders / 1e6).toFixed(1)} million riders a year`, `${spec.entrances.length} entrances, ${ramps.length} stairs and escalators`], north: set.north, depths: [...floors.filter(f => f.size || f.id === 'street'), ...rooms.filter(r => tags.some(t => t.id === `r-${r.id}`)).map(r => ({ name: r.name, z: r.z, routes: [] }))].sort((p, q) => q.z - p.z).map(f => ({ name: f.name === 'Platforms' ? `${f.routes.map(r => r.id).join(' ')} ${floorSaid(f).name.toLowerCase()}` : f.name, z: f.z, color: f.name === 'Platforms' ? f.routes[0]?.color : null })),
      small: [`Every floor is lifted straight up from where it lies; a red dash joins a stair to the floor it reaches. Drawn from open data; depths and halls are partly estimated.`] } });
  const wrong = faults({ dashes: kept, cells: Object.fromEntries(floors.map(f => [f.id, new Set(layers.find(l => l.id === f.id)?.cells)])), put, bubbles: shown.map(b => b.id), busy }); for (const x of shown) if (x.id !== 'street' && put[x.id] && !x.alts.find(y => y.at === put[x.id].line[1])?.seen) wrong.push(`${x.id} points at something hidden`); for (const i of none) if (owed(i)) wrong.push(`${i} has no name on the sheet`); for (const w of wrong) console.log(`FAULT ${a.id}: ${w}`); if (wrong.length) process.exitCode = 1;
  fs.writeFileSync(`${OUT}/${a.id}.svg`, svg);
  const p = await (await b.newContext({ viewport: { width: PX[0], height: PX[1] }, deviceScaleFactor: DPR })).newPage(); await p.setContent(`<style>@page{size:${INCH.join(' ')};margin:0}html,body{margin:0;height:100%}svg{display:block}</style>${svg}`); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
  await p.screenshot({ path: `${OUT}/${a.id}.png` }); if (process.argv.includes('--pdf')) await p.pdf({ path: `${OUT}/${a.id}.pdf`, width: INCH[0], height: INCH[1], printBackground: true, pageRanges: '1' });
  console.log(a.id, JSON.stringify({ ft: Math.round(set.ft), lift: Object.fromEntries(Object.entries(set.lift).map(([k, v]) => [k, Math.round(v)])), k: +k.toFixed(2) })); await p.close(); return !wrong.length;
}
const face = (family, weight, file) => `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff2;base64,${fs.readFileSync(at(`../node_modules/${file}`)).toString('base64')})}`;
const fonts = face('Archivo', '100 900', '@fontsource-variable/archivo/files/archivo-latin-wght-normal.woff2') + [500, 700].map(w => face('Archivo Narrow', w, `@fontsource/archivo-narrow/files/archivo-narrow-latin-${w}-normal.woff2`)).join('');

// every view tried, on one page, best first by the numbers: the eye picks, and what it picks goes in the station's file (`look`, `turn`)
const TURNS = arg('--turns', '60,35,-35,145,215').split(',').map(Number); // the sides each view is tried from
const SIDES = ANGLES.slice(0, 3).map(a => 405 - a.az - (spec.tracks[0].axis === 'u' ? 90 : 0)); // a climb or a platform is taken as each sheet sees it: a lens enlarges, it does not turn
const PROOF = process.argv.includes('--proof'), ONLY = arg('--only')?.split(','); // --only <kinds>: just those
async function proof(seen) {
  const p = await (await chrome.newContext({ viewport: { width: 1500, height: 900 } })).newPage(), by = [...new Set(seen.map(x => x.w.id))].sort();
  for (const c of by) { await p.setContent(`<body style="margin:10px;font:12px sans-serif;display:flex;flex-wrap:wrap;gap:10px">${seen.filter(x => x.w.id === c).sort((a, b) => b.s - a.s).map(x => `<div><img src="${x.img}" style="width:285px;border-radius:50%;display:block">look [${x.w.look.map(v => Math.round(v))}] turn ${x.w.turn} · ${x.s.toFixed(2)}</div>`).join('')}`); await p.screenshot({ path: `${OUT}/proof-${c}.png`, fullPage: true }); }
  console.log(`${by.length} pages of views in ${OUT}/proof-*.png`);
}
// each close-up is tried from several sides, and at several spots along a platform; the one with the most drawn and the least
// blank paper is kept. They are the same on every sheet, so they are kept beside it (--again to choose afresh)
async function closeUpsDrawn() {
  const kept = `${OUT}/close-ups.json`, old = fs.existsSync(kept) ? JSON.parse(fs.readFileSync(kept)) : {}, again = process.argv.includes('--again'), todo = closeUps(), out = [];
  const key = ({ name, note, lines, r, ...c }) => JSON.stringify(c), queue = todo.filter(c => (again || old[c.id]?.key !== key(c)) && (!ONLY || ONLY.includes(c.id)));
  const looking = async (w, dpr) => { const p = await sheet(b, BASE, w, dpr); await closeUp(p, id, { ft: 600, at: 'outside' }); await peopled(p, true); const c = queue[0]; await take(p, { ...c, look: c.look || c.along[0], turn: 35 }); await p.evaluate(async () => { for (let i = 0; i < 90; i++) await new Promise(requestAnimationFrame); }); return p; };
  const take = async (p, w) => { const { r, name, note, lines, along, up, views, z, top, over, id: _, ...how } = { ...w, look: [...real(w.look.slice(0, 3)), ...w.look.slice(3)] }; await p.evaluate(([t, c, s, bed, low]) => { window.__top = t; window.__bed = t < 1e8 ? bed : 1e9; window.__cut = c; window.__street = s; window.__low = low; }, [how.look[3] ?? top ?? 1e9, how.cut === null || how.cut === 'street' ? 1e9 : how.look[2] + 9, how.cut === 'street', how.look[2], w.over ?? -1e9]); await p.evaluate(() => __nyt.fx.root.traverse(o => { for (const m of o.isMesh ? [o.material].flat() : []) { m.userData.uncut ??= [m.clippingPlanes, m.clipIntersection]; [m.clippingPlanes, m.clipIntersection] = m.userData.uncut; } /* a stair or wall the last view cut is whole again */ const d = o.userData; if (d.near) { d.near = d.off = false; o.visible = true; } if (d.piece) { d.off = true; o.visible = false; } })); /* the last view's street goes */ await p.evaluate(() => __off.clear()); await closeUp(p, id, how);
    // a stair to a floor left off that climbs towards the eye is only its underside, hung in the air: it is left off, whole. So is what hangs from a ceiling that is not drawn
    await p.evaluate(async ({ flights, hung, cut, LIFTS }) => {
      const { fx, rig } = __nyt, eye = rig.dir().clone().applyQuaternion(fx.root.quaternion.clone().invert()); for (const f of flights) if (f.top > cut && f.d[0] * eye.x - f.d[1] * eye.z > 0) __off.add(f.id);
      fx.root.traverse(o => { if (LIFTS.includes(o.userData.info?.t) || hung.includes(o.userData.info?.t)) { const off = hung.includes(o.userData.info.t); o.userData.off = off; o.visible = !off; } }); for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
    }, { flights: how.cut === null || how.cut === 'street' ? [] : FLIGHTS, hung: how.cut === 'street' ? [...HUNG, ...LIFTS] : HUNG, LIFTS, cut: Math.min(how.look[2] + 9, how.look[3] ?? top ?? 1e9) }); };
  const score = p => p.evaluate(() => {
    const src = document.querySelector('#stage canvas'), k = Object.assign(document.createElement('canvas'), { width: 120, height: 120 }), g = k.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0, 120, 120);
    const d = g.getImageData(0, 0, 120, 120).data; let blank = 0, busy = 0, n = 0;
    for (let i = 0; i < 14400; i++) { const x = i % 120, y = i / 120 | 0; if (Math.hypot(x - 60, y - 60) > 59) continue; n++; const [R, G, B] = [d[4 * i], d[4 * i + 1], d[4 * i + 2]]; if (Math.abs(R - 237) < 5 && Math.abs(G - 237) < 5 && Math.abs(B - 235) < 5) blank++; busy += Math.min(90, Math.abs(R - d[4 * i + 4]) + Math.abs(G - d[4 * i + 5]) + Math.abs(B - d[4 * i + 6])); }
    return busy / n / 30 - 2 * blank / n;
  });
  // the way in is seen from its open end or not at all: from the other, only the first steps are drawn
  const facesAway = (p, w) => (w.up ? p.evaluate(d => { const { fx, rig } = __nyt, eye = rig.dir().clone().applyQuaternion(fx.root.quaternion.clone().invert()); return d[0] * eye.x - d[1] * eye.z > 0 ? 2 : 0; }, w.up[w.along.indexOf(w.look)]) : 0);
  // chosen small, which is quick; only the ones chosen are drawn at full size
  const ways = queue.flatMap(c => (c.views && !PROOF ? c.views.map(([look, turn]) => ({ ...c, look, turn })) : c.turn !== undefined ? [c] : ((c.id === 'climb' || c.id.startsWith('p-')) && !PROOF ? SIDES : TURNS).flatMap(turn => (c.along || [c.look]).map(look => ({ ...c, look, turn }))))), tops = new Map(), seen = [];
  if (queue.length) {
    if (!PROOF) for (let i = ways.length; i--;) if (ways[i].views) tops.set(`${ways[i].id} ${ways[i].look} ${ways[i].turn}`, { s: -i, w: ways.splice(i, 1)[0] }); // picked by eye: nothing to choose
    if (ways.length) await Promise.all([0, 1, 2].map(async () => { const p = await looking(240, 1); for (let w; (w = ways.shift());) { await take(p, w); const s = await score(p) - (await facesAway(p, w)), k = w.id === 'climb' || w.id.startsWith('p-') ? `${w.id} ${w.look} ${w.turn}` : `${w.id} ${w.look}`; if (PROOF) seen.push({ w, s, img: await p.evaluate(() => document.querySelector('#stage canvas').toDataURL('image/webp', 0.9)) }); if (!tops.has(k) || s > tops.get(k).s) tops.set(k, { s, w }); } await p.context().close(); }));
    if (PROOF) { await proof(seen); return []; }
    const p = await looking(460, 1.6 * Math.max(1, DPR));
    for (const c of queue) {
      const alts = []; for (const { w } of [...tops.values()].filter(x => x.w.id === c.id).sort((a, b) => b.s - a.s)) { await take(p, w); alts.push(await p.evaluate(() => { const { fx, rig } = __nyt, t = fx.root.worldToLocal(rig.target().clone()), src = document.querySelector('#stage canvas'), f = Object.assign(document.createElement('canvas'), { width: src.width, height: src.height }); f.getContext('2d').drawImage(src, 0, 0); const R = t.clone().setFromMatrixColumn(__nyt.camera.matrixWorld, 0).applyQuaternion(fx.root.quaternion.clone().invert()); return { spot: [t.x, -t.z, t.y], right: [R.x, R.z], img: f.toDataURL('image/webp', 0.93) }; })); }
      old[c.id] = { key: key(c), alts }; fs.writeFileSync(`${OUT}/close-${c.id}.webp`, Buffer.from(alts[0].img.split(',')[1], 'base64')); fs.writeFileSync(kept, JSON.stringify(old));
    }
    await p.context().close();
  }
  for (const c of todo) if (old[c.id]) out.push({ ...c, alts: old[c.id].alts }); return out;
}
const t0 = Date.now(), log = s => console.log(s, ((Date.now() - t0) / 1000).toFixed(0) + 's');
if (PROOF || process.argv.includes('--close')) { await closeUpsDrawn(); log('seen'); await b.close(); process.exit(); }
// every station gets VERSIONS sheets that pass, unless some are asked for by name: a side that fails gives way to the next
let drawn = a => a;
if (!process.argv.includes('--lay')) {
  const shots = await closeUpsDrawn(); log('close-ups'); // one at a time: two big pictures at once take longer than one after the other
  const small = await apart(400, 1), big = await apart(W, DPR); log('ready');
  drawn = async a => {
    // a quick drawing first, to find where on the sheet it leaves room for all that goes round it
    const { set, busy, bubbles, per } = await draw(a, small, small, shots), said = closeUps(), spots = bubbles.map(x => ({ id: x.id, r: said.find(c => c.id === x.id).r, w: 170, h: 48, label: 150, at: x.alts.map(y => y.at) })), go = (set.at && settle(TITLES, spots, busy, [{ s: 1, dx: 0, dy: 0 }])) || settle(TITLES, spots, busy); log(`${a.id} sits ${JSON.stringify(go)}`);
    const az = a.az * Math.PI / 180, [x, y] = go ? [go.dx * per / go.s, go.dy * per / go.s] : [0, 0]; // to move the drawing one way, look the other
    await draw(a, small, big, shots, go && { ...set, ft: set.ft / go.s, ...(set.at ? { at: [set.at[0] - x * Math.sin(az), set.at[1] - x * Math.cos(az), set.at[2] + y / Math.cos(a.el * Math.PI / 180)] } : { dx: set.dx - x, dy: set.dy - y }) }); log(a.id); };
}
const apartFrom = a => a.wide && !LAND, alone = a => new Promise(ok => execFile(process.execPath, [...process.argv.slice(1, 3), '--angle', a.id, ...process.argv.slice(3)], (e, out) => { console.log(out.trim()); ok(!e); }));
const good = await versions(angles, asked ? angles.length : VERSIONS, a => (apartFrom(a) ? a : drawn(a)), a => (apartFrom(a) ? alone(a) : lay(a))); log(`laid out: ${good.join(', ') || 'none'} pass`);
if (good.length < Math.min(VERSIONS, angles.length)) { console.log(`FAULT ${id}: ${good.length} of ${asked ? angles.length : VERSIONS} versions pass`); process.exitCode = 1; } else if (!asked) process.exitCode = 0;
await b.close();
