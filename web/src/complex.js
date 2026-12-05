// Walkable station complex: spec → drawing + nav, player, camera follow, cutaways, fog, HUD, mock presence.
import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { buildNav } from './nav/navmesh.js';
import { createMover } from './nav/move.js';
import { findPath, steer } from './nav/path.js';
import { createFog } from './nav/fog.js';
import { screenToFrame } from './core/input.js';
import { validateSpec } from './data/spec.js';
import { buildComplex, stepTrain, person, Part } from './station/build.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const OUCH = ['oof!', 'watch it!', 'hey!', 'excuse YOU', 'ow', 'rude.'];

export async function createComplex(url, { scene, camera, controls, input, bubble }) {
  const spec = await fetch(url).then(r => r.json());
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
  const toWorld = (u, v, z) => root.localToWorld(V(u, v, z));
  const START = { u: -46, v: 268, room: 'street' };
  const me = createMover(nav, START);
  const prev = { u: me.state.u, v: me.state.v, z: me.state.z };
  const fog = createFog(nav, window.localStorage);
  fog.visit('street');
  let path = null, follow = false, started = false;

  // ghosts (mock presence)
  const { createPresence } = await import('./net/presence.js');
  const presence = createPresence(nav);
  const ghostPart = new Part('ghosts', { t: 'Another explorer', cls: 'artistic', s: 'Anonymous presence (simulated in this prototype). Nobody is identifiable.', refs: [] });
  const ghosts = presence.peers.map((p, i) => {
    const g = person(ghostPart, 0, 0, 0, { shirt: p.look, seed: i * 3 });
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
    const k = input.intent();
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
    for (const t of cx.parts.trains) stepTrain(t, dt);
    // camera follow (dt-independent smoothing)
    if (follow) {
      root.localToWorld(target.copy(V(u, v, z + 4)));
      tmp.copy(target).sub(controls.target).multiplyScalar(1 - Math.exp(-dt * 5));
      controls.target.add(tmp); camera.position.add(tmp);
    }
    style(sp, truth, z);
    walls();
    labels(sp, labelsOn, z);
    bumps(dt);
    hud(z);
  }

  const levelOf = r => r.z ?? Math.min(r.ramp.z0, r.ramp.z1);
  function style(sp, truth, z) {
    const far = sp > 450;
    const fogStyle = st => st === 'known' || far ? 1 : st === 'glimpsed' ? 0.55 : 0.28;
    for (const [id, part] of cx.parts.rooms) {
      const r = nav.byId.get(id), st = fog.state(id), above = !far && levelOf(r) > z + 4;
      const f = above ? 0.12 : fogStyle(st);
      part.setStyle({ fill: f, line: above ? 0.35 : Math.max(0.35, f), dashed: above || st === 'unknown' || (truth && part.info.cls === 'estimated'), truth });
    }
    for (const [, part] of cx.parts.shells) {
      const sts = part.rooms.map(fog.state);
      const st = sts.includes('known') ? 'known' : sts.includes('glimpsed') ? 'glimpsed' : 'unknown';
      const floor = Math.min(...part.rooms.map(id => levelOf(nav.byId.get(id))));
      const above = !far && floor > z + 4, f = above ? 0.1 : fogStyle(st);
      part.setStyle({ fill: f, line: above ? 0.3 : Math.max(0.35, f), dashed: above || st === 'unknown' || (truth && part.info.cls === 'estimated'), truth });
    }
    const under = z < -3 || sp > 400;
    cx.parts.lid.setStyle({ fill: under ? 0.1 : 0.92, line: under ? 0.3 : 1, dashed: under, truth });
    cx.parts.entrances.setStyle({ fill: under && !far ? 0.15 : 1, line: under && !far ? 0.3 : 1, truth });
    for (const t of cx.parts.trains) {
      const shell = [...cx.parts.shells.values()].find(p => p.id.startsWith(t.train.t.line) || p.rooms.some(id => nav.byId.get(id).line === t.train.t.line && Math.abs(levelOf(nav.byId.get(id)) - t.train.t.rail) < 8));
      t.setStyle({ fill: shell ? Math.max(0.12, shell.style.fill) : 1, line: shell ? shell.style.line : 1, dashed: false, truth });
    }
    ghostPart.setStyle({ fill: 0.8, line: 0.8, truth });
    ghosts.forEach((g, i) => { g.visible = fog.state(presence.peers[i].mover.state.room) !== 'unknown'; });
  }

  // cut walls that face the camera down to sill height, like a plan section
  function walls() {
    const inv = new THREE.Quaternion().copy(root.quaternion).invert();
    const d = camera.position.clone().sub(controls.target).applyQuaternion(inv);
    const du = d.x, dv = -d.z;
    for (const w of cx.walls) {
      const { n, H } = w.userData.wall;
      w.scale.y = n[0] * du + n[1] * dv > 0 ? Math.min(1, 3.5 / H) : 1;
    }
  }

  function labels(sp, on, z) {
    for (const o of cx.labels) {
      const sc = o.userData.scale, part = o.userData.part;
      const vis = on && (sc === 'complex' ? sp > 220 && sp < 4000 : sc === 'room' ? sp < 220 && part.style.fill > 0.5 : sc === 'street' ? sp < 2000 && z > -3 : true);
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
  const lineAt = zz => [...new Set(nav.rooms.filter(r => r.kind === 'platform' && r.z === zz).map(r => r.line))].flatMap(k => spec.lines[k].routes.map(n => ({ n, color: spec.lines[k].color })));
  function hud(z) {
    const r = nav.byId.get(me.state.room);
    $('where').innerHTML = `<span class="crumb">NYC › ${esc(spec.name)} ›</span> <b>${esc(r.name)}</b> ${z > -0.5 ? '' : `<span class="depth">${Math.round(-z)} ft below street</span>`} <span class="disc">${fog.count()} of ${nav.rooms.length} places found</span>`;
    const svg = $('strip'), H = 270, top = 8, zmin = -80, Y = zz => top + (-zz / -zmin) * (H - 24);
    let out = `<text x="4" y="${top + 4}" class="t">0</text><line x1="26" x2="118" y1="${Y(0)}" y2="${Y(0)}" stroke="#1d1b19" stroke-width="1.5"/>`;
    for (const lv of levels) {
      if (lv === 0) continue;
      const ls = lineAt(lv);
      out += `<line x1="26" x2="118" y1="${Y(lv)}" y2="${Y(lv)}" stroke="#bdb6a8"/><text x="4" y="${Y(lv) + 4}" class="t">${-lv}</text>`;
      ls.forEach((l, i) => { out += `<circle cx="${40 + i * 18}" cy="${Y(lv)}" r="7.5" fill="${l.color}" stroke="#1d1b19" stroke-width="1.2"/><text x="${40 + i * 18}" y="${Y(lv) + 3.5}" text-anchor="middle" class="b"${'RWNQ'.includes(l.n) ? ' style="fill:#1d1b19"' : ''}>${esc(l.n)}</text>`; });
    }
    out += `<path d="M120 ${Y(z)} l9 -6 v12 z" fill="#f2c230" stroke="#1d1b19" stroke-width="1.2"/>`;
    svg.innerHTML = out;
    minimap(z);
  }
  const mm = $('minimap'), g2 = mm.getContext('2d');
  const B = [-480, -420, 1000, 580];
  function minimap(z) {
    const W = mm.width, H = mm.height, sx = W / (B[2] - B[0]), sy = H / (B[3] - B[1]), s = Math.min(sx, sy);
    const X = u => (u - B[0]) * s, Y = v => H - (v - B[1]) * s;
    g2.clearRect(0, 0, W, H);
    g2.fillStyle = '#e6e0d3'; for (const st of spec.streets) g2.fillRect(X(st.rect[0]), Y(st.rect[3]), (st.rect[2] - st.rect[0]) * s, (st.rect[3] - st.rect[1]) * s);
    const order = [...nav.rooms].filter(r => r.kind !== 'street').sort((a, b) => levelOf(b) - levelOf(a));
    for (const r of order) {
      const st = fog.state(r.id), l = spec.lines[r.line];
      g2.globalAlpha = st === 'known' ? 1 : st === 'glimpsed' ? 0.5 : 0.18;
      g2.fillStyle = r.kind === 'platform' ? l?.color || '#888' : '#cfc8b8';
      g2.fillRect(X(r.rect[0]), Y(r.rect[3]), Math.max(1.5, (r.rect[2] - r.rect[0]) * s), Math.max(1.5, (r.rect[3] - r.rect[1]) * s));
      if (r.id === me.state.room) { g2.globalAlpha = 1; g2.strokeStyle = '#1d1b19'; g2.lineWidth = 1.5; g2.strokeRect(X(r.rect[0]), Y(r.rect[3]), (r.rect[2] - r.rect[0]) * s, (r.rect[3] - r.rect[1]) * s); }
    }
    g2.globalAlpha = 1;
    for (const p of presence.peers) { g2.fillStyle = p.look; g2.beginPath(); g2.arc(X(p.mover.state.u), Y(p.mover.state.v), 2.2, 0, 7); g2.fill(); }
    g2.fillStyle = '#f2c230'; g2.strokeStyle = '#1d1b19'; g2.lineWidth = 1.5;
    g2.beginPath(); g2.arc(X(me.state.u), Y(me.state.v), 4.5, 0, 7); g2.fill(); g2.stroke();
  }

  let toastT = 0;
  function toast(text) {
    const t = $('toast'); t.textContent = text; t.hidden = false; clearTimeout(toastT);
    toastT = setTimeout(() => { t.hidden = true; }, 2200);
  }

  // click a floor to walk there; returns true if handled
  function click(ray) {
    const hit = ray.intersectObjects(cx.floors.filter(f => f.visible), false).find(h => {
      const r = nav.byId.get(h.object.userData.room);
      return fog.state(r.id) !== 'unknown' || true;
    });
    if (!hit) return false;
    const p = root.worldToLocal(hit.point.clone());
    const to = { u: p.x, v: -p.z, room: hit.object.userData.room };
    const pth = findPath(nav, me.state, to);
    if (!pth) { bubble(cx.you, 'no way through', 1200); return true; }
    path = pth; follow = true;
    if (!started) { started = true; onStart(); }
    return true;
  }
  const pickables = () => { const out = []; root.traverse(o => { if (o.isMesh && o.visible && o.userData.info && !o.userData.room) out.push(o); }); return out; };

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
    spec, nav, root, you: cx.you, fog,
    overview: { target: toWorld(250, 80, -40), dir: new THREE.Vector3(1, 0.95, 1.15).applyQuaternion(root.quaternion).normalize(), span: 1150 },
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
