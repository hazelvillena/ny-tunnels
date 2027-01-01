// Walkable station complex: spec → drawing + nav, player, camera follow, cutaways, fog, HUD, mock presence.
import { PHONE } from './core/phone.js';
import * as THREE from 'three';
import { T, DARK_TEXT } from './theme.js';
import { esc } from './core/html.js';
import { load } from './data/load.js';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { middleOf, inside, plain, areaOf, piecesOf, slice, ringOf } from './core/shape.js';
import { createMover, WALK, RUN, STAIR } from './nav/move.js';
import { findPath, lengthOf, byStair, onFloor } from './nav/path.js';
import { spareFaces } from './render/spare.js';
import { footZ } from './station/stairs.js';
import { consistOn } from './trains.js';
import { createWaves, footRing } from './render/wave.js';
import { createFog } from './nav/fog.js';
import { screenToFrame } from './core/input.js';
import { validateSpec, normalizeSpec } from './data/spec.js';
import { stepTrain, person, someoneElse, Part, PARTS, shown } from './station/build.js';
import { createRiders, createRats } from './station/riders.js';
import { peopled } from './people/sprites.js';
import { placeStations, passages } from './station/hub.js';
import { tunnelOf } from './station/tunnels.js';
import { forget, aura } from './people/sprites.js';
import { cutFor, mainLevel } from './nav/cut.js';
import { levelsOf, openAt, clearOf, planCutOf, PLAN_DEEP, spotOn } from './nav/levels.js';
import { createLive } from './live/feed.js';
import { minutes, soonest } from './live/next.js';
import { buildSection, carsAt, ACCENT } from './station/section.js';
import { lookFor } from './people/cast.js';
import { standAt } from './people/guest.js';
import { ISO, SEAT, FLOOR_T } from './kit/geom.js';
import { wash, kindOf } from './render/wash.js';
import { ROUTE_ALIAS } from './data/routes.js';
import { ftIn, levelShort, levelLong, levelSpan } from './data/level.js';

const $ = id => document.getElementById(id);
const CUT = new THREE.Color(T.cut);
const WALK_MAX = 14, DASH = 400, DASH_S = 4; // s: the longest walk; ft: a teleport you run all the way; s: the longest run
const OUCH = ['oof!', 'watch it!', 'hey!', 'excuse YOU', 'ow', 'rude.'];

const PIECE = 40; // ft: how finely a floor is told from the paper beside it
const onScreen = new THREE.Vector3();
const FLOOR = 10; // ft: the same for a hall of any outline, whose passages are narrow

