// Walkable station complex: spec → drawing + nav, player, camera follow, cutaways, fog, HUD, mock presence.
import * as THREE from 'three';
import { T } from './theme.js';
import { esc } from './core/html.js';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { buildNav } from './nav/navmesh.js';
import { createMover } from './nav/move.js';
import { findPath, steer } from './nav/path.js';
import { createFog } from './nav/fog.js';
import { screenToFrame } from './core/input.js';
import { validateSpec, normalizeSpec } from './data/spec.js';
import { buildComplex, stepTrain, person, Part } from './station/build.js';
import { createLive } from './live/feed.js';
import { buildSection, ACCENT } from './station/section.js';
import { lookFor, TRUE_FT } from './people/sprites.js';
import { ISO, SEAT } from './kit/geom.js';
import { wash, kindOf } from './render/wash.js';
import { levelShort, levelLong, levelSpan, levelTick } from './data/level.js';

const $ = id => document.getElementById(id);
const CUT = new THREE.Color(T.cut);
const OUCH = ['oof!', 'watch it!', 'hey!', 'excuse YOU', 'ow', 'rude.'];

export async function createComplex(url, { scene, camera, rig, renderer, input, bubble, highlight, noLive = false }) {
  const spec = normalizeSpec(await fetch(url).then(r => r.json()));
  const errs = validateSpec(spec);
  if (errs.length) console.warn('spec problems', errs);
  const nav = buildNav(spec);
  const cx = buildComplex(spec, nav);
  const root = cx.root;
  root.position.set(spec.frame.origin[0], 0, -spec.frame.origin[1]);
  root.rotation.y = -spec.frame.bearing_deg * Math.PI / 180;
  scene.add(root);
  root.updateMatrixWorld(true);

  const V = cx.V;
  // live trains: MTA real-time arrivals at every stop drawn here (src/live/feed.js); the simulation runs until
  // the first poll lands, and again whenever the feed goes quiet
  const lines = Object.values(spec.lines).filter(l => l.stop);
  const live = createLive(lines.map(l => l.stop), lines.flatMap(l => l.routes), { onChange: liveBadge });
  let names = null;
  fetch('./data/system.json').then(r => r.json()).then(d => { names = new Map(d.stations.map(s2 => [s2.id, s2.name])); }).catch(() => {});
  if (!noLive) live.start();
  function liveBadge() {
    const el = document.getElementById('live'); if (!el) return;
    el.hidden = live.status === 'connecting';
    el.className = `panel ${live.status}`;
    el.innerHTML = live.status === 'live' ? '<i></i> Live trains <span>MTA real-time</span>' : '<i></i> Simulated trains <span>live feed unavailable</span>';
    el.title = live.status === 'live' ? `Trains arrive and leave on the MTA's real-time predictions, polled every 30 s.${live.error ? ` (${live.error})` : ''}` : `Couldn't reach the MTA real-time feed${live.error ? `: ${live.error}` : ''}. Trains run on a simulated timetable.`;
  }
  for (const t of cx.parts.trains) {
    const { axis } = t.train.t, r0 = t.train.t.range[0] - t.train.T[0], r1 = t.train.t.range[1] + t.train.T[1]; // the box and its tunnels
    const planes = (axis === 'v' ? [new THREE.Plane(new THREE.Vector3(0, 0, -1), -r0), new THREE.Plane(new THREE.Vector3(0, 0, 1), r1)]
      : [new THREE.Plane(new THREE.Vector3(1, 0, 0), -r0), new THREE.Plane(new THREE.Vector3(-1, 0, 0), r1)]).map(pl => pl.applyMatrix4(root.matrixWorld));
    t.group.traverse(o => { o.userData.planes = planes; });
  }
  // the level cut, per material: structure is sliced at the cut; a fitting `clipLift` ft tall is sliced at cut + clipLift,
  // so a railing, gate or person on a floor below the cut shows whole and one above it is gone (no floating stubs)
  const cuts = new Map();
  const cutAt = lift => { if (!cuts.has(lift)) cuts.set(lift, new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6)); return cuts.get(lift); };
  const sets = new Map(); // one array per (own planes, lift): the outline pass keys its id materials on it
  root.traverse(o => {
    const own = o.userData.planes || [], lift = o.userData.clipLift || 0, key = `${own.map(p => p.uuid ?? (p.uuid = THREE.MathUtils.generateUUID())).join()}|${lift}`;
    if (!sets.has(key)) sets.set(key, [...own, cutAt(lift)]);
    for (const m of [o.material, o.userData.occluder].flat()) if (m) m.clippingPlanes = sets.get(key);
  });
  // poché: wherever a cut opens a solid, you look at its inside faces; each solid carries a twin that draws only those,
  // flat white, clipped like it and offset like its faces, so everything cut reads as one even white fill edged in ink
  const solids = [];
  root.traverse(o => { if (o.isMesh && !o.isLineSegments2 && !o.isSprite && !o.userData.poche) solids.push(o); });
  for (const o of solids) {
    const mat = new THREE.MeshBasicMaterial({ color: T.cut, side: THREE.BackSide, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, clippingPlanes: [].concat(o.material)[0].clippingPlanes });
    const twin = o.isInstancedMesh ? Object.assign(new THREE.InstancedMesh(o.geometry, mat, o.count), { instanceMatrix: o.instanceMatrix }) : new THREE.Mesh(o.geometry, mat);
    Object.assign(twin.userData, { poche: true, cls: o.userData.cls, alpha: o.userData.alpha }); twin.raycast = () => {}; twin.frustumCulled = o.frustumCulled;
    o.add(twin);
  }
  const toWorld = (u, v, z) => root.localToWorld(V(u, v, z));
  const VIEW = spec.view, START = VIEW.start;
  // the top of the drawing: the street for a subway, the canopy of an elevated line; an uncut view starts here
  const TOP = Math.max(0, Math.ceil(VIEW.zRange[1]));
  const me = createMover(nav, START);
  const prev = { u: me.state.u, v: me.state.v, z: me.state.z };
  const fog = createFog(nav, window.localStorage, `nyt-fog:${spec.id}`);
  fog.visit('street');
  let path = null, follow = false, started = false;
  let view = 'axon', cutZ = null, section = null;
  // auto cut: zoomed in on the axon with no cut of your own, the drawing cuts just above the level at the centre
  // of the screen, so you look into the station instead of at the street or the roof of the level above
  let manualCut = false, autoCut = false, focusId = null;
  const AUTO_IN = 320, AUTO_OUT = 420, ray = new THREE.Raycaster(), invRoot = new THREE.Matrix4();
  const walkable = nav.rooms.filter(r => !r.ramp && r.kind !== 'street');
  const boxOfPlat = r => (spec.shells.find(s => s.line === r.line && r.z > s.floor && r.z < s.ceil && r.rect[0] >= s.rect[0] - 0.1 && r.rect[2] <= s.rect[2] + 0.1) || r).rect;
  function focusRoom() {
    camera.updateMatrixWorld(); ray.setFromCamera({ x: 0, y: 0 }, camera);
    ray.ray.applyMatrix4(invRoot.copy(root.matrixWorld).invert());
    const o = ray.ray.origin, d = ray.ray.direction; let best = null;
    for (const r of walkable) {
      const t = (r.z - o.y) / d.y; if (!(t > 0)) continue;
      // a platform counts across its whole station box (platform and tracks)
      const u = o.x + d.x * t, v = -(o.z + d.z * t), m = 8, R = r.kind === 'platform' ? boxOfPlat(r) : r.rect;
      if (u < R[0] - m || u > R[2] + m || v < R[1] - m || v > R[3] + m) continue;
      const score = (r.kind === 'platform' ? 100 : 0) + r.z; // stations first, then the level you meet first
      if (!best || score > best.score) best = { r, score };
    }
    return best?.r || null;
  }
  // a picked station pins the cut to its level until you pick nothing; the cut glides rather than jumps
  let pinned = null, cutGoal = null;
  function levelRoomOf(part) {
    if (!part) return null;
    const r = nav.byId.get(part.id);
    if (r) return r.ramp ? null : r.kind === 'street' ? null : r;
    const ids = part.rooms || (part.train && [...cx.parts.shells.values()].find(s => s.id.startsWith(part.train.t.line))?.rooms) || [];
    return ids.map(id => nav.byId.get(id)).find(x => x.kind === 'platform') || null;
  }
  // the level at a world point (a fly-to target): the cut can head there once, instead of chasing whatever passes
  // under the screen centre mid-flight
  function roomAt(p) {
    const l = root.worldToLocal(p.clone()), u = l.x, v = -l.z, z = l.y;
    let best = null;
    for (const r of walkable) {
      const R = r.kind === 'platform' ? boxOfPlat(r) : r.rect;
      if (u < R[0] || u > R[2] || v < R[1] || v > R[3] || Math.abs(r.z - z) > 8) continue;
      const d = Math.abs(r.z - z) - (r.kind === 'platform' ? 2 : 0);
      if (!best || d < best.d) best = { r, d };
    }
    return best?.r || null;
  }
  function autoCutStep(sp, dt) {
    if (view !== 'axon' || manualCut) return;
    // mid-flight the cut keeps heading for the flight's goal; it picks a new level once the camera settles
    const r = rig.flying ? null : sp < AUTO_IN ? pinned || focusRoom() : null; // a click at the overview selects; it doesn't strip the drawing
    if (r) { focusId = r.id; cutGoal = Math.min(TOP - 1, r.z + 11); autoCut = true; }
    else if (autoCut && sp > AUTO_OUT && !rig.flying) cutGoal = null;
    if (!autoCut) return;
    const goal = cutGoal ?? 0, cur = cutZ ?? 0;
    let next = cur + (goal - cur) * (1 - Math.exp(-dt * 7));
    if (Math.abs(goal - next) < 0.05) next = goal;
    if (cutGoal === null && next > TOP - 0.5) { cutZ = null; autoCut = false; focusId = null; applyClip(); return; }
    if (next !== cutZ) { cutZ = Math.min(TOP - 0.01, next); applyClip(); }
  }
  const sec = { axis: VIEW.sections[0].axis, at: VIEW.sections[0].at };
  const bounds = new THREE.Box3(), [bu0, bv0, bu1, bv1] = spec.bounds;
  bounds.expandByPoint(toWorldRaw(bu0, bv0, VIEW.zRange[0] - 2)); bounds.expandByPoint(toWorldRaw(bu1, bv1, Math.max(0, VIEW.zRange[1])));
  function toWorldRaw(u, v, z) { return root.localToWorld(V(u, v, z)); }

  // ghosts (mock presence)
  const { createPresence } = await import('./net/presence.js');
  const presence = createPresence(nav);
  const ghostPart = new Part('ghosts', { t: 'Another explorer', cls: 'artistic', s: 'Anonymous presence (simulated in this prototype). Nobody is identifiable.', refs: [] });
  const ghosts = presence.peers.map((p, i) => {
    const g = person(ghostPart, 0, 0, 0, { look: { ...lookFor(i * 3), top: p.look } });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.6, 24), new THREE.MeshBasicMaterial({ color: p.look, transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.08; g.add(ring);
    return g;
  });
  ghostPart.finish(); root.add(ghostPart.group);
  presence.on('emote', e => { const i = presence.peers.findIndex(p => p.id === e.from); if (i >= 0 && ghosts[i].visible) bubble(ghosts[i], e.text); });

  // ----- simulation (fixed 60 Hz) -----
  function camAxes() {
    // screen right/up projected onto the complex floor, in (u, v)
    const inv = new THREE.Quaternion().copy(root.quaternion).invert();
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).applyQuaternion(inv);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).applyQuaternion(inv);
    const r = [right.x, -right.z], u = [fwd.x, -fwd.z];
    const nr = Math.hypot(...r) || 1, nu = Math.hypot(...u) || 1;
    return { right: [r[0] / nr, r[1] / nr], up: [u[0] / nu, u[1] / nu] };
  }
  let lastRoom = me.state.room;
  function tick(dt) {
    Object.assign(prev, { u: me.state.u, v: me.state.v, z: me.state.z });
    const k = view === 'walk' ? input.intent() : { x: 0, y: 0 };
    let intent;
    if (k.x || k.y) {
      path = null;
      const { right, up } = camAxes();
      intent = { ...screenToFrame(k, right, up), run: k.run };
      if (!started) { started = true; follow = true; onStart(); }
      follow = true;
    } else if (path) intent = { ...steer(path, me.state), run: false };
    else intent = { u: 0, v: 0 };
    me.tick(intent, dt);
    if (path && !path.length) path = null;
    presence.tick(dt);
    if (me.state.room !== lastRoom) {
      lastRoom = me.state.room;
      if (fog.visit(lastRoom)) toast(`Discovered: ${nav.byId.get(lastRoom).name}`);
    }
  }

  // ----- per-frame visuals -----
  const target = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  let onStart = () => {};
  function frame(dt, alpha, sp, truth, labelsOn) {
    const s = me.state, u = prev.u + (s.u - prev.u) * alpha, v = prev.v + (s.v - prev.v) * alpha, z = prev.z + (s.z - prev.z) * alpha;
    cx.you.position.copy(V(u, v, z));
    cx.you.rotation.y = s.heading;
    cx.you.position.y += s.moving ? Math.abs(Math.sin(performance.now() / 90)) * 0.3 : 0;
    presence.peers.forEach((p, i) => { const g = ghosts[i]; g.position.copy(V(p.mover.state.u, p.mover.state.v, p.mover.state.z)); g.rotation.y = p.mover.state.heading; });
    for (const t of cx.parts.trains) stepTrain(t, dt, live, names);
    // camera follow (dt-independent smoothing)
    if (follow && !rig.flying) {
      root.localToWorld(target.copy(V(u, v, z + 4)));
      tmp.copy(target).sub(rig.target()).multiplyScalar(1 - Math.exp(-dt * 5));
      rig.moveBy(tmp);
    }
    if (sp > 900) manualCut = false;
    autoCutStep(sp, dt);
    style(sp, truth, z);
    walls();
    labels(sp, labelsOn, z);
    if (section) {
      for (const o of section.labels) o.visible = labelsOn;
      // depth ruler 12px from the screen edge: the screen-left ray met with the cut plane
      const nx = -1 + 24 / innerWidth; camera.updateMatrixWorld();
      const p0 = root.worldToLocal(tmpV.set(nx, 0, -1).unproject(camera)).clone(), p1 = root.worldToLocal(tmpV.set(nx, 0, 1).unproject(camera));
      const x = sec.axis === 'v' ? THREE.MathUtils.lerp(p0.x, p1.x, (-sec.at - p0.z) / (p1.z - p0.z))
        : -THREE.MathUtils.lerp(p0.z, p1.z, (sec.at - p0.x) / (p1.x - p0.x));
      const [a0, a1] = section.along;
      section.setRuler(THREE.MathUtils.clamp(x, a0 - 40, a1));
    }
    declutter();
    bumps(dt);
    hud(z);
  }

  const levelOf = r => r.z ?? Math.min(r.ramp.z0, r.ramp.z1);
  function style(sp, truth, z) {
    const far = sp > 450 || view !== 'walk';
    // opaque or ghost, never in between (detail rule 6): a ghost is its outline only, dashed
    const fogStyle = st => st === 'unknown' && !far ? 0 : 1;
    // plan reads one level at a time: what lies well below the cut is a dashed ghost
    const deep = lvl => view === 'plan' && cutZ !== null && lvl < cutZ - 20;
    for (const [id, part] of cx.parts.rooms) {
      const r = nav.byId.get(id), st = fog.state(id), above = (!far && levelOf(r) > z + 4) || deep(levelOf(r));
      const f = above ? 0 : fogStyle(st);
      part.setStyle({ fill: f, line: deep(levelOf(r)) ? 0.8 : above ? 0.35 : f ? (st === 'glimpsed' && !far ? 0.6 : 1) : 0.4, dashed: above || (!far && st === 'unknown') || (!!truth && part.info.cls === 'estimated'), truth });
    }
    for (const [, part] of cx.parts.shells) {
      const sts = part.rooms.map(fog.state);
      const st = sts.includes('known') ? 'known' : sts.includes('glimpsed') ? 'glimpsed' : 'unknown';
      const floor = Math.min(...part.rooms.map(id => levelOf(nav.byId.get(id))));
      const above = (!far && floor > z + 4) || deep(floor), f = above ? 0 : fogStyle(st);
      part.setStyle({ fill: f, line: deep(floor) ? 0.8 : above ? 0.3 : f ? 1 : 0.4, dashed: above || (!far && st === 'unknown') || (!!truth && part.info.cls === 'estimated'), truth });
    }
    const under = view === 'walk' ? z < -3 : true; // one street state: a ghost over the station
    cx.parts.lid.setStyle({ fill: under ? 0 : 1, line: under ? 0.3 : 1, dashed: under, truth });
    cx.parts.entrances.setStyle({ fill: under ? 0 : 1, line: under ? 0 : 1, truth }); // markers stand on the street: they go when it does
    for (const t of cx.parts.trains) {
      const shell = [...cx.parts.shells.values()].find(p => p.id.startsWith(t.train.t.line) || p.rooms.some(id => nav.byId.get(id).line === t.train.t.line && Math.abs(levelOf(nav.byId.get(id)) - t.train.t.rail) < 8));
      t.setStyle({ fill: shell ? shell.style.fill : 1, line: shell ? shell.style.line : 1, dashed: false, truth });
    }
    for (const t of cx.parts.tunnels) { const g = deep(t.z); t.setStyle({ fill: g ? 0 : 1, line: g ? 0.8 : 1, dashed: g || !!truth, truth }); }
    ghostPart.setStyle({ fill: 0.8, line: 0.8, truth });
    if (section && section.washed !== truth) {
      section.washed = truth;
      section.group.traverse(o => { if (o.isMesh && !o.isLineSegments2 && !o.userData.poche) for (const mt of [].concat(o.material)) wash(mt, kindOf(o), truth); });
    }
    ghosts.forEach((g, i) => { g.visible = fog.state(presence.peers[i].mover.state.room) !== 'unknown'; });
  }

  // cut walls that face the camera down to sill height, like a plan section
  function walls() {
    const inv = new THREE.Quaternion().copy(root.quaternion).invert();
    const d = rig.dir().applyQuaternion(inv);
    const du = d.x, dv = -d.z;
    for (const w of cx.walls) {
      const { n, H, cap } = w.userData.wall, low = n[0] * du + n[1] * dv > 0;
      w.scale.y = low ? Math.min(1, 3.5 / H) : 1;
      w.material[2].color.copy(low ? CUT : cap); // a wall cut low shows its cut, poché like every other cut
    }
    // art on a wall that's cut low hides with it, instead of floating
    for (const p of cx.panels) { const n = p.userData.wallN; p.visible = !(n[0] * du + n[1] * dv > 0) && p.material.opacity > 0.01; }
  }

  function labels(sp, on, z) {
    for (const o of cx.labels) {
      const sc = o.userData.scale, part = o.userData.part;
      let vis = on && view !== 'section' && (sc === 'complex' ? sp > 220 && sp < 4000 : sc === 'room' ? sp < 220 && part.style.fill > 0.5 : sc === 'street' ? sp < 2000 && (view === 'walk' ? z > -3 : cutZ === null) : true);
      if (vis && cutZ !== null && o.position.y - 7 > cutZ) vis = false;
      if (vis && sc === 'room' && started && part.id === me.state.room) vis = false; // the breadcrumb names it; the tag would cover you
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

  // ----- HUD: breadcrumb, depth strip, minimap -----
  const levels = [...new Set(nav.rooms.filter(r => r.kind === 'platform').map(r => r.z))].sort((a, b) => b - a);
  const lineAt = zz => [...new Set(nav.rooms.filter(r => r.kind === 'platform' && r.z === zz).map(r => r.line))]
    .flatMap(k => { const l = spec.lines[k]; return l.routes.length ? l.routes.map(n => ({ n, color: l.color })) : [{ n: l.name, color: l.color, pill: true }]; });
  // depth strip: drawn once; rows keep true depth on the ruler but spread apart so chips never overlap
  // the strip spans the station's own depth range (deep and elevated stations included)
  const SH = 270, STOP = 10, ZTOP = Math.max(0, VIEW.zRange[1]), ZMIN = Math.min(-40, VIEW.zRange[0] - 4), sy = zz => STOP + ((ZTOP - zz) / (ZTOP - ZMIN)) * (SH - 24);
  const yToZ = y => ZTOP - ((y - STOP) / (SH - 24)) * (ZTOP - ZMIN);
  function drawStrip() {
    let out = `<text x="4" y="${sy(0) + 3.5}" class="t">0</text><line x1="26" x2="128" y1="${sy(0)}" y2="${sy(0)}" stroke="${T.ink}" stroke-width="1.2"/>`;
    let last = -1e9;
    for (const lv of levels) {
      if (lv === 0) continue;
      const y = Math.max(sy(lv), last + 15); last = y;
      out += `<g data-z="${lv}"><line x1="24" x2="128" y1="${sy(lv)}" y2="${sy(lv)}" stroke="${T.rule}"/><path d="M26 ${sy(lv)} L32 ${y}" stroke="${T.rule}" fill="none"/><text x="4" y="${y + 3.5}" class="t">${levelTick(lv)}</text>`;
      let x = 40;
      for (const l of lineAt(lv)) {
        if (l.pill) { const w = 8 + l.n.length * 5.6; out += `<rect x="${x - 6.5}" y="${y - 6.5}" width="${w}" height="13" rx="6.5" fill="${l.color}" stroke="${T.ink}" stroke-width="1"/><text x="${x - 6.5 + w / 2}" y="${y + 3}" text-anchor="middle" class="b">${esc(l.n)}</text>`; x += w + 4; continue; }
        out += `<circle cx="${x}" cy="${y}" r="6.5" fill="${l.color}" stroke="${T.ink}" stroke-width="1"/><text x="${x}" y="${y + 3}" text-anchor="middle" class="b"${'RWNQ'.includes(l.n) ? ` style="fill:${T.ink}"` : ''}>${esc(l.n)}</text>`; x += 15;
      }
      out += '</g>';
    }
    out += `<line id="cut-mark" x1="20" x2="138" stroke="${T.accent}" stroke-width="1.5" stroke-dasharray="4 2" visibility="hidden"/><path id="you-mark" d="M0 0 l8 -5 v10 z" fill="${T.yellow}" stroke="${T.ink}" stroke-width="1"/>`;
    $('strip').innerHTML = out;
  }
  drawStrip();
  let whereKey = '';
  function hud(z) {
    // walking: where you are; otherwise: what the view is looking at
    const walking = view === 'walk', found = fog.count();
    const r = walking ? nav.byId.get(me.state.room) : nav.byId.get(focusId) || null;
    const dz = walking ? z : r ? r.z ?? 0 : cutZ ?? 0;
    const key = `${view}|${r?.id}|${Math.round(dz)}|${found}`;
    if (key !== whereKey) {
      whereKey = key;
      const name = r ? r.name : view === 'section' ? 'Section' : 'Whole complex';
      $('where').innerHTML = `<span class="crumb">${esc(spec.name)} ›</span> <b>${esc(name)}</b> ${Math.abs(dz) < 0.5 ? '' : `<span class="depth">${levelShort(dz)}</span>`}${walking ? ` <span class="disc">${found} of ${nav.rooms.length} places found</span>` : ''}`;
    }
    $('you-mark')?.setAttribute('transform', `translate(130 ${sy(z)})`);
    const cm = $('cut-mark');
    if (cm) { const on = cutZ !== null && view !== 'section'; cm.setAttribute('visibility', on ? 'visible' : 'hidden'); if (on) { cm.setAttribute('y1', sy(cutZ)); cm.setAttribute('y2', sy(cutZ)); } }
    if (view === 'walk') minimap(z);
  }
  // minimap: a crisp plan around you (device-pixel canvas), 700 ft across, rooms outlined, platforms in line colour
  const mm = $('minimap'), g2 = mm.getContext('2d'), MW = 220, MH = 150, WIN = 700;
  mm.style.width = MW + 'px'; mm.style.height = MH + 'px';
  function minimap(z) {
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    if (mm.width !== MW * dpr) { mm.width = MW * dpr; mm.height = MH * dpr; }
    g2.setTransform(dpr, 0, 0, dpr, 0, 0);
    const s = MW / WIN, cu = me.state.u, cv = me.state.v;
    const X = u => MW / 2 + (u - cu) * s, Y = v => MH / 2 - (v - cv) * s;
    const box = (r, fn) => fn(X(r[0]), Y(r[3]), (r[2] - r[0]) * s, (r[3] - r[1]) * s);
    g2.clearRect(0, 0, MW, MH);
    g2.fillStyle = '#ebe6da'; for (const st of spec.streets) box(st.rect, (x, y, w, h) => g2.fillRect(x, y, w, h));
    const order = [...nav.rooms].filter(r => r.kind !== 'street').sort((a, b) => levelOf(a) - levelOf(b));
    g2.lineWidth = 1;
    for (const r of order) {
      const st = fog.state(r.id), l = spec.lines[r.line], near = Math.abs(levelOf(r) - z) < 6;
      g2.globalAlpha = st === 'unknown' ? 0.15 : near ? 1 : 0.4;
      g2.fillStyle = r.kind === 'platform' ? l?.color || '#888' : r.ramp ? '#9a948a' : '#d6cfc0';
      box(r.rect, (x, y, w, h) => { g2.fillRect(x, y, Math.max(1, w), Math.max(1, h)); if (near && st !== 'unknown') { g2.strokeStyle = T.ink; g2.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); } });
    }
    g2.globalAlpha = 1;
    for (const p of presence.peers) { g2.fillStyle = p.look; g2.beginPath(); g2.arc(X(p.mover.state.u), Y(p.mover.state.v), 2.2, 0, 7); g2.fill(); }
    g2.fillStyle = T.yellow; g2.strokeStyle = T.ink; g2.lineWidth = 1.5;
    g2.beginPath(); g2.arc(X(cu), Y(cv), 4.5, 0, 7); g2.fill(); g2.stroke();
  }

  let toastT = 0;
  function toast(text) {
    const t = $('toast'); t.textContent = text; t.hidden = false; clearTimeout(toastT);
    toastT = setTimeout(() => { t.hidden = true; }, 2200);
  }

  // click a floor to walk there; returns true if handled
  function click(ray, shift = false) {
    if (view !== 'walk') return false;
    const hit = ray.intersectObjects(cx.floors.filter(f => f.visible && f.userData.part.style.fill > 0.5), false)[0];
    if (!hit) return false;
    const p = root.worldToLocal(hit.point.clone());
    const to = { u: p.x, v: -p.z, room: hit.object.userData.room };
    const pth = findPath(nav, me.state, to);
    if (!pth) { bubble(cx.you, 'no way through', 1200); return true; }
    if (shift && fog.state(to.room) !== 'unknown') { me.teleport(to.u, to.v, to.room); Object.assign(prev, { u: to.u, v: to.v, z: me.state.z }); follow = true; return true; }
    path = pth; follow = true;
    if (!started) { started = true; onStart(); }
    return true;
  }
  // the floor under a ray, in any view: where "Teleport here" lands
  function floorAt(ray) {
    const hit = ray.intersectObjects(cx.floors.filter(f => f.visible && f.userData.room && f.userData.part.style.fill > 0.5), false)[0];
    if (!hit) return null;
    const p = root.worldToLocal(hit.point.clone()), r = nav.byId.get(hit.object.userData.room);
    if (!r) return null;
    // keep a step inside the room's edge so you land on the floor, not in a wall
    const u = THREE.MathUtils.clamp(p.x, r.rect[0] + 1, r.rect[2] - 1), v = THREE.MathUtils.clamp(-p.z, r.rect[1] + 1, r.rect[3] - 1);
    return { u, v, room: r.id, at: p };
  }
  function teleportTo(to) {
    me.teleport(to.u, to.v, to.room); Object.assign(prev, { u: to.u, v: to.v, z: me.state.z });
    fog.visit(to.room); lastRoom = to.room; started = true; follow = true; setView('walk');
  }
  const pickables = () => {
    const out = [];
    root.traverse(o => { if ((o.isMesh || o.userData.person) && o.visible && (o.userData.info || o.userData.room) && (o.userData.part?.style.fill ?? 1) > 0.5) out.push(o); });
    if (section) section.group.traverse(o => { if (o.isMesh && o.userData.info) out.push(o); });
    return out;
  };
  // what a picked mesh is: title, class, text, refs, and the room or line it belongs to
  function describe(o) {
    if (o.userData.person) return personCard(o.userData.person === 'you' ? lastRoom : o.userData.room, o.userData.person === 'you');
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
    if (room) { const [a, b, c, d] = room.rect; facts.push(['Size', `${Math.round(Math.max(c - a, d - b))} × ${Math.round(Math.min(c - a, d - b))} ft (drawn)`]); }
    if (line && line.routes?.length) { facts.push(['Lines', line.routes.join(' ')]); facts.push(['Layout', line.layout]); facts.push(['Opened', String(line.opened)]); if (line.car) facts.push(['Cars', line.car]); }
    if (line?.stop && live.active() && (room?.kind === 'platform' || shell)) facts.push(...nextTrains(line));
    const refs = [...new Map([...(info.refs || []), ...types.flatMap(([, t]) => t.src)].map(r => [r.id || r.url || r.note, r])).values()];
    return { title: room && room.kind !== 'street' ? room.name : info.t, cls: info.cls || 'estimated', text: info.s, refs, facts, room: room?.kind === 'street' ? null : room, line, part };
  }
  // the next three trains each way, from the live board: "4 · 2 min, 5 · 9 min"
  // a person: drawn to scale, look and place made up; the card gives the real numbers of where they stand
  function personCard(roomId, you) {
    const room = nav.byId.get(roomId), line = spec.lines[room?.line], P = spec.people, n = x => Math.round(x).toLocaleString('en-US');
    const facts = [['Height', `${Math.floor(TRUE_FT)} ft ${Math.round((TRUE_FT % 1) * 12)} in, to scale`]];
    if (room && room.kind !== 'street') facts.push(['In', room.name]);
    if (room?.kind === 'platform' && line?.routes?.length) facts.push([you ? 'Lines here' : 'Waiting for', line.routes.join(' ')]);
    if (line?.stop && live.active() && room?.kind === 'platform') facts.push(...nextTrains(line));
    if (P?.riders_12mo) facts.push(['Riders here', `${n(P.riders_12mo)} a year, about ${n(P.riders_12mo / 365)} a day (latest 12 months)`]);
    if (P && room && !room.ramp && room.kind !== 'street') {
      const [a, b, c, d] = room.rect;
      facts.push(['Room holds', `about ${n((c - a) * (d - b) / P.area_per_person)} standing, at ${P.area_per_person} sq ft each (drawn size)`]);
    }
    return { title: you ? 'You' : 'A rider', cls: 'artistic', refs: P?.refs || [], facts, room: null, line, part: null,
      text: you ? 'You, walking the station. Click a floor to walk there.' : 'Drawn to scale; who they are and where they stand is made up. The numbers are real.' };
  }
  function nextTrains(line) {
    const now = Date.now() / 1000, out = [];
    for (const [d, label] of [['N', 'Next uptown'], ['S', line.street === 'Fulton St' ? 'Next to Brooklyn' : 'Next downtown']]) {
      const l = (live.board.get(line.stop + d) || []).filter(e => !e.end && e.dep > now).slice(0, 3);
      if (l.length) out.push([label, l.map(e => `${e.route} · ${e.at <= now ? 'now' : `${Math.max(1, Math.round((e.at - now) / 60))} min`}`).join(', ')]);
    }
    return out.length ? out : [['Next trains', 'none due in the next 2 hours']];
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
  function applyClip() {
    const planes = [];
    if (view === 'section' && section) planes.push(section.plane.clone().applyMatrix4(root.matrixWorld));
    const on = view !== 'section' && cutZ !== null;
    // the cut passes SEAT above where it rests: a cut that settles on a level never lies in that floor's plane; and
    // it never slices a slab in plan (a whole track bed would read as one black band): inside one, it rises to its top
    let z = cutZ;
    for (let moved = on; moved;) { moved = false; for (const [a, b] of cx.slabs) if (z > a - SEAT && z < b + SEAT) { z = b + SEAT; moved = true; } }
    for (const [lift, pl] of cuts) pl.constant = on ? z + lift + SEAT : 1e6;
    renderer.clippingPlanes = planes;
  }
  function buildSec() {
    if (section) { root.remove(section.group); section.labels.forEach(l => l.element.remove()); }
    section = buildSection(spec, nav, sec.axis, sec.at);
    root.add(section.group);
  }
  const worldDir = d => d.clone().applyQuaternion(root.quaternion).normalize();
  const center = () => bounds.getCenter(new THREE.Vector3());
  // the nearest of the four isometric headings to where the camera looks now, so a switch never spins
  function isoDir() {
    const d = rig.dir(); let best = null;
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const w = worldDir(new THREE.Vector3(x, 1, z)), k = w.x * d.x + w.z * d.z; if (!best || k > best.k) best = { w, k }; }
    return best.w;
  }
  // straight down, keeping the current heading
  function planDir() { const d = rig.dir(), h = Math.hypot(d.x, d.z) || 1; return new THREE.Vector3(d.x / h * 0.002, 1, d.z / h * 0.002); }
  const under = nav.rooms.filter(r => r.z !== undefined && r.z < -1 && r.kind !== 'street').map(r => r.z);
  const planZ = (under.length ? Math.max(...under) : -6) + 6;
  let planCut = false; // Plan's own cut, cleared when you leave Plan
  const ACT = rig.cc.constructor.ACTION;
  function setView(name, opt = {}) {
    const from = view;
    view = name;
    const fitK = innerWidth < innerHeight ? 1.35 : 1; // portrait: the frustum's width is the span
    // keep your place between Axon, Plan and Walk when zoomed in; Fit (opt.reset) frames the whole complex
    const here = !opt.reset && from !== 'section' && from !== 'walk' && rig.span() < 1200 ? { target: rig.target(), span: rig.span() } : null;
    rig.cc.maxPolarAngle = name === 'section' ? Math.PI / 2 : Math.PI / 2 - 0.05;
    // Section looks square-on at the cut: no turning or tilting by any input
    rig.cc.mouseButtons.right = name === 'section' ? ACT.NONE : ACT.ROTATE;
    rig.cc.touches.three = name === 'section' ? ACT.NONE : ACT.TOUCH_ROTATE;
    if (name !== 'walk') { follow = false; path = null; }
    if (name !== 'plan' && planCut) { planCut = false; if (!manualCut) cutZ = null; }
    if (name === 'section') {
      if (opt.axis) sec.axis = opt.axis;
      if (opt.at !== undefined) sec.at = opt.at;
      buildSec();
      const F = VIEW.section_focus || {}, mid = opt.focus ?? F[sec.axis] ?? (sec.axis === 'v' ? (bu0 + bu1) / 2 : (bv0 + bv1) / 2), fz = F.z ?? VIEW.overview.z;
      const p = sec.axis === 'v' ? toWorldRaw(mid, sec.at, fz) : toWorldRaw(sec.at, mid, fz);
      rig.view(p, worldDir(section.viewDir), opt.span || VIEW.spans.section * Math.min(1, innerWidth / innerHeight)); // the depth range fills the height, portrait too
    } else {
      if (section) { root.remove(section.group); section.labels.forEach(l => l.element.remove()); section = null; }
      if (name === 'plan') {
        if (cutZ === null) { cutZ = planZ; planCut = true; }
        rig.view(opt.target || here?.target || center(), from === 'section' ? worldDir(new THREE.Vector3(0, 1, 0.002)) : planDir(), opt.span || here?.span || VIEW.spans.plan * fitK);
      } else if (name === 'axon') {
        const goal = opt.target && (opt.span || 1e9) < AUTO_IN && !manualCut && roomAt(opt.target);
        if (goal) { focusId = goal.id; cutGoal = Math.min(TOP - 1, goal.z + 11); autoCut = true; }
        rig.view(opt.target || here?.target || center(), from === 'plan' || from === 'axon' || from === 'walk' ? isoDir() : opt.dir || isoDir(), opt.span || here?.span || VIEW.spans.axon * fitK);
      } else if (name === 'walk') {
        cutZ = null; follow = true; started = true;
        rig.view(toWorld(me.state.u, me.state.v, me.state.z + 4), isoDir(), VIEW.spans.walk);
      }
    }
    applyClip();
  }
  function setLevel(z) { manualCut = true; planCut = false; autoCut = false; focusId = null; pinned = null; cutZ = z === null ? null : z + 6; if (view === 'section') setView('axon'); else applyClip(); }
  // cut at any height (ft, negative = below street); at the top of the drawing nothing is cut. Axon, Plan and Walk cut
  // in place; Section already is a cut (a vertical one), so a height cut takes you to the Axon at that height
  function setCut(z) { manualCut = true; planCut = false; autoCut = false; focusId = null; pinned = null; cutZ = z > TOP - 1 ? null : z; if (view === 'section') setView('axon'); else applyClip(); }
  const deepest = Math.floor(VIEW.zRange[0] - 2);
  // label collision: keep the most important label where two overlap
  const tmpV = new THREE.Vector3();
  let panels = [], panelsAt = -1e9;
  function declutter() {
    const W = innerWidth, H = innerHeight, boxes = [];
    // fixed UI panels count as occupied, so labels never hide under them
    const now = performance.now();
    if (now - panelsAt > 250) {
      panelsAt = now;
      panels = [...document.querySelectorAll('#top,#tools,#views,#secbar,#hud>*,#title,#maps,#compass,#detail,#navc,#cut,#hint')]
        .map(el => el.getBoundingClientRect()).filter(b => b.width).map(b => [b.left, b.top, b.right, b.bottom]);
    }
    boxes.push(...panels);
    const order = [...cx.labels, ...(section ? section.labels.filter(o => o.element.className !== 'tick') : [])].filter(o => o.visible).sort((a, b) => (b.userData.scale === 'complex') - (a.userData.scale === 'complex'));
    for (const o of order) {
      o.getWorldPosition(tmpV).project(camera);
      const x = (tmpV.x + 1) / 2 * W, y = (1 - tmpV.y) / 2 * H;
      // measure once laid out (a label hidden at load measures 0); until then assume a typical size
      if (!o.userData.w && o.element.offsetWidth) { o.userData.w = o.element.offsetWidth; o.userData.h = o.element.offsetHeight; }
      const w = o.userData.w || 120, h = o.userData.h || 30;
      const r = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
      if (boxes.some(b => r[0] < b[2] && b[0] < r[2] && r[1] < b[3] && b[1] < r[3])) { o.visible = false; continue; }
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
    spec, nav, root, parts: cx.parts, you: cx.you, fog, bounds,
    setView, setLevel, describe, select, boxOf, applyClip,
    // how many things in the drawing are known each way: every part, and every fitting with its own card
    kinds() {
      const seen = new Set(), n = {};
      root.traverse(o => { const info = o.userData.info || o.userData.part?.info; if (!info || seen.has(info)) return; seen.add(info); const k = kindOf(o, o.userData.part); n[k] = (n[k] || 0) + 1; });
      return n;
    },
    get view() { return view; }, get cutZ() { return cutZ; }, sec, setCut, deepest, top: TOP, levels,
    clearClip() { renderer.clippingPlanes = []; },
    // back to the landing drawing: no cut of yours, auto cut free to follow zoom
    resetCut() { manualCut = false; autoCut = false; planCut = false; pinned = null; focusId = null; cutZ = null; applyClip(); },
    // ndc of the drawn place nearest the screen centre (platforms first), for zoom buttons
    // is any walkable place on screen? (zoomed into the paper between stations, the drawing offers a way back)
    anyOnScreen() {
      camera.updateMatrixWorld();
      return walkable.some(r => {
        const ps = [[0, 1], [2, 1], [0, 3], [2, 3]].map(([a, b]) => toWorldRaw(r.rect[a], r.rect[b], r.z ?? 0).project(camera));
        return Math.max(...ps.map(p => p.x)) > -1 && Math.min(...ps.map(p => p.x)) < 1 && Math.max(...ps.map(p => p.y)) > -1 && Math.min(...ps.map(p => p.y)) < 1;
      });
    },
    contentNear() {
      camera.updateMatrixWorld(); let best = null;
      for (const r of walkable) {
        const p = toWorldRaw((r.rect[0] + r.rect[2]) / 2, (r.rect[1] + r.rect[3]) / 2, r.z ?? 0).project(camera);
        if (Math.abs(p.x) > 0.9 || Math.abs(p.y) > 0.9) continue;
        const d = Math.hypot(p.x, p.y) * (r.kind === 'platform' ? 1 : 1.3);
        if (!best || d < best.d) best = { d, x: p.x, y: p.y };
      }
      return best && best.d > 0.12 ? best : null;
    },
    floorAt, teleportTo,
    walkHere(room) { const r = nav.byId.get(room.id); const u = (r.rect[0] + r.rect[2]) / 2, v = (r.rect[1] + r.rect[3]) / 2; me.teleport(u, v, r.id); Object.assign(prev, { u, v, z: me.state.z }); fog.visit(r.id); lastRoom = r.id; setView('walk'); },
    sectionAt(room, axis) { const r = room.rect; setView('section', { axis, at: axis === 'v' ? (r[1] + r[3]) / 2 : (r[0] + r[2]) / 2, focus: axis === 'v' ? (r[0] + r[2]) / 2 : (r[1] + r[3]) / 2 }); },
    overview: { target: toWorld(VIEW.overview.u, VIEW.overview.v, VIEW.overview.z), dir: ISO.clone().applyQuaternion(root.quaternion).normalize(), span: VIEW.overview.span },
    stripZ: yToZ, sections: VIEW.sections,
    playerWorld: () => toWorld(me.state.u, me.state.v, me.state.z + 4),
    set onStart(fn) { onStart = fn; },
    get started() { return started; },
    stopFollow() { follow = false; },
    follow: () => { follow = true; },
    tick, frame: (dt, a, sp, truth, lab) => { frame(dt, a, sp, truth, lab); stepTrash(dt); },
    click, pickables, shoulderCheck, toss, yell,
    debugState: () => ({ u: Math.round(me.state.u), v: Math.round(me.state.v), z: me.state.z, room: me.state.room }),
    teleport(u, v, room) { me.teleport(u, v, room); Object.assign(prev, { u, v, z: me.state.z }); fog.visit(room); lastRoom = room; started = true; follow = true; },
    resetFog() { fog.reset(); fog.visit('street'); fog.visit(me.state.room); },
  };
}