export async function createComplex(url, { scene, camera, rig, renderer, input, bubble, highlight, lines: network = null, tracks = null, hub = null, colorFor = null, onNext = () => {}, noLive = false }) {
  // a hub's other stations stand round this one (station/hub.js); `hub` = { url, others: [{ id, url, short }] }
  const get = u => fetch(u).then(r => r.json());
  const [raw, joined, ...rest] = await Promise.all([get(url), hub && get(hub.url), ...(hub?.others || []).map(o => get(o.url))]);
  const specs = [raw, ...rest].map(normalizeSpec), [spec] = specs;
  for (const x of specs) { const errs = validateSpec(x); if (errs.length) console.warn('spec problems', x.id, errs); }
  // the city's tracks on from the stations' own, to the next stops (station/approach.js)
  const stations = placeStations(specs, await tracks), [{ nav, cx, root, at: V, uv, turn }] = stations, mates = stations.slice(1);
  const links = joined ? passages(joined, spec, id => specs.find(x => x.id === id)?.view.short || id) : [];
  for (const p of links) root.add(p.group);
  for (const m of mates) { root.attach(m.root); m.cx.youPart.group.visible = false; }
  root.visible = false; // the page shows it once everything is bound to it (main.js)
  scene.add(root);
  root.updateMatrixWorld(true);

  // live trains: MTA real-time arrivals at every stop drawn here (src/live/feed.js); the simulation runs until
  // the first poll lands, and again whenever the feed goes quiet
  const lines = specs.flatMap(x => Object.values(x.lines)).filter(l => l.stop);
  const live = createLive(lines.map(l => l.stop), lines.flatMap(l => l.routes), { onChange: liveBadge });
  let names = null;
  load('system.json').then(d => { names = new Map(d.stations.map(s2 => [s2.id, s2.name])); }).catch(() => {});
  if (!noLive) live.start();
  function liveBadge() {
    const el = document.getElementById('live'); if (!el) return; // in the station panel, while it is open (ui/place.js)
    el.hidden = live.status === 'connecting';
    el.className = live.status;
    el.innerHTML = live.status === 'live' ? '<i></i> Live trains <span>MTA real-time</span>' : '<i></i> Simulated trains <span>live feed unavailable</span>';
    el.title = live.status === 'live' ? `Trains arrive and leave on the MTA's real-time predictions, polled every 30 s.${live.error ? ` (${live.error})` : ''}` : `Couldn't reach the MTA real-time feed${live.error ? `: ${live.error}` : ''}. Trains run on a simulated timetable.`;
  }
  // the level cut, per material: structure is sliced at the cut; a fitting `clipLift` ft tall is sliced at cut + clipLift,
  // so a railing, gate or person on a floor below the cut shows whole and one above it is gone (no floating stubs)
  const cuts = new Map();
  // `base`: the floor a fitting stands on (its room's, unless it says), which can lie so close over a platform that the cut passes at it: then the fitting goes too
  // a train keeps its own plane: a section never slices one, it shows the car it meets whole (sectionPlanes)
  const cutAt = (lift, base, train, under = SEAT) => { const k = `${lift}|${base}|${train?.id || ''}|${under}`; if (!cuts.has(k)) cuts.set(k, { lift, base, train, under, plane: new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6) }); return cuts.get(k).plane; };
  const trainOf = o => o.userData.part?.train && o.userData.part;
  const sets = new Map(); // one array per (own planes, lift): the outline pass keys its id materials on it
  const flights = []; // the rails of a stair end with its treads: each has a plane of its own across the flight (applyClip)
  const cutWith = o => {
    if (o.userData.climb && !o.userData.poche && o.isMesh) {
      const f = { mesh: o, climb: o.userData.climb, plane: new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6) }; flights.push(f); cuts.set(f, f);
      for (const m of [o.material, o.userData.occluder].flat()) if (m) m.clippingPlanes = [...o.userData.planes || [], f.plane];
      return;
    }
    const own = o.userData.planes || [], train = o.userData.car && trainOf(o), lift = o.userData.clipLift || 0, hall = lift && nav.byId.get(o.userData.part?.id), base = o.userData.base ?? hall?.z ?? -Infinity, key = `${own.map(p => p.uuid ?? (p.uuid = THREE.MathUtils.generateUUID())).join()}|${lift}|${base}|${train?.id || ''}|${o.userData.under}`;
    if (!sets.has(key)) sets.set(key, [...own, cutAt(lift, base, train, o.userData.under)]);
    for (const m of [o.material, o.userData.occluder].flat()) if (m) m.clippingPlanes = sets.get(key);
  };
  root.traverse(cutWith);
  const unspare = spareFaces(scene, root);
  const decks = []; root.traverse(o => { if (o.userData.deck) decks.push(o); });
  // poché: wherever a cut opens a solid, you look at its inside faces; each solid carries a twin that draws only those,
  // flat white, clipped like it and offset like its faces, so everything cut reads as one even white fill edged in ink
  let twinsOn = false; const twins = []; // drawn only while something is cut: a whole solid hides its own inside
  const poche = o => {
    const mat = new THREE.MeshBasicMaterial({ color: T.cut, side: THREE.BackSide, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, clippingPlanes: [].concat(o.material)[0].clippingPlanes });
    const twin = o.isInstancedMesh ? Object.assign(new THREE.InstancedMesh(o.geometry, mat, o.count), { instanceMatrix: o.instanceMatrix }) : new THREE.Mesh(o.geometry, mat);
    Object.assign(twin.userData, { poche: true, cls: o.userData.cls, alpha: o.userData.alpha }); twin.raycast = () => {}; twin.frustumCulled = o.frustumCulled;
    o.add(twin); if (!o.userData.planes?.length) twins.push(twin);
    return twin;
  };
  const solidsIn = o => { const out = []; o.traverse(m => { if (m.isMesh && !m.isLineSegments2 && !m.isSprite && !m.userData.poche && !m.userData.flat) out.push(m); }); return out; };
  solidsIn(root).forEach(poche);
  // each train in its line's colours; one that turns up later as another class of car is cut like the rest
  for (const S of stations) for (const { train } of S.cx.parts.trains) {
    train.colorOf = colorFor;
    train.bind = made => { for (const o of made) { const { planes, station } = o.parent.userData; o.traverse(m => { if (m.isMesh) { Object.assign(m.userData, { planes, station }); cutWith(m); } }); for (const m of solidsIn(o)) { const t = poche(m); t.userData.part = m.userData.part; t.layers[twinsOn ? 'enable' : 'disable'](0); } } };
    train.wear(train.route);
  }
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // people getting on and off, fewer at a time on a phone
  const riders = (still ? [] : stations).flatMap(({ nav, cx, at, turn }) => { const put = (g, u, v, z, look) => { g.position.copy(at(u, v, z)); if (look !== null) g.rotation.y = look - turn(v); }; return [createRats({ rats: cx.rats.map(g => ({ g, run: g.userData.run })), put }), createRiders({ nav, keeps: cx.keeps, trains: cx.parts.trains.map(p => p.train), people: cx.npcs.map(g => ({ g, ...g.userData.spot })), max: innerWidth < 700 ? 6 : 12,
    put, redress: someoneElse })]; });
  const toWorld = (u, v, z) => root.localToWorld(V(u, v, z));
  const VIEW = spec.view, START = VIEW.start, DOOR = VIEW.door;
  // the top of the drawing: the street for a subway, the canopy of an elevated line; an uncut view starts here
  const slabs = stations.flatMap(S => S.cx.slabs), floorsAt = [...new Set(stations.flatMap(S => S.nav.rooms.filter(r => !r.ramp && r.kind !== 'street').map(r => r.z)))];
  // over everything there is to open: a hall on the street too, or its cut would run through its floor
  const TOP = Math.max(0, ...specs.map(x => Math.ceil(x.view.zRange[1])), ...specs.flatMap(x => x.rooms.filter(r => r.shell && !r.ramp && r.z > -1).map(r => Math.ceil(r.z + r.ceil + 1))));
  const me = createMover(nav, START);
  const prev = { u: me.state.u, v: me.state.v, z: me.state.z };
  const fog = createFog(nav, window.localStorage, `nyt-fog:${spec.id}`);
  fog.visit('street'); fog.visit(START.room);
  let path = null, pace = WALK, goal = null, follow = false, started = false;
  const here = footRing(); cx.you.add(here); // which of the crowd is you
  const waves = createWaves(root, { still });
  let view = 'axon', cutZ = null, section = null;
  // auto cut: zoomed in on the axon with no cut of your own, the drawing cuts just above the level at the centre
  // of the screen, so you look into the station instead of at the street or the roof of the level above
  let manualCut = false, autoCut = false, focusId = null;
  const AUTO_IN = 320, AUTO_OUT = 420, ray = new THREE.Raycaster(), invRoot = new THREE.Matrix4();
  // every floor of every station here, each in its own station's frame
  const places = stations.flatMap(S => S.nav.rooms.filter(r => !r.ramp && !r.mate && r.kind !== 'street' && S.cx.parts.rooms.has(r.id)).map(r => ({ r, S })));
  const floors = stations.flatMap(S => S.cx.floors.filter(f => (S === stations[0] || f.userData.room !== 'street' && S.cx.parts.rooms.has(f.userData.room)) && nav.byId.has(f.userData.room))); // every floor you can walk from here
  const placeOf = new Map(places.map(p => [p.r.id, p])), walkable = places.filter(p => p.S === stations[0]).map(p => p.r);
  const spot = ({ S }, u, v, z) => S.root.localToWorld(S.at(u, v, z));
  const boxOfPlat = ({ r, S }) => (S.spec.shells.find(s => s.line === r.line && r.z > s.floor && r.z < s.ceil && r.rect[0] >= s.rect[0] - 0.1 && r.rect[2] <= s.rect[2] + 0.1) || r).rect;
  // on a tall screen what you zoomed in on is often above or below the middle: then the nearest of these it lies at
  const LOOK = [[0, 0], [0, 0.35], [0, -0.35], [0.5, 0], [-0.5, 0], [0, 0.65], [0, -0.65]];
  const focusRoom = () => { for (const at of innerWidth < innerHeight ? LOOK : LOOK.slice(0, 1)) { const r = roomUnder(...at); if (r) return r; } return null; };
  function roomUnder(sx, sy) {
    camera.updateMatrixWorld(); ray.setFromCamera({ x: sx, y: sy }, camera);
    const o = new THREE.Vector3(), d = new THREE.Vector3(); let best = null, in_ = null;
    for (const p of places) {
      const { r, S } = p; if (S !== in_) { in_ = S; invRoot.copy(S.root.matrixWorld).invert(); o.copy(ray.ray.origin).applyMatrix4(invRoot); d.copy(ray.ray.direction).transformDirection(invRoot); }
      const t = (r.z - o.y) / d.y; if (!(t > 0)) continue;
      // a platform counts across its whole station box (platform and tracks)
      const [u, v] = S.uv({ x: o.x + d.x * t, z: o.z + d.z * t }), m = 8, R = r.kind === 'platform' ? boxOfPlat(p) : r.rect;
      if (u < R[0] - m || u > R[2] + m || v < R[1] - m || v > R[3] + m || r.poly && !inside(r, u, v)) continue;
      const score = (r.kind === 'platform' ? 100 : 0) + r.z; // stations first, then the level you meet first
      if (!best || score > best.score) best = { r, score };
    }
    return best?.r || null;
  }
  // a picked station pins the cut to its level until you pick nothing; the cut glides rather than jumps
  let pinned = null, cutGoal = null;
  function levelRoomOf(part) {
    if (!part) return null;
    if (cx.parts.rooms.get(part.id) === part && !placeOf.has(part.id)) return null; // a stair, or the street
    if (placeOf.has(part.id)) return placeOf.get(part.id).r;
    const ids = part.rooms || (part.train && [...cx.parts.shells.values()].find(s => s.id.startsWith(part.train.t.line))?.rooms) || [];
    return ids.map(id => placeOf.get(id)?.r).find(x => x?.kind === 'platform') || null;
  }
  // the level at a world point (a fly-to target): the cut can head there once, instead of chasing whatever passes
  // under the screen centre mid-flight
  function roomAt(p) {
    let best = null;
    for (const at of places) {
      const { r, S } = at, l = S.root.worldToLocal(p.clone()), [u, v] = S.uv(l), z = l.y, R = r.kind === 'platform' ? boxOfPlat(at) : r.rect;
      if (u < R[0] || u > R[2] || v < R[1] || v > R[3] || Math.abs(r.z - z) > 8 || r.poly && !inside(r, u, v)) continue;
      const d = Math.abs(r.z - z) - (r.kind === 'platform' ? 2 : 0);
      if (!best || d < best.d) best = { r, d };
    }
    return best?.r || null;
  }
  let snug = null; // such a height: the cut stays there, whatever slab it meets elsewhere in the hub
  // the height that opens a room: under the hall close over it, if the hub has one there
  function openFor(r) {
    const [a, b, c, d] = r.rect, over = nav.rooms.filter(q => q.shared && !q.ramp && q.z > r.z && q.rect[0] < c && a < q.rect[2] && q.rect[1] < d && b < q.rect[3]);
    const z = openAt(r.z, nav.byId.get(r.id) === r ? over.map(q => q.z - FLOOR_T) : [], 3 * SEAT);
    if (z < r.z + 11) snug = z;
    return z;
  }
  function autoCutStep(sp, dt) {
    if (view !== 'axon' || manualCut) return;
    // mid-flight the cut keeps heading for the flight's goal; it picks a new level once the camera settles
    const r = rig.flying ? null : sp < AUTO_IN ? pinned || focusRoom() : null; // a click at the overview selects; it doesn't strip the drawing
    if (r) { focusId = r.id; cutGoal = Math.min(TOP - 1, openFor(r)); autoCut = true; }
    else if (autoCut && sp > AUTO_OUT && !rig.flying) cutGoal = null;
    if (!autoCut) return;
    const goal = cutGoal ?? TOP, cur = cutZ ?? TOP;
    let next = cur + (goal - cur) * (1 - Math.exp(-dt * 7));
    if (Math.abs(goal - next) < 0.05) next = goal;
    if (cutGoal === null && next > TOP - 0.5) { cutZ = null; autoCut = false; focusId = null; applyClip(); return; }
    if (next !== cutZ) { cutZ = Math.min(TOP - 0.01, next); applyClip(); }
  }
  const sec = { axis: VIEW.sections[0].axis, at: VIEW.sections[0].at };
  const bounds = new THREE.Box3(), [bu0, bv0, bu1, bv1] = spec.bounds;
  for (let i = 0; i <= 8; i++) for (const [u, z] of [[bu0, VIEW.zRange[0] - 2], [bu1, Math.max(0, VIEW.zRange[1])]]) if (spec.frame.bend || i % 8 === 0 && (i > 0) === (u === bu1)) bounds.expandByPoint(toWorldRaw(u, bv0 + (bv1 - bv0) * i / 8, z));
  function toWorldRaw(u, v, z) { return root.localToWorld(V(u, v, z)); }

  // ----- next stops: at each end of a line's tracks, a sign for the station those tracks run to; pick it to go there
  const signs = [], CALM = 6; // more next-stop signs than this at once is noise
  const plate = (list, name, go) => {
    const b = document.createElement('button'); b.type = 'button'; b.title = `Go to ${name}`;
    b.innerHTML = `${list.slice(0, 4).map(r => `<i style="background:${esc(r.color)}"${DARK_TEXT.has(r.name) ? ' class="dark"' : ''}>${esc(r.name)}</i>`).join('')}<span>${esc(name)}</span>`;
    b.addEventListener('click', go); return b;
  };
  for (const [key, line] of Object.entries(spec.lines)) {
    const on = spec.tracks.filter(t => t.line === key), near = line.stop && network ? network.neighbours(line.stop) : [];
    if (!on.length || !near.length) continue;
    const { axis } = on[0], at = on.reduce((a, t) => a + t.at, 0) / on.length, z = Math.min(...on.map(t => t.rail)) + 10;
    const ends = [[], []];
    for (const n of near) { const d = invDir(n.dir); ends[(axis === 'v' ? d.v : d.u) > 0 ? 1 : 0].push(n); }
    ends.forEach((list, hi) => {
      if (!list.length) return;
      const T = on.map(t => tunnelOf(spec, t)[hi]), run = Math.min(140, Math.max(...T)), end = hi ? Math.max(...on.map(t => t.range[1])) + run : Math.min(...on.map(t => t.range[0])) - run;
      const el = document.createElement('div'); el.className = 'lab next';
      for (const n of list.slice(0, 2)) {
        el.append(plate(n.routes, n.stop.name, () => onNext(n.stop.id)));
      }
      const o = new CSS2DObject(el); o.position.copy(axis === 'v' ? V(at, end, z) : V(end, at, z));
      Object.assign(o.userData, { scale: 'next', line: key }); root.add(o); signs.push(o);
    });
  }
  // the hub's other stations: a sign over each, to go there
  for (const m of mates) for (const [key, line] of Object.entries(m.spec.lines)) {
    const plat = m.nav.rooms.find(r => r.kind === 'platform' && r.line === key); if (!plat || !line.stop) continue;
    const el = document.createElement('div'); el.className = 'lab next mate';
    el.append(plate(line.routes.map(name => ({ name, color: colorFor?.(name) || line.color })), line.station || m.spec.name, () => onNext(line.stop)));
    const o = new CSS2DObject(el); o.position.copy(root.worldToLocal(m.root.localToWorld(m.at((plat.rect[0] + plat.rect[2]) / 2, (plat.rect[1] + plat.rect[3]) / 2, plat.z + 12))));
    Object.assign(o.userData, { scale: 'next', line: key, hub: true }); root.add(o); signs.push(o);
  }
  function invDir([x, y]) { const p = root.worldToLocal(new THREE.Vector3(x, 0, -y).add(root.position)); return { u: p.x, v: -p.z }; }

  const exitPin = new CSS2DObject(Object.assign(document.createElement('div'), { className: 'lab exit' })); exitPin.visible = false; exitPin.center.set(0.5, 1); root.add(exitPin);

  // ghosts (mock presence)
  const { createPresence } = await import('./net/presence.js');
  const presence = createPresence(nav);
  const ghostPart = new Part('ghosts', { t: 'Another explorer', cls: 'artistic', s: 'Anonymous presence (simulated in this prototype). Nobody is identifiable.', refs: [] });
  const ghosts = presence.peers.map((p, i) => {
    const g = person(ghostPart, 0, 0, 0, { look: lookFor(i * 3) });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.6, 24), new THREE.MeshBasicMaterial({ color: p.look, transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.08; g.add(ring);
    return g;
  });
  ghostPart.finish(); root.add(ghostPart.group); ghostPart.group.traverse(cutWith); // whoever walks in front of a cut goes with it
  // the one guest (people/guest.js): on a floor of this station, clear of what stands there, and always turned to you
  let guest = null;
  function host(look, rnd) {
    const at = standAt(nav, cx.keeps, rnd); if (!at) return null;
    const part = new Part('guest', { t: look.name, cls: 'artistic', s: look.note, refs: [] }), g = person(part, at.u, at.v, at.z, { look }), s = g.children[0];
    s.userData.room = at.room; s.userData.base = at.z; const glow = aura(look.color.halo); glow.userData.base = at.z; g.add(glow); s.material.transparent = true; s.renderOrder = 2; /* over their own light */ part.finish(); root.add(part.group); part.group.traverse(cutWith);
    return guest = { g, glow, sprite: s, ...at };
  }
  presence.on('emote', e => { const i = presence.peers.findIndex(p => p.id === e.from); if (i >= 0 && ghosts[i].visible) bubble(ghosts[i], e.text); });

  // ----- simulation (fixed 60 Hz) -----
  function camAxes(h = 0) {
    // screen right/up projected onto the complex floor, in (u, v) where the track heads `h` off the station's bearing
    const inv = new THREE.Quaternion().copy(root.quaternion).invert();
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).applyQuaternion(inv);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).applyQuaternion(inv);
    const c = Math.cos(h), s = Math.sin(h), on = p => [p.x * c + p.z * s, p.x * s - p.z * c], r = on(right), u = on(fwd);
    const nr = Math.hypot(...r) || 1, nu = Math.hypot(...u) || 1;
    return { right: [r[0] / nr, r[1] / nr], up: [u[0] / nu, u[1] / nu] };
  }
  let lastRoom = me.state.room;
  function tick(dt) {
    Object.assign(prev, { u: me.state.u, v: me.state.v, z: me.state.z });
    const k = view === 'walk' ? input.intent() : { x: 0, y: 0 };
    let intent;
    if (k.x || k.y) {
      stop();
      const { right, up } = camAxes(turn(me.state.v));
      intent = { ...screenToFrame(k, right, up), run: k.run };
      if (!started) { started = true; follow = true; onStart(); }
      follow = true;
    } else intent = { u: 0, v: 0 };
    if (path && rig.flying && view === 'walk') return; // the run waits for the camera
    if (path) { me.along(path, pace, dt); if (!path.length) stop(); } else me.tick(intent, dt);
    presence.tick(dt);
    if (me.state.room !== lastRoom) {
      lastRoom = me.state.room;
      if (fog.visit(lastRoom)) toast(`Discovered: ${nav.byId.get(lastRoom).name}`);
    }
  }

  // ----- per-frame visuals -----
  const target = new THREE.Vector3();
  const tmp = new THREE.Vector3(), invQ = new THREE.Quaternion();
  let onStart = () => {}, lift = 0;
  function frame(dt, alpha, sp, truth, labelsOn) {
    const s = me.state, u = prev.u + (s.u - prev.u) * alpha, v = prev.v + (s.v - prev.v) * alpha, z = prev.z + (s.z - prev.z) * alpha;
    // on a stair you stand on its treads; on an escalator you stand still and it carries you
    const r = nav.byId.get(s.room), rides = r.kind === 'escalator';
    const foot = r.ramp ? footZ(r, u, v, rides ? spec.types.escalator[r.type[1]].dims.flat_steps * spec.types.escalator[r.type[1]].dims.step_depth : 0) : z;
    lift += ((r.ramp ? foot - z : 0) - lift) * (1 - Math.exp(-dt * 30));
    cx.you.position.copy(V(u, v, z + lift));
    cx.you.rotation.y = s.heading - turn(v);
    cx.you.userData.still = rides; here.visible = view === 'walk';
    if (s.moving && !r.ramp) cx.you.position.y += Math.abs(Math.sin(performance.now() / 90)) * 0.3;
    if (guest) { camera.getWorldDirection(tmp).negate().applyQuaternion(invQ.copy(root.quaternion).invert()); guest.g.rotation.y = Math.atan2(tmp.x, tmp.z) + 0.5;
      guest.glow.position.copy(tmp).multiplyScalar(6).applyAxisAngle(guest.g.up, -guest.g.rotation.y).y += 2.6; // nearer the eye, or the floor would cut the light off in a line
      guest.glow.material.opacity = still ? 0.9 : 0.8 + 0.2 * Math.sin(performance.now() / 500); }
    waves.step(dt, innerHeight / sp, renderer.getPixelRatio());
    presence.peers.forEach((p, i) => { const g = ghosts[i]; g.position.copy(V(p.mover.state.u, p.mover.state.v, p.mover.state.z)); g.rotation.y = p.mover.state.heading - turn(p.mover.state.v); });
    for (const S of stations) for (const t of S.cx.parts.trains) stepTrain(t, dt, live, names);
    if (peopled(innerHeight / sp, renderer.getPixelRatio())) for (const r of riders) r.step(Math.min(dt, 0.1));
    // camera follow (dt-independent smoothing)
    if (follow && !rig.flying) {
      root.localToWorld(target.copy(V(u, v, z + 4)));
      tmp.copy(target).sub(rig.target()).multiplyScalar(1 - Math.exp(-dt * 5));
      rig.moveBy(tmp);
    }
    if (!rig.flying && rig.heading() > 900) manualCut = false; // not on the way in to a level you just chose
    autoCutStep(sp, dt);
    style(sp, truth, z);
    walls();
    labels(sp, labelsOn, z);
    if (section) {
      for (const o of section.labels) o.visible = labelsOn;
      sectionPlanes(tmpP.copy(section.plane).applyMatrix4(root.matrixWorld), true); // trains move
      // depth ruler 12px from the screen edge, or from the panel of levels: the screen-left ray met with the cut plane
      const nx = -1 + 2 * (12 + (PHONE.matches ? 0 : PANEL)) / innerWidth; camera.updateMatrixWorld();
      const p0 = root.worldToLocal(tmpV.set(nx, 0, -1).unproject(camera)).clone(), p1 = root.worldToLocal(tmpV.set(nx, 0, 1).unproject(camera));
      const x = sec.axis === 'v' ? THREE.MathUtils.lerp(p0.x, p1.x, (-sec.at - p0.z) / (p1.z - p0.z))
        : -THREE.MathUtils.lerp(p0.z, p1.z, (sec.at - p0.x) / (p1.x - p0.x));
      const [a0, a1] = section.along;
      section.setRuler(THREE.MathUtils.clamp(x, a0 - 40, a1), Math.min(innerWidth, innerHeight) / sp);
    }
    declutter();
    bumps(dt);
    hud(z);
  }

  const tunnelAxis = cx.parts.tunnels.map(t => [t, spec.tracks.find(k => spec.shells.some(s => `${s.id}-tunnel` === t.id && s.line === k.line))?.axis]).filter(x => x[1]);
  const overStreet = () => PHONE.matches && raised && view === 'axon' && cutZ === null; // the whole of a raised station hides no street: on a phone, Street shows the city's
  const levelOf = r => r.z ?? Math.min(r.ramp.z0, r.ramp.z1);
  function style(sp, truth, z) {
    const far = sp > 450 || view !== 'walk';
    // opaque or ghost, never in between (detail rule 6): a ghost is its outline only, dashed
    const fogStyle = st => st === 'unknown' && !far ? 0 : 1;
    // plan reads one level at a time: what lies well below the cut is a dashed ghost
    const deep = lvl => view === 'plan' && cutZ !== null && lvl < cutZ - PLAN_DEEP;
    const over = overStreet(), lifted = view === 'axon' && cutZ === null && !over; // the whole station: the street is off, and what stands on it
    for (const [id, part] of cx.parts.rooms) {
      if (lifted && nav.byId.get(id).house) { part.setStyle({ fill: 0, line: 0, truth }); continue; }
      const r = nav.byId.get(id), st = fog.state(id), above = (!far && levelOf(r) > z + 4) || deep(levelOf(r));
      const f = above ? 0 : fogStyle(st);
      part.setStyle({ fill: f, line: deep(levelOf(r)) ? 0.8 : above ? 0.55 : f ? (st === 'glimpsed' && !far ? 0.6 : 1) : 0.4, dashed: above || (!far && st === 'unknown') || (!!truth && part.info.cls === 'estimated'), truth });
    }
    for (const [, part] of cx.parts.shells) {
      const sts = part.rooms.map(fog.state);
      const st = sts.includes('known') ? 'known' : sts.includes('glimpsed') ? 'glimpsed' : 'unknown';
      const floor = Math.min(...part.rooms.map(id => levelOf(nav.byId.get(id))));
      const above = (!far && floor > z + 4) || deep(floor), f = above ? 0 : fogStyle(st);
      part.setStyle({ fill: f, line: deep(floor) ? 0.8 : above ? 0.5 : f ? 1 : 0.4, dashed: above || (!far && st === 'unknown') || (!!truth && part.info.cls === 'estimated'), truth });
    }
    const under = view === 'walk' ? z < -3 : true; // one street state: a ghost over the station
    cx.parts.lid.setStyle({ fill: under ? 0 : 1, line: section?.ground ? 0 : under ? 0.4 : 1, dashed: under, truth });
    cx.parts.entrances.setStyle({ fill: +(!under || over), line: +(!under || over), truth }); // markers stand on the street: they go when it does
    const whole = view === 'section' || view === 'walk' && !under || over; // a house closes over its hall until you look inside it
    cx.parts.land.setStyle({ fill: +whole, line: +whole, truth });
    cx.parts.mark.setStyle({ fill: 0, line: +lifted, dashed: true, truth });
    for (const t of cx.parts.trains) {
      const shell = [...cx.parts.shells.values()].find(p => p.id.startsWith(t.train.t.line) || p.rooms.some(id => nav.byId.get(id).line === t.train.t.line && Math.abs(levelOf(nav.byId.get(id)) - t.train.t.rail) < 8));
      t.setStyle({ fill: shell ? shell.style.fill : 1, line: shell ? shell.style.line : 1, dashed: false, truth });
    }
    // the hub's other stations: drawn like this one, without their street; walking, what lies over your head is a ghost
    const other = (part, lvl) => { const f = (!far && lvl > z + 4) || deep(lvl) ? 0 : 1; part.setStyle({ fill: f, line: deep(lvl) ? 0.8 : f || 0.5, dashed: !f || (!!truth && part.info.cls === 'estimated'), truth }); };
    for (const { nav: N, cx: C } of mates) {
      for (const [id, part] of C.parts.rooms) other(part, levelOf(N.byId.get(id)));
      for (const [, part] of C.parts.shells) other(part, Math.min(...part.rooms.map(id => levelOf(N.byId.get(id)))));
      for (const t of C.parts.trains) other(t, t.train.t.rail);
      for (const t of C.parts.tunnels) other(t, t.z);
      C.parts.lid.setStyle({ fill: 0, line: 0, truth }); C.parts.land.setStyle({ fill: 0, line: 0, truth }); C.parts.mark.setStyle({ fill: 0, line: +lifted, dashed: true, truth }); C.parts.entrances.setStyle({ fill: 0, line: 0, truth });
    }
    for (const p of links) other(p, p.z);
    for (const t of cx.parts.tunnels) { const g = deep(t.z); t.setStyle({ fill: g ? 0 : 1, line: g ? 0.8 : 1, dashed: g || !!truth, truth }); }
    for (const t of cx.parts.tunnels) t.group.visible = !section?.ground; // past a hill's slope is air, and the lines beyond it are still in the ground
    for (const [t, axis] of tunnelAxis) t.group.visible = !section?.ground && !(section && axis === sec.axis); // cut across the tracks, a tunnel is the dark mouth the section draws
    ghostPart.setStyle({ fill: 0.8, line: 0.8, truth });
    if (section && section.washed !== truth) {
      section.washed = truth;
      section.group.traverse(o => { if (o.isMesh && !o.isLineSegments2 && !o.userData.poche) for (const mt of [].concat(o.material)) wash(mt, kindOf(o), truth); });
    }
    ghosts.forEach((g, i) => { const id = presence.peers[i].mover.state.room; g.visible = fog.state(id) !== 'unknown' && cx.parts.rooms.get(id)?.style.fill !== 0; }); // nobody walks on a floor that isn't drawn
  }

  // cut walls that face the camera down to sill height, like a plan section
  function walls() {
    for (const { cx: C, root: at } of stations) {
      const d = rig.dir().applyQuaternion(at.getWorldQuaternion(new THREE.Quaternion()).invert()), du = d.x, dv = -d.z;
      for (const w of C.walls) {
        const { n, H, cap } = w.userData.wall, low = n[0] * du + n[1] * dv > 0;
        w.scale.y = low ? Math.min(1, 3.5 / H) : 1;
        w.material[2].color.copy(low ? CUT : cap); // a wall cut low shows its cut, poché like every other cut
      }
      // art and posters on a wall that's cut low hide with it, instead of floating
      for (const p of C.panels) { const n = p.userData.wallN; p.userData.off = n[0] * du + n[1] * dv > 0; p.visible = shown(p); }
    }
  }

  function labels(sp, on, z) {
    // the signs of the level you look at, or of every line from farther out
    const fl = placeOf.get(focusId)?.r.line, want = fl || pinned?.line, busy = signs.filter(o => !o.userData.hub).length > CALM && sp > 700;
    // a big interchange seen whole keeps to its stations' names: the next stops show for the line or level you pick
    const quiet = o => busy && !o.userData.hub && o.userData.line !== want && !(cutZ !== null && o.position.y > cutZ - 10);
    for (const o of signs) o.visible = on && !quiet(o) && view !== 'section' && sp > 60 && sp < 2600 && !(cutZ !== null && o.position.y - 7 > cutZ) && !(view === 'plan' && cutZ !== null && o.position.y < cutZ - 26) && (o.userData.hub ? sp > 160 && fl !== o.userData.line : !fl || sp > 700 || o.userData.line === fl);
    for (const m of mates) for (const o of m.cx.labels) o.visible = false; // their signs name them
    for (const o of cx.labels) {
      const sc = o.userData.scale, part = o.userData.part;
      let vis = on && view !== 'section' && (sc === 'complex' ? sp > 220 && sp < 4000 : sc === 'room' ? sp < 220 && part.style.fill > 0.5 : sc === 'street' ? sp < 2000 && (view === 'walk' ? z > -3 : cutZ === null) : true);
      if (vis && cutZ !== null && o.position.y - 7 > cutZ) vis = false;
      if (vis && sc === 'room' && started && (part.id === me.state.room || part.id === goal?.room)) vis = false; // the breadcrumb names it; the tag would cover you, or the wave
      if (vis && sc === 'room' && PHONE.matches && cutZ === null && view === 'axon' && nav.byId.get(part.id)?.kind === 'platform') vis = false; // seen whole, it lies under the halls
      o.visible = vis;
    }
  }

  function bumps(dt) {
    const now = performance.now();
    for (const n of [...cx.npcs, ...ghosts]) {
      if (!n.visible) continue;
      const d = n.position.distanceTo(cx.you.position);
      if (me.state.moving && d < 1.8 && !(n.userData.bumped > now)) wobble(n, OUCH[Math.floor(Math.random() * OUCH.length)]);
      if (n.userData.wob > 0) { n.userData.wob = Math.max(0, n.userData.wob - dt * 1.5); n.rotation.z = Math.sin(n.userData.wob * 20) * 0.25 * n.userData.wob; }
    }
  }
  function wobble(n, text) { n.userData.bumped = performance.now() + 2500; n.userData.wob = 1; bubble(n, text); }
  function shoulderCheck() {
    let best = null, bd = 4.5;
    for (const n of [...cx.npcs, ...ghosts]) { const d = n.position.distanceTo(cx.you.position); if (n.visible && d < bd) { bd = d; best = n; } }
    if (best) { wobble(best, OUCH[Math.floor(Math.random() * OUCH.length)]); bubble(cx.you, 'bump'); }
    else bubble(cx.you, 'nobody here', 900);
  }

  // ----- HUD: breadcrumb and levels -----
  const levelsIn = S => levelsOf(S.spec, S.nav.rooms.filter(r => !r.mate)).map(l => ({ ...l, lines: l.lines.map(x => ({ ...x, color: (!x.pill && colorFor?.(x.n)) || x.color })) }));
  const levels = levelsIn(stations[0]);
  const raised = levels.every(l => l.z >= 0); // nothing of it lies under the street
  // the platforms of the hub's other stations, each with the stop to change to
  const others = mates.flatMap(S => levelsIn(S).map(l => ({ ...l, stop: l.rooms.map(r => r.kind === 'platform' && S.spec.lines[r.line].stop).find(Boolean) })).filter(l => l.stop));
  let whereKey = '';
  function hud(z) {
    // walking: where you are; otherwise: what the view is looking at
    const walking = view === 'walk', found = fog.count();
    const r = walking ? nav.byId.get(me.state.room) : placeOf.get(focusId)?.r || null, open = !r && cutZ !== null && levels.find(l => l.z <= cutZ - 2); // the level the cut opens
    const dz = walking ? z : r ? r.z ?? 0 : open?.z ?? 0;
    const key = `${view}|${r?.id}|${Math.round(dz)}|${found}`;
    if (key !== whereKey) {
      whereKey = key;
      const name = r ? (!walking && levels.find(l => l.rooms.includes(r))?.name || r.name) : open && !open.street ? open.name : view === 'section' ? 'Section' : 'Whole complex';
      $('where').innerHTML = `<span class="crumb">${esc(spec.name)} <i>›</i></span> <b>${esc(name)}</b> ${Math.abs(dz) < 0.5 ? '' : `<span class="depth">${levelShort(dz)}</span>`}${walking ? ` <span class="disc">${found} of ${nav.rooms.length} places found</span>` : ''}`;
    }
  }
  let toastT = 0;
  function toast(text) {
    const t = $('toast'); t.textContent = text; t.hidden = false; clearTimeout(toastT);
    toastT = setTimeout(() => { t.hidden = true; }, 2200);
  }

  // click a floor to walk there; returns true if handled
  function click(ray, shift = false) {
    if (view !== 'walk') return false;
    const hit = ray.intersectObjects(floors.filter(f => f.visible && f.userData.part.style.fill > 0.5), false)[0];
    if (!hit) return false;
    const p = root.worldToLocal(hit.point.clone());
    const [u, v] = uv(p), to = { u, v, room: hit.object.userData.room };
    if (shift && fog.state(to.room) !== 'unknown') { teleportTo(to); return true; }
    if (!walkTo(to)) { waves.send(p, { on: floorOf(to.room) }); bubble(cx.you, 'no way through', 1200); return true; }
    if (!started) { started = true; onStart(); }
    return true;
  }
  // the floor under a ray, in any view: where "Teleport here" lands
  function floorAt(ray) {
    const hit = ray.intersectObjects(floors.filter(f => f.visible && f.userData.room && f.userData.part.style.fill > 0.5), false)[0];
    if (!hit) return null;
    const p = root.worldToLocal(hit.point.clone()), r = nav.byId.get(hit.object.userData.room);
    if (!r) return null;
    // keep a step inside the room's edge so you land on the floor, not in a wall
    const [u, v] = uv(p); return { ...onFloor(nav, { u, v, room: r.id }), at: p, hit };
  }
  // the axes of the track beside a spot in the world, where a station curves; null: it is straight there
  function alongAt(point, S = stations[0]) {
    const h = S.turn(S.uv(S.root.worldToLocal(point.clone()))[1]); if (Math.abs(h) < 0.005) return null;
    return new THREE.Matrix4().makeRotationY(-h).premultiply(new THREE.Matrix4().makeRotationFromQuaternion(S.root.getWorldQuaternion(new THREE.Quaternion()))).setPosition(point);
  }
  const floorOf = id => { const r = nav.byId.get(id); return plain(r) && !spec.frame.bend ? r.rect : undefined; }; // what a wave is kept to
  // a wave spreads from where you are going, and beats until you get there
  function stop() { path = null; goal?.done(); goal = null; }
  function send(to, pts, speed) {
    stop(); path = pts; pace = speed; follow = true;
    goal = waves.send(V(to.u, to.v, nav.byId.get(to.room).z ?? nav.z(nav.byId.get(to.room), to.u, to.v)), { kind: 'go', hold: true, on: floorOf(to.room) }); goal.room = to.room;
  }
  // walk there: at a walk, or as fast as it takes to be there in WALK_MAX seconds
  function walkTo(to) {
    const pts = findPath(nav, me.state, to); if (!pts) return false;
    send(to, pts, Math.max(WALK, lengthOf(nav, pts, me.state, STAIR) / WALK_MAX)); return true;
  }
  const land = to => { me.teleport(to.u, to.v, to.room); Object.assign(prev, { u: to.u, v: to.v, z: me.state.z }); lift = 0; fog.visit(to.room); lastRoom = to.room; };
  // teleport: from nearby you run all the way; from farther you land at the stair nearest the spot and take that. With
  // no stair onto that floor you land on the spot
  function teleportTo(dest) {
    const to = onFloor(nav, dest), full = started && view === 'walk' && findPath(nav, me.state, to);
    const run = full && lengthOf(nav, full, me.state, STAIR) < DASH ? { path: full } : byStair(nav, to) || { from: to, path: [to] };
    if (run.from) land(run.from);
    fog.visit(to.room); started = true;
    if (view !== 'walk') setView('walk');
    send(to, run.path, Math.max(RUN, lengthOf(nav, run.path, me.state, STAIR) / DASH_S));
  }
  const pickables = () => {
    const out = [];
    root.traverse(o => { if ((o.isMesh || o.userData.person) && o.visible && (o.userData.info || o.userData.room) && (o.userData.part?.style.fill ?? 1) > 0.5) out.push(o); });
    if (section) section.group.traverse(o => { if (o.isMesh && o.userData.info) out.push(o); });
    return out;
  };
  // what a picked mesh is: title, class, text, refs, and the room or line it belongs to
  function describe(o) {
    const S = o.userData.station || stations[0], d = describeIn(S, o), stop = S !== stations[0] && Object.values(S.spec.lines).find(l => l.stop)?.stop;
    return stop ? { ...d, room: null, go: () => onNext(stop) } : d; // another station of the hub: its card, and the way there
  }
  function describeIn({ spec, nav, cx }, o) {
    if (o.userData.look?.halo) return guestCard(nav, o.userData);
    if (o.userData.person) return personCard({ spec, nav }, o.userData.person === 'you' ? lastRoom : o.userData.room, o.userData.person === 'you', o.userData.look);
    const part = o.userData.part, info = o.userData.info || part?.info || {};
    const room = nav.byId.get(o.userData.room || part?.id);
    const shell = spec.shells.find(s2 => s2.id === part?.id);
    const line = spec.lines[room?.line || shell?.line];
    // a typed fitting (bin, sign, gate...) answers as itself, then says where it is
    if (info !== part?.info && info.facts) {
      const where = room && room.kind !== 'street' ? room.name : line?.name;
      return { title: info.t, cls: info.cls || 'estimated', text: info.s, refs: info.refs || [], facts: [...info.facts, ...(where ? [['In', where]] : [])], room: room?.kind === 'street' ? null : room, line, part };
    }
    const facts = [...(info.facts || [])];
    // the room's own types (floor finish, stair or escalator) add a fact and their sources
    const types = [room?.floor && ['Floor finish', spec.types.floor[room.floor]], room?.type && ['Type', spec.types[room.type[0]][room.type[1]]]].filter(Boolean);
    if (room && !room.ramp && room.kind !== 'street') facts.push(['Floor', levelLong(room.z, f => `${+f.toFixed(2)} ft`)]);
    for (const [k, t] of types) facts.push([k, t.name]);
    if (room?.ramp) facts.push(['Runs', levelSpan(room.ramp.z0, room.ramp.z1)]);
    if (room?.poly) facts.push(['Floor area', `about ${Math.round(areaOf(room) / 100) * 100} sq ft (drawn)`]);
    else if (room) { const [a, b, c, d] = room.run || room.rect; facts.push(['Size', `${Math.round(Math.max(c - a, d - b))} × ${Math.round(Math.min(c - a, d - b))} ft (drawn)`]); }
    if (line && line.routes?.length) { facts.push(['Lines', line.routes.join(' ')]); facts.push(['Layout', line.layout]); if (line.opened) facts.push(['Opened', String(line.opened)]); const cls = [...new Set(line.routes.map(r => consistOn(r, line.stop)?.cls).filter(Boolean))]; if (cls.length) facts.push(['Cars', cls.join(', ')]); }
    if (line?.stop && live.active() && (room?.kind === 'platform' || shell)) facts.push(...nextTrains(line));
    const refs = [...new Map([...(info.refs || []), ...types.flatMap(([, t]) => t.src)].map(r => [r.id || r.url || r.note, r])).values()];
    return { title: room && room.kind !== 'street' ? room.name : info.t, cls: info.cls || 'estimated', text: info.s, refs, facts, room: room?.kind === 'street' ? null : room, line, part };
  }
  // the next three trains each way, from the live board: "4 · 2 min, 5 · 9 min"
  // a person: drawn to scale, look and place made up; the card gives the real numbers of where they stand
  function personCard({ spec, nav }, roomId, you, look) {
    const room = nav.byId.get(roomId), line = spec.lines[room?.line], P = spec.people, n = x => Math.round(x).toLocaleString('en-US');
    const facts = [['Height', `${ftIn(look.h)}, to scale`]];
    if (room && room.kind !== 'street') facts.push(['In', room.name]);
    if (room?.kind === 'platform' && line?.routes?.length) facts.push([you ? 'Lines here' : 'Waiting for', line.routes.join(' ')]);
    if (line?.stop && live.active() && room?.kind === 'platform') facts.push(...nextTrains(line));
    if (P?.riders_12mo) facts.push(['Riders here', `${n(P.riders_12mo)} a year, about ${n(P.riders_12mo / 365)} a day (latest 12 months)`]);
    if (P && room && !room.ramp && room.kind !== 'street') {
      facts.push(['Room holds', `about ${n(areaOf(room) / P.area_per_person)} standing, at ${P.area_per_person} sq ft each (drawn size)`]);
    }
    return { title: look.name, cls: 'artistic', refs: P?.refs || [], facts, room: null, line, part: null,
      person: true, aside: you ? '' : 'A made-up New Yorker, standing where the drawing put them. The numbers are real.',
      text: you ? 'You, walking the station. Click a floor to walk there.' : look.note };
  }
  const guestCard = (nav, { look, room }) => ({ title: look.name, cls: 'artistic', refs: [], facts: [['In', nav.byId.get(room).name]], room: null, part: null, person: true, text: look.note,
    aside: 'Drawn here for fun. He has no part in this app.' });
  function nextTrains(line) {
    const now = Date.now() / 1000, out = [];
    for (const [d, label] of [['N', 'Next uptown'], ['S', line.street === 'Fulton St' ? 'Next to Brooklyn' : 'Next downtown']]) {
      const l = (live.board.get(line.stop + d) || []).filter(e => !e.end && e.dep > now).slice(0, 3);
      if (l.length) out.push([label, l.map(e => `${ROUTE_ALIAS[e.route] || e.route} · ${minutes(e.at, now)}`).join(', ')]);
    }
    return out.length ? out : [['Next trains', 'none due in the next 2 hours']];
  }
  // the stops whose platforms are on screen: those of the level you opened, if it has any; all of them with none in view
  function stopsInView() {
    const f = cutZ === null || view === 'section' ? null : placeOf.get(focusId)?.r.z ?? levels.find(l => l.z <= cutZ - 2)?.z ?? null, all = places.filter(p => p.r.kind === 'platform' && p.S.spec.lines[p.r.line]?.stop);
    const seen = all.filter(at => { const [a, b, c, d] = at.r.rect; for (let i = 0; i <= 8; i++) { const p = spot(at, a + (c - a) * (c - a > d - b ? i / 8 : 0.5), b + (d - b) * (c - a > d - b ? 0.5 : i / 8), at.r.z).project(camera); if (Math.abs(p.x) < 0.95 && Math.abs(p.y) < 0.95) return true; } return false; });
    const level = seen.filter(p => f !== null && Math.abs(p.r.z - f) < 3), of = level.length ? level : seen;
    return of.length ? [...new Set(of.map(p => p.S.spec.lines[p.r.line].stop))] : lines.map(l => l.stop);
  }
  let selected = null;
  // select a part; `item` {object, instance} is the exact mesh clicked, stroked in the accent by the outline pass
  // (a floor click strokes the room's floor). Without an item the whole part inks in the accent.
  function select(part, item = null) {
    if (selected) { selected.selected = false; selected.ink.color.set(T.ink); selected.thin.color.set(T.ink); }
    selected = part || null;
    pinned = levelRoomOf(selected);
    if (!item && part?.id && cx.parts.rooms.has(part.id)) item = { object: cx.floors.find(f => f.userData.room === part.id) };
    if (selected && !item?.object) { selected.selected = true; selected.ink.color.set(ACCENT); selected.thin.color.set(ACCENT); }
    highlight?.(selected || item?.object ? item : null);
  }
  function boxOf(part) { return new THREE.Box3().setFromObject(part.group); }
  const FOOT = 1.5; // a cut resting on a floor shows none of what stands on it, or posters would hang in the air
  function applyClip() {
    const planes = view === 'section' && section ? [section.plane.clone().applyMatrix4(root.matrixWorld)] : [];
    const on = view !== 'section' && cutZ !== null;
    // the cut passes SEAT above where it rests: a cut that settles on a level never lies in that floor's plane; and
    // it never slices a slab in plan (a whole track bed would read as one black band)
    const z = on && cutZ !== snug ? clearOf(cutZ, slabs, floorsAt, SEAT) : cutZ;
    for (const { mesh, climb, plane } of flights) {
      const left = on ? climb.left(z + SEAT) : 1; if (left >= 1 || left <= 0) { plane.normal.set(0, -1, 0); plane.constant = left > 0 ? 1e6 : -1e6; continue; }
      mesh.updateWorldMatrix(true, false); plane.setFromNormalAndCoplanarPoint(corner.subVectors(climb.low, climb.high).setY(0).transformDirection(mesh.matrixWorld), carAt.lerpVectors(climb.low, climb.high, left).applyMatrix4(mesh.matrixWorld));
    }
    for (const { climb, lift, base, under, plane } of cuts.values()) { if (climb) continue; plane.normal.set(0, -1, 0); plane.constant = !on ? 1e6 : base > z - FOOT ? Math.min(z + SEAT, base - under) : z + lift + SEAT; }
    if (!planes.length) for (const { train } of cuts.values()) for (const c of train?.train.cars || []) c.mesh.userData.off = false;
    sectionPlanes(planes[0]);
    for (const o of decks) o.userData.lightless = planes.length > 0; // cut open, a station is lit from the front: the floors over a platform would leave it dark
    twinsOn = on || planes.length > 0; for (const t of twins) t.layers[twinsOn ? 'enable' : 'disable'](0);
  }
  // everything is sliced at the section, a train of this station at the near end of the car the cut runs through (another
  // station's runs in ground this section does not open, so one the cut meets is left out)
  function sectionPlanes(at, trainsOnly = false) {
    if (at) for (const { train, plane } of cuts.values()) if (train || !trainsOnly) { plane.copy(at); if (!train) continue; const mine = cx.parts.trains.includes(train), { move, out } = carsAt(carsMet(train, at)); plane.constant = mine ? plane.constant + move : move || out.includes(true) ? -1e6 : plane.constant; train.train.cars.forEach((c, i) => { c.mesh.userData.off = out[i]; }); }
  }
  const carBox = new THREE.Box3(), corner = new THREE.Vector3(), carAt = new THREE.Vector3();
  function carsMet(part, at) {
    const cars = [];
    for (const { mesh } of part.train.cars) {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      carBox.copy(mesh.geometry.boundingBox); mesh.updateWorldMatrix(true, false); let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < 8; i++) { const d = at.distanceToPoint(corner.set(i & 1 ? carBox.max.x : carBox.min.x, i & 2 ? carBox.max.y : carBox.min.y, i & 4 ? carBox.max.z : carBox.min.z).applyMatrix4(mesh.matrixWorld)); lo = Math.min(lo, d); hi = Math.max(hi, d); }
      const { min, max } = carBox, long = corner.set(max.x - min.x > max.z - min.z ? 1 : 0, 0, max.x - min.x > max.z - min.z ? 0 : 1).transformDirection(mesh.matrixWorld);
      cars.push([lo, hi, Math.abs(long.dot(at.normal))]);
    }
    return cars;
  }
  function dropSec() {
    if (!section) return;
    root.remove(section.group); section.group.traverse(o => o.geometry?.dispose()); section.labels.forEach(l => l.element.remove()); section = null;
  }
  // slide the cut through the station: the camera looks square at it, so the picture stays put while the ground opens
  function moveSection(at) {
    const [lo, hi] = sec.axis === 'v' ? [bv0, bv1] : [bu0, bu1];
    sec.at = THREE.MathUtils.clamp(at, lo + 2, hi - 2);
    if (view === 'section') { buildSec(); applyClip(); if (PHONE.matches) followCut(); }
  }
  // a phone shows a short stretch of the cut: where that is bare ground, the drawing goes along to the nearest room the cut runs through.
  // Off the level you are on, the nearest one it does cut is yours
  function followCut() {
    const t = root.worldToLocal(rig.target()), k = sec.axis === 'v' ? 1 : 0, i = 1 - k, a = uv(t)[i], IN = 40; // ft in from a room's end
    const now = secLevel(), cuts = l => l.rooms.some(r => meets(r));
    if (now) {
      const to = cuts(now) ? now : levels.filter(cuts).sort((x, y) => Math.abs(x.z - now.z) - Math.abs(y.z - now.z))[0]; if (to && to !== now) { focusId = null; autoCut = false; manualCut = true; cutZ = to.z + 6; markSec(); }
      const own = section.on(a, rig.heading()); if (own) { rig.view(root.localToWorld(cx.V(...(k ? [own.x, sec.at] : [sec.at, own.x]), own.z)), rig.square, own.span); return; }
    }
    const near = levels.flatMap(l => l.rooms).flatMap(r => slice(ringOf(r), sec.axis, sec.at)).map(([lo, hi]) => { const pad = Math.min(IN, (hi - lo) / 2); return Math.max(lo + pad, Math.min(hi - pad, a)); }).sort((x, y) => Math.abs(x - a) - Math.abs(y - a))[0];
    if (near === undefined || Math.abs(near - a) < rig.span() * 0.4) return;
    rig.view(root.localToWorld(cx.V(...(k ? [near, sec.at] : [sec.at, near]), t.y)), rig.square, rig.span());
  }
  function buildSec() {
    dropSec();
    section = buildSection(spec, nav, sec.axis, between(sec.axis, sec.at));
    root.add(section.group); markSec();
  }
  // the level you are on, marked in the cut
  const secLevel = () => { const l = PHONE.matches && cutZ !== null && !planCut && levels.find(x => x.z <= cutZ - 2); return l && !l.street ? l : null; };
  const markSec = () => section?.mark(secLevel());
  // a section is taken between the columns, bins and benches, not through them: the nearest clear place to `at`
  const BESIDE = 4, LONG = 160, PANEL = 280, TALL = 3.4; // on a tall screen a wide station runs off the sides sooner than shrink
  const liftW = (Object.values(spec.types.elevator || {})[0]?.dims.w || 0) / 2; // nor along the wall of an elevator's shaft
  let small = null;
  function between(axis, at) {
    if (!small) {
      small = (spec.equipment || []).filter(e => e.kind === 'elevator').flatMap(e => [-1, 1].map(s => ({ u: [e.u + s * liftW - 0.4, e.u + s * liftW + 0.4], v: [e.v + s * liftW - 0.4, e.v + s * liftW + 0.4] }))); const box = new THREE.Box3(), M = new THREE.Matrix4(), inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
      root.traverse(o => {
        if (!o.isMesh || o.isLineSegments2 || o.userData.poche || o.userData.car) return;
        o.geometry.computeBoundingBox(); const n = o.isInstancedMesh ? o.count : 1;
        for (let i = 0; i < n; i++) {
          M.multiplyMatrices(inv, o.matrixWorld); if (o.isInstancedMesh) { o.getMatrixAt(i, tmpM); M.multiply(tmpM); }
          box.copy(o.geometry.boundingBox).applyMatrix4(M); const w = box.max.x - box.min.x, d = box.max.z - box.min.z;
          if (box.max.y < -1 && w < 6 && d < 6) small.push({ u: [box.min.x, box.max.x], v: [-box.max.z, -box.min.z] });
        }
      });
    }
    const hits = a => small.filter(s => a > s[axis][0] - 0.1 && a < s[axis][1] + 0.1).length;
    let best = at, least = hits(at);
    for (let d = 0.25; d <= BESIDE && least; d += 0.25) for (const a of [at + d, at - d]) { const n = hits(a); if (n < least) { least = n; best = a; } }
    return best;
  }
  const worldDir = d => d.clone().applyQuaternion(root.quaternion).normalize();
  const center = () => bounds.getCenter(new THREE.Vector3());
  // the nearest of the four isometric headings to where the camera looks now, so a switch never spins
  function isoDir(d = rig.dir()) {
    let best = null;
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const w = worldDir(new THREE.Vector3(x, 1, z)), k = w.x * d.x + w.z * d.z; if (!best || k > best.k) best = { w, k }; }
    return best.w;
  }
  // a tall screen turns the drawing until its long side runs up the page, still off square so every wall shows two faces
  function tallDir(cost = dir => frameAll(dir).span, turns = [-27, 0, 27], from = rig.dir()) {
    const iso = isoDir(from), a0 = Math.atan2(iso.x, iso.z), flat = Math.hypot(iso.x, iso.z); let best = null;
    for (const deg of turns) { const a = a0 + deg * Math.PI / 180, dir = new THREE.Vector3(Math.sin(a) * flat, iso.y, Math.cos(a) * flat), n = cost(dir); if (!best || n < best.n) best = { dir, n }; }
    return best.dir;
  }
  const along = w => tallDir(dir => Math.abs(w.x * dir.z - w.z * dir.x)); // the one in which `w` runs most nearly up the page
  // down among the people: the platform the guest is on, else with the most of them (of the line stopping at `stop`, if given), as the map's lens shows it
  function goInside(stop = null, gait) {
    const all = nav.rooms.filter(r => r.kind === 'platform' && !r.mate), own = all.filter(r => stop && spec.lines[r.line]?.stop === stop), on = new Set((own.length ? own : all).map(r => r.id));
    const roomOf = o => o.children[0].userData.room, folk = cx.npcs.filter(o => o.visible && on.has(roomOf(o))), near = o => folk.filter(p => p.position.distanceTo(o.position) < 40).length;
    const best = guest && nav.byId.get(guest.room).kind === 'platform' ? guest.g : folk.map(o => [near(o), o]).sort((a, b) => b[0] - a[0])[0]?.[1], r = nav.byId.get(best && roomOf(best)) || all.find(x => on.has(x.id)); if (!r) { setView('axon'); return; }
    const phone = innerWidth < innerHeight, span = phone ? 90 : 110, [a, b, c, d] = r.rect; // ft across a phone, or up a wide screen
    const keep = (p, lo, hi) => (hi - lo < span ? (lo + hi) / 2 : THREE.MathUtils.clamp(p, lo + span / 2, hi - span / 2)), long = c - a > d - b;
    const [bu, bv] = best ? uv(best.position) : [0, 0], u = long && best ? keep(bu, a, c) : (a + c) / 2, v = !long && best ? keep(bv, b, d) : (b + d) / 2;
    setView('axon', { target: toWorldRaw(u, v, r.z + 4), span, dir: phone ? along(toWorldRaw(c, d, 0).sub(toWorldRaw(long ? a : c, long ? d : b, 0))) : isoDir(), gait });
  }
  // straight down, keeping the current heading
  function planDir() { const d = rig.dir(), h = Math.hypot(d.x, d.z) || 1; return new THREE.Vector3(d.x / h * 0.002, 1, d.z / h * 0.002); }
  // the whole station in the part of the screen the controls leave free: where to look, and how wide
  function frameAll(dir) {
    const W = innerWidth, H = innerHeight, phone = PHONE.matches, [l, r, t, b] = phone ? [12, 12, 120, 90] : [270, 70, 70, 60];
    const d = dir.clone().normalize(), right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), d).normalize(), up = new THREE.Vector3().crossVectors(d, right);
    const x = [Infinity, -Infinity], y = [Infinity, -Infinity], add = (a, v) => { a[0] = Math.min(a[0], v); a[1] = Math.max(a[1], v); };
    const near = phone && !raised; // the city is wide round a big hub: a phone shows the platforms you are at
    for (const q of places) if (!near || q.S === stations[0] && q.r.kind === 'platform') for (const [i, j] of [[0, 1], [2, 1], [0, 3], [2, 3]]) { const p = spot(q, q.r.rect[i], q.r.rect[j], q.r.z ?? 0); add(x, p.dot(right)); add(y, p.dot(up)); }
    if (!near) for (const o of signs) { const p = root.localToWorld(o.position.clone()); add(x, p.dot(right)); add(y, p.dot(up)); }
    const ft = Math.max((x[1] - x[0]) / (W - l - r), (y[1] - y[0]) / (H - t - b)) * 1.1; // ft per px, with a little air
    const c = center(), px = (x[0] + x[1]) / 2 - (l - r) / 2 * ft, py = (y[0] + y[1]) / 2 - (b - t) / 2 * ft;
    return { target: c.addScaledVector(right, px - c.dot(right)).addScaledVector(up, py - c.dot(up)), span: ft * H * (W < H ? W / H : 1) * (!phone ? 1 : raised ? 1.1 : 0.78) }; // a phone opens closer in: the ends run off the page. Over the street, all of it with the blocks round it
  }
  const planZ = planCutOf(nav.rooms);
  let planCut = false; // Plan's own cut, cleared when you leave Plan
  const ACT = rig.cc.constructor.ACTION;
  // the side a phone shows the station and its levels from: the first one, until you turn the drawing yourself
  let home = null, laid = null; // laid: how the last level was turned to fit
  function side() { const d = rig.dir(); if (laid && view === 'axon' && !rig.flying && d.angleTo(laid) > 0.1) home = d.clone(); laid = null; return home ??= tallDir().clone(); }
  let seenFrom = null; // where Axon was last looked at from: you come back to that side of it
  function setView(name, opt = {}) {
    rig.square = null;
    const from = view; if (from === 'axon') seenFrom = rig.dir().clone();
    view = name;
    // keep your place between Axon, Plan and Walk when zoomed in; Fit (opt.reset) frames the whole complex
    let here = !opt.reset && from !== 'section' && from !== 'walk' && rig.span() < 1200 ? { target: rig.target(), span: rig.span() } : null;
    rig.cc.maxPolarAngle = name === 'section' ? Math.PI / 2 : Math.PI / 2 - 0.05;
    // Section looks square-on at the cut: no turning or tilting by any input
    rig.cc.mouseButtons.right = name === 'section' ? ACT.NONE : ACT.ROTATE;
    rig.cc.touches.three = name === 'section' ? ACT.NONE : ACT.TOUCH_ROTATE;
    if (name !== 'walk') { follow = false; stop(); }
    if (name !== 'plan' && planCut) { planCut = false; if (!manualCut) cutZ = null; }
    if (from === 'axon' && name !== 'axon' && autoCut) { cutZ = cutGoal; if (cutGoal === null) { autoCut = false; focusId = null; } } // a cut still on its way down is where it was going
    // a level is kept from one drawing to the next: Walk starts on the one you opened, and what you see after a walk is where you got to
    let open = cutZ !== null && !planCut && levels.find(l => l.z <= cutZ - 2); const up = l => l && !l.street && l.rooms.length;
    if (name === 'walk' && from !== 'walk' && up(open) && Math.abs(me.state.z - open.z) > 6) { const [u, v] = spotOn(open.rooms, ...lookingAt()), r = open.rooms.find(q => u >= q.rect[0] && u <= q.rect[2] && v >= q.rect[1] && v <= q.rect[3]) || open.rooms[0]; land(onFloor(nav, { u, v, room: r.id })); }
    const back = PHONE.matches && !opt.reset && !opt.target && (from === 'section' || from === 'walk') && name !== 'walk' && name !== 'section'; // a phone comes back to a level as if you had pressed it
    if (back && from === 'section' && up(open)) here = closeUp(open, uv(root.worldToLocal(rig.target())));
    if (from === 'walk' && name !== 'walk' && !opt.reset && !opt.target) {
      const l = levels.reduce((a, b) => (Math.abs(b.z - me.state.z) < Math.abs(a.z - me.state.z) ? b : a));
      if (up(l)) { cutZ = l.z + 6; manualCut = true; here = back ? closeUp(l, [me.state.u, me.state.v]) : { target: toWorld(me.state.u, me.state.v, me.state.z + 4), span: 300 }; }
    }
    if (name === 'section') {
      if (opt.axis) sec.axis = opt.axis;
      if (opt.at !== undefined) sec.at = opt.at;
      if (PHONE.matches && from !== 'section' && !up(open) && (open = mainLevel(levels, VIEW.sections[0], spec.frame.bend))) { cutZ = open.z + 6; manualCut = true; focusId = null; } // no level chosen: a phone starts on the platforms
      if (opt.at === undefined) { // pressed: the station's own cut; a level chosen in Section keeps the way you turned it
        const held = from === 'section' && !opt.reset, cut = cutFor(up(open) ? open : null, held ? sec : VIEW.sections[0], spec.frame.bend, held);
        sec.axis = cut.axis; sec.at = cut.at; opt.focus ??= cut.focus;
      }
      buildSec();
      const F = VIEW.section_focus || {}, mid = opt.focus ?? F[sec.axis] ?? (sec.axis === 'v' ? (bu0 + bu1) / 2 : (bv0 + bv1) / 2), f = section.frame(mid), wide = innerWidth / innerHeight;
      // it opens close, on the box the cut runs through: all of its width, or its height where it runs on past the screen
      const box = f && (f.all || f.w < LONG), side = !PHONE.matches ? PANEL : 0, span = f?.all ? Math.max(f.h * 1.4 * Math.min(1, wide), f.w * 1.25 / Math.max(wide, 1) * innerWidth / (innerWidth - side)) : f ? Math.max(f.h * 1.7, box ? Math.min(f.w * 1.35 / wide * innerWidth / (innerWidth - side), f.h * (wide < 1 ? TALL : Infinity)) : 0) : VIEW.spans.section * Math.min(1, wide);
      const x = box ? f.x - (side / 2 || (f.all ? 22 : 0) * Math.max(1, innerHeight / innerWidth)) * span / innerHeight : mid, fz = f ? f.z : F.z ?? VIEW.overview.z; // clear of the panel of levels on the left
      const own = PHONE.matches && !opt.span && section.on(opt.focus ?? mid); // on a phone, close on the room of the level you are on
      const p = root.localToWorld(cx.V(...(sec.axis === 'v' ? [own?.x ?? x, sec.at] : [sec.at, own?.x ?? x]), own?.z ?? fz)); // a cut is a flat plane, whatever the track does
      rig.view(p, rig.square = worldDir(section.viewDir), opt.span || own?.span || span); // whatever interrupts it, the camera ends square to the cut
    } else {
      dropSec();
      if (name === 'plan') {
        if (cutZ === null) { cutZ = planZ; planCut = true; }
        const dir = from === 'section' ? worldDir(new THREE.Vector3(0, 1, 0.002)) : planDir(), all = opt.target || here ? null : frameAll(dir);
        rig.view(opt.target || here?.target || all.target, dir, opt.span || here?.span || all?.span || VIEW.spans.plan);
      } else if (name === 'axon') {
        if (opt.stay) { applyClip(); return; } // the camera is where you brought it
        const goal = opt.target && (opt.span || 1e9) < AUTO_IN && !manualCut && roomAt(opt.target);
        if (goal) { focusId = goal.id; cutGoal = Math.min(TOP - 1, openFor(goal)); autoCut = true; }
        const dir = opt.dir || back && here && seenFrom || here?.dir || (innerWidth < innerHeight && !opt.target && (!here || back) ? tallDir() : isoDir()), all = opt.target || here ? null : frameAll(dir); home ??= dir; laid = null;
        rig.view(opt.target || here?.target || all.target, dir, opt.span || here?.span || all?.span || VIEW.spans.axon, true, opt.gait);
      } else if (name === 'walk') {
        cutZ = null; follow = true; started = true;
        rig.view(toWorld(me.state.u, me.state.v, me.state.z + 4), isoDir(), VIEW.spans.walk * (innerWidth < innerHeight ? 0.6 : 1)); // a tall screen counts its feet across
      }
    }
    applyClip();
  }
  function setLevel(z) { manualCut = true; planCut = false; autoCut = false; focusId = null; pinned = null; cutZ = z === null ? null : z + 6; if (view === 'section') setView('axon'); else applyClip(); }
  // the cut turned a quarter where you look: along the tracks, or across them
  function turnCut() { const t = root.worldToLocal(rig.target()), was = sec.at; setView('section', sec.axis === 'v' ? { axis: 'u', at: t.x, focus: was } : { axis: 'v', at: -t.z, focus: was }); }

  // cut at any height (ft, negative = below street); at the top of the drawing nothing is cut. Axon, Plan and Walk cut
  // in place; Section already is a cut (a vertical one), so a height cut takes you to the Axon at that height
  function setCut(z) { manualCut = true; planCut = false; autoCut = false; focusId = null; pinned = null; cutZ = z > TOP - 1 ? null : z; if (view === 'section') setView('axon'); else applyClip(); }
  const midOf = middleOf;
  const SPECK = 0.35, ROOM = 2; // floors under this share of the screen are specks; shown, the screen is this many times the floor
  // go to a level: the drawing opens there and frames it; walking, you take the stairs in one step; in Section you look at
  // that depth
  const meets = r => slice(ringOf(r), sec.axis, sec.at).length > 0; // Section's cut runs through it
  function goLevel(l, at = lookingAt()) {
    if (view === 'walk') { const r = l.street ? nav.byId.get(DOOR.room) : l.rooms[0], [u, v] = l.street ? [DOOR.u, DOOR.v] : midOf(r); teleportTo({ u, v, room: r.id }); return; }
    if (view === 'section') { cutZ = l.street ? null : l.z + 6; manualCut = true; planCut = false; focusId = null; markSec(); if (l.rooms.length && (PHONE.matches || !l.rooms.some(r => meets(r)))) { setView('section'); return; } const t = root.worldToLocal(rig.target()); t.y = l.z + 6; rig.view(root.localToWorld(t), worldDir(section.viewDir), Math.min(rig.span(), 220)); return; }
    setLevel(l.street ? null : l.z);
    if (l.street) { const dir = PHONE.matches && view === 'axon' ? tallDir(undefined, undefined, side()) : rig.dir(), all = frameAll(dir); if (view === 'axon') laid = dir; rig.view(all.target, dir, all.span); return; } // on a phone, where levels turn to fit, always from one side
    if (PHONE.matches) { comeTo(l, at); return; }
    const box = new THREE.Box3(); for (const p of floorsOf(l)) box.expandByPoint(p).expandByPoint(p.setY(p.y + 10));
    rig.fit(box, true, 0.12);
  }
  // a phone is too narrow for a whole level: it comes in on the platform or hall nearest to where you look, as wide as you can read
  const INSIDE = [60, 135], ALONG = 105; // ft across a phone, the least and the most for a hall; for a platform, longer than any screen
  const sizeOf = (r, z, dir) => { // ft of page a floor takes across and up, seen from `dir`
    const right = new THREE.Vector3().crossVectors(camera.up, dir).normalize(), up = new THREE.Vector3().crossVectors(dir, right).normalize(), at = ringOf(r).map(p => toWorldRaw(...p, z));
    return [right, up].map(n => { const x = at.map(p => p.dot(n)); return Math.max(...x) - Math.min(...x); });
  };
  const TURN = 1.25; // a floor is turned only where that makes it this many times taller for its width
  function closeUp(l, at) {
    const own = l.rooms.filter(r => r.kind === 'platform'), rooms = own.length ? own : l.rooms;
    const [u, v] = spotOn(rooms, ...at, INSIDE[1] / 2), r = rooms.find(q => u >= q.rect[0] && u <= q.rect[2] && v >= q.rect[1] && v <= q.rect[3]) || rooms[0];
    const from = side(), iso = isoDir(from), dir = tallDir(d => { const [w, h] = sizeOf(r, l.z, d); return w / h / (d.distanceTo(iso) < 0.01 ? TURN : 1); }, [-63, -27, 0, 27, 63], from), [w, h] = sizeOf(r, l.z, dir); // a long floor turns to run up the page
    return { r, target: toWorldRaw(u, v, l.z + 4), dir, span: own.length ? ALONG : THREE.MathUtils.clamp(Math.max(w, h * innerWidth / (innerHeight * 0.7)) * 1.08, ...INSIDE) };
  }
  // a hall is always shown at its largest room, the one the level is named for; a platform where you are along it
  function comeTo(l, at = lookingAt()) {
    const f = closeUp(l, l.lines.length ? at : midOf(l.rooms.reduce((a, b) => (areaOf(b) > areaOf(a) ? b : a)))); bound = f.target; if (view === 'axon') laid = f.dir;
    const tag = cx.labels.find(o => o.userData.part?.id === f.r.id); if (tag) tag.position.copy(root.worldToLocal(bound.clone())).y += 3; // its name comes with you
    rig.view(bound, view === 'plan' ? planDir() : f.dir, f.span);
  }
  const lookingAt = () => uv(root.worldToLocal(rig.over(root.position.y + (cutZ === null ? VIEW.overview.z : cutZ - 6)))); // [u, v] in the middle of the screen, on the floor that is open
  // points across a level's floors, bends and all
  const floorsOf = l => l.rooms.flatMap(({ rect: [a, b, c, d] }) => [0, 1, 2, 3, 4, 5, 6, 7, 8].flatMap(i => [0, 0.5, 1].map(j => toWorldRaw(...(c - a > d - b ? [a + (c - a) * i / 8, b + (d - b) * j] : [a + (c - a) * j, b + (d - b) * i / 8]), l.z))));
  // a slide opens a level where you are. With none of its floors in view, the drawing slides to the nearest; let go (`settled`)
  // on floors so small that they leave the page empty, and the drawing comes in on the nearest
  let bound = null; // where such a slide is taking the camera
  function bringIn(l, settled = false) {
    if (!l.rooms.length) return;
    const c = rig.flying && bound || rig.target(), d = rig.dir(), right = new THREE.Vector3().crossVectors(camera.up, d).normalize(), up = new THREE.Vector3().crossVectors(d, right), span = rig.heading(), h = span / 2, w = h * innerWidth / innerHeight, wide = r => Math.max(r.rect[2] - r.rect[0], r.rect[3] - r.rect[1]);
    const at = floorsOf(l).map(p => p.sub(c)).map(p => [p.dot(right) / w, p.dot(up) / h]);
    const speck = settled && Math.max(...l.rooms.map(wide)) < SPECK * 2 * Math.min(w, h);
    if (!speck && at.some(([x, y]) => x > -0.55 && x < 0.8 && Math.abs(y) < 0.7)) return;
    const [u, v] = spotOn(l.rooms, ...lookingAt()), r = l.rooms.find(q => u >= q.rect[0] && u <= q.rect[2] && v >= q.rect[1] && v <= q.rect[3]);
    bound = toWorldRaw(...(speck ? midOf(r) : [u, v]), l.z + 4); rig.view(bound, d, speck ? Math.max(wide(r), 40) * ROOM * Math.max(1, innerHeight / innerWidth) : span);
  }
  // go to a place on the plan: the level you are on if it has a room there, else the platform under it
  function goTo(u, v) {
    const hit = r => u >= r.rect[0] - 6 && u <= r.rect[2] + 6 && v >= r.rect[1] - 6 && v <= r.rect[3] + 6, on = walkable.filter(hit);
    const r = on.find(x => cutZ !== null && Math.abs(x.z + 6 - cutZ) < 6) || on.find(x => x.kind === 'platform') || on[0];
    if (view === 'walk') { if (r) teleportTo(onFloor(nav, { u, v, room: r.id })); return; }
    rig.view(toWorldRaw(u, v, r?.z ?? rootY()), rig.dir(), r ? Math.min(rig.span(), 420) : rig.span());
  }
  const rootY = () => root.worldToLocal(rig.target()).y;
  // arrive on a stop's platform, as if you came in on its train
  function arrive(stop) {
    const key = Object.keys(spec.lines).find(k => spec.lines[k].stop === stop), r = nav.rooms.find(x => x.kind === 'platform' && x.line === key);
    if (r) setView('axon', { target: toWorldRaw(...midOf(r), r.z + 4), span: 300 });
    if (r && PHONE.matches) goLevel(levels.find(l => l.rooms.includes(r)), midOf(r));
  }
  let near = null; // where you really are, [u, v] (ui/near.js)
  function dispose() {
    live.stop(); unspare(); dropSec(); waves.dispose(); highlight?.(null); scene.remove(root);
    const mine = new Set(); root.traverse(o => mine.add(o));
    root.traverse(o => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.isCSS2DObject) o.element.remove(); });
    for (let i = PARTS.length - 1; i >= 0; i--) if (mine.has(PARTS[i].group)) PARTS.splice(i, 1);
    forget(mine);
  }
  const deepest = Math.floor(Math.min(...specs.map(x => x.view.zRange[0])) - 2);
  // label collision: keep the most important label where two overlap
  const tmpV = new THREE.Vector3(), tmpP = new THREE.Plane(), tmpM = new THREE.Matrix4();
  let panels = [], panelsAt = -1e9;
  function declutter() {
    const W = innerWidth, H = innerHeight, boxes = [];
    // fixed UI panels count as occupied, so labels never hide under them
    const now = performance.now();
    if (now - panelsAt > 250) {
      panelsAt = now;
      panels = [...document.querySelectorAll('#top>*,#tools>*,#views,#secbar,#slice,#hud>*,#place,#compass,#detail,#navc,#cut,#cut .flag,#hint')]
        .map(el => el.getBoundingClientRect()).filter(b => b.width).map(b => [b.left, b.top, b.right, b.bottom]);
    }
    boxes.push(...panels);
    const order = [exitPin, ...cx.labels, ...signs, ...(section ? section.labels.filter(o => o.element.className !== 'tick') : [])].filter(o => o.visible).sort((a, b) => (b === exitPin) - (a === exitPin) || (b.element.className === 'lab here') - (a.element.className === 'lab here') || (b.userData.scale === 'complex') - (a.userData.scale === 'complex'));
    for (const o of order) {
      o.getWorldPosition(tmpV).project(camera);
      const x = (tmpV.x + 1) / 2 * W, y = (1 - tmpV.y) / 2 * H;
      // measure once laid out (a label hidden at load measures 0); until then assume a typical size
      if (!o.userData.w && o.element.offsetWidth) { o.userData.w = o.element.offsetWidth; o.userData.h = o.element.offsetHeight; }
      const w = o.userData.w || 120, h = o.userData.h || 30;
      const L = x - w * o.center.x, U = y - h * o.center.y, r = [L, U, L + w, U + h];
      const cutOff = PHONE.matches && o !== exitPin && (r[0] < 0 || r[2] > W); // half a name at a phone's edge says nothing
      if (cutOff || boxes.some(b => r[0] < b[2] && b[0] < r[2] && r[1] < b[3] && b[1] < r[3])) { o.visible = false; continue; }
      boxes.push(r);
    }
  }

  // toss trash: a little arc that lands on your floor
  const trash = [];
  function toss() {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.7), new THREE.MeshBasicMaterial({ color: '#f3efe6' }));
    m.position.copy(cx.you.position).add(new THREE.Vector3(0, 4.5, 0));
    const h = me.state.heading; root.add(m);
    trash.push({ m, v: new THREE.Vector3(Math.cos(h) * 12, 9, -Math.sin(h) * 12), floor: me.state.z + 0.35 });
    bubble(cx.you, 'yeet', 900);
  }
  function stepTrash(dt) {
    for (const t of trash) { if (!t.v) continue; t.v.y -= 32 * dt; t.m.position.addScaledVector(t.v, dt); t.m.rotation.x += dt * 8; if (t.m.position.y < t.floor) { t.m.position.y = t.floor; t.v = null; } }
  }
  function yell() {
    bubble(cx.you, 'HEY!!');
    const near = cx.npcs.filter(n => n.position.distanceTo(cx.you.position) < 30);
    for (const n of near) { const d = cx.you.position.clone().sub(n.position); n.rotation.y = Math.atan2(d.x, d.z); }
    if (near.length) bubble(near[0], '…ok?', 1800);
  }

  return {
    spec, nav, root, riders, keeps: cx.keeps, parts: cx.parts, you: cx.you, fog, bounds,
    host, get guest() { return guest; },
    setView, goInside, setLevel, describe, alongAt, select, boxOf, applyClip,
    // how many things in the drawing are known each way: every part, and every fitting with its own card
    kinds() {
      const seen = new Set(), n = {};
      root.traverse(o => { const info = o.userData.info || o.userData.part?.info; if (!info || seen.has(info)) return; seen.add(info); const k = kindOf(o, o.userData.part); n[k] = (n[k] || 0) + 1; });
      return n;
    },
    get view() { return view; }, get overStreet() { return overStreet(); }, get cutZ() { return cutZ; }, sec, setCut, deepest, top: TOP, levels, others, change: onNext, openFor, goLevel, bringIn, goTo, moveSection, turnCut, arrive, dispose,
    lookingAt,
    get focusZ() { return cutZ === null ? null : placeOf.get(focusId)?.r.z ?? null; },
    playerAt: () => [me.state.u, me.state.v], playerZ: () => me.state.z,
    get near() { return near; }, set near(p) { if (!p) { near = null; return; } const l = root.worldToLocal(new THREE.Vector3(p[0], 0, -p[1])); near = uv(l); },
    // what the station panel lists (ui/place.js): the board now, and a way out marked in the drawing
    lines, liveBadge, departures: () => (live.active() ? lines.map(line => ({ line, rows: nextTrains(line) })) : null),
    // what the live sign shows (ui/monitor.js): null while there are no live times
    liveStatus: () => live.status,
    arrivals() { if (!live.active() || !names) return null; const stops = stopsInView(); return soonest(live.board, stops, names, Date.now() / 1000).map(t => ({ ...t, stops: stops.join() })); },
    showExit(e, name) { exitPin.element.textContent = name; exitPin.position.copy(V(e.u, e.v, 4)); exitPin.visible = true; setView('axon', { target: toWorld(e.u, e.v, -8), span: 260 }); },
    hideExit() { exitPin.visible = false; },
    // back to the landing drawing: no cut of yours, auto cut free to follow zoom
    resetCut() { manualCut = false; autoCut = false; planCut = false; pinned = null; focusId = null; cutZ = null; applyClip(); },
    // is any walkable place on screen? (zoomed into the paper between stations, the drawing offers a way back)
    anyOnScreen() {
      camera.updateMatrixWorld();
      return this.boxesOn(camera).some(b => b[2] > -1 && b[0] < 1 && b[3] > -1 && b[1] < 1);
    },
    // where the floors still drawn sit on a camera's screen, in PIECE-long pieces (one box round a long platform would
    // take in the paper on both sides of it): [x0, y0, x1, y1]
    boxesOn(cam) {
      const out = [];
      for (const at of places) {
        const { r, S } = at; if (view !== 'section' && cutZ !== null && r.z >= cutZ) continue;
        if (r.poly && view !== 'section') { // a hall: only where it has floor
          at.pieces ||= piecesOf(r, FLOOR).map(([a, b, c, d]) => [[a, b], [c, b], [c, d], [a, d]].map(p => spot(at, ...p, r.z))); // (found once: this runs at every step of a zoom)
          for (const q of at.pieces) { const e = [Infinity, Infinity, -Infinity, -Infinity]; for (const w of q) { const { x, y } = onScreen.copy(w).project(cam); e[0] = Math.min(e[0], x); e[1] = Math.min(e[1], y); e[2] = Math.max(e[2], x); e[3] = Math.max(e[3], y); } out.push(e); }
          continue;
        }
        let [a, b, c, d] = r.rect;
        if (view === 'section' && S === stations[0] && !spec.frame.bend) { if (sec.axis === 'v') b = Math.max(b, sec.at); else c = Math.min(c, sec.at); if (a >= c || b >= d) continue; } // in front of the cut nothing is drawn
        const nu = Math.ceil((c - a) / PIECE), nv = Math.ceil((d - b) / PIECE), pt = []; // the corners of the pieces
        for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) pt.push(spot(at, a + (c - a) * i / nu, b + (d - b) * j / nv, r.z ?? 0).project(cam));
        for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
          const q = [pt[i * (nv + 1) + j], pt[i * (nv + 1) + j + 1], pt[(i + 1) * (nv + 1) + j], pt[(i + 1) * (nv + 1) + j + 1]], x = q.map(p => p.x), y = q.map(p => p.y);
          out.push([Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]);
        }
      }
      return out;
    },
    axes: camAxes, exits: spec.entrances,
    // ndc of the drawn place nearest the screen centre (platforms first), for zoom buttons
    contentNear() {
      camera.updateMatrixWorld(); let best = null;
      for (const at of places) {
        const { r } = at, p = spot(at, ...middleOf(r), r.z ?? 0).project(camera);
        if (Math.abs(p.x) > 0.9 || Math.abs(p.y) > 0.9) continue;
        const d = Math.hypot(p.x, p.y) * (r.kind === 'platform' ? 1 : 1.3);
        if (!best || d < best.d) best = { d, x: p.x, y: p.y };
      }
      return best && best.d > 0.12 ? best : null;
    },
    floorAt, teleportTo,
    walkHere(room) { const r = nav.byId.get(room.id), [u, v] = midOf(r); teleportTo({ u, v, room: r.id }); },
    // a wave where you clicked, in any drawing
    wave(spot) { waves.send(spot.at, { on: floorOf(spot.room) }); },
    sectionAt(room, axis = cutFor({ rooms: [room] }, VIEW.sections[0], spec.frame.bend).axis) { const p = V(...middleOf(room), 0); setView('section', { axis, at: axis === 'v' ? -p.z : p.x, focus: axis === 'v' ? p.x : -p.z }); },
    overview: { target: toWorld(VIEW.overview.u, VIEW.overview.v, VIEW.overview.z), dir: ISO.clone().applyQuaternion(root.quaternion).normalize(), span: VIEW.overview.span },
    whole: () => frameAll(rig.dir()), // the whole station, from the side you are looking from
    sections: VIEW.sections,
    playerWorld: () => toWorld(me.state.u, me.state.v, me.state.z + 4),
    set onStart(fn) { onStart = fn; },
    get started() { return started; },
    stopFollow() { follow = false; },
    follow: () => { follow = true; },
    tick, frame: (dt, a, sp, truth, lab) => { frame(dt, a, sp, truth, lab); stepTrash(dt); },
    click, pickables, shoulderCheck, toss, yell,
    debugState: () => ({ u: Math.round(me.state.u), v: Math.round(me.state.v), z: me.state.z, room: me.state.room }),
    teleport(u, v, room) { stop(); land({ u, v, room }); started = true; follow = true; },
    resetFog() { fog.reset(); fog.visit('street'); fog.visit(me.state.room); },
  };
}
