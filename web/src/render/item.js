// What you pressed, as a thing you could pick up: that very thing in the station, alone on paper and live. It is drawn by the
// same hand (halftone.js, outline.js) from the side you look from, moves as it moves in the station, and turns as you drag it. It is whole when it fits; of a long one (a wall, a track, a platform)
// you get a clean square piece round the spot you pressed. Nothing beside it, behind it or on it is in the picture.
import * as THREE from 'three';
import { T } from '../theme.js';
import { createHalftone } from './halftone.js';
import { createOutline } from './outline.js';

const WHOLE = 80, LEAST = 10, MOST = 20; // ft: the longest thing shown whole (a 75 ft car); the side of a piece
const TOUCH = 0.3, SKIN = 0.05, NEAR = 26; // ft: parts this close are one thing; paper kept round it, so no face lies in the cut; on a curve, how far along it is looked at (over a facet, station/warp.js)
const AXES = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], K = ['x', 'y', 'z'];

// { min, max } of the picture's box: `box` itself when it fits, else a square piece of it round `at`, never past its ends.
// `rows`: the boxes of what it carries in a row
export function pieceOf({ min, max }, at, whole = WHOLE, rows = []) {
  const size = min.map((v, i) => max[i] - v), [, mid, long] = [...size].sort((a, b) => a - b), side = Math.min(MOST, Math.max(LEAST, mid));
  if (long <= whole) return { min: [...min], max: [...max] };
  const from = min.map((v, i) => (size[i] <= side ? v : Math.min(max[i] - side, Math.max(v, at[i] - side / 2))));
  const to = from.map((v, i) => v + Math.min(size[i], side));
  for (let i = 0; i < 3; i++) for (const b of size[i] > side ? rows : []) { // a cut falls between the ties, never along one
    if (b.min[i] < from[i] && b.max[i] > from[i]) from[i] = b.max[i] + 2 * SKIN;
    if (b.min[i] < to[i] && b.max[i] > to[i]) to[i] = b.min[i] - 2 * SKIN;
  }
  return { min: from, max: to };
}

const touch = (a, b, d = TOUCH) => a.min.every((v, i) => v <= b.max[i] + d && b.min[i] <= a.max[i] + d);
const join = (a, b) => ({ min: a.min.map((v, i) => Math.min(v, b.min[i])), max: a.max.map((v, i) => Math.max(v, b.max[i])) });

// the box of each separate piece in a mesh's geometry, and which piece each triangle is in: many things of one kind share a mesh
const known = new WeakMap();
export function piecesOf(g) {
  if (known.has(g)) return known.get(g);
  const pos = g.attributes.position, ix = g.index, n = ix ? ix.count : pos.count, spots = new Map(), up = [], find = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const spot = i => { const k = K.map((_, a) => Math.round(pos.getComponent(i, a) * 100)).join(); if (!spots.has(k)) { spots.set(k, up.length); up.push(up.length); } return spots.get(k); };
  const at = Array.from({ length: n }, (_, i) => spot(ix ? ix.getX(i) : i));
  for (let i = 0; i < n; i += 3) { up[find(at[i + 1])] = find(at[i]); up[find(at[i + 2])] = find(at[i]); }
  const boxes = new Map(), of = [];
  for (let i = 0; i < n; i++) {
    const r = find(at[i]), v = ix ? ix.getX(i) : i, p = [pos.getX(v), pos.getY(v), pos.getZ(v)], b = boxes.get(r);
    if (b) for (let a = 0; a < 3; a++) { b.min[a] = Math.min(b.min[a], p[a]); b.max[a] = Math.max(b.max[a], p[a]); } else boxes.set(r, { min: [...p], max: [...p] });
    if (i % 3 === 0) of.push(r);
  }
  const keys = [...boxes.keys()], out = { boxes: [...boxes.values()], of: of.map(r => keys.indexOf(r)) }; known.set(g, out); return out;
}
// everything that touches `box`, and what touches that
export function grow(box, boxes) {
  let rest = boxes, n;
  do { n = rest.length; rest = rest.filter(b => { if (!touch(box, b)) return true; box = join(box, b); return false; }); } while (rest.length < n);
  return box;
}

// the face a cut leaves on a solid: where `plane` (axis `k` at `at`) crosses the triangles of `g`, set out by `m`, joined into outlines
export function faceOf(g, m, k, at) {
  const pos = g.attributes.position, ix = g.index, n = ix ? ix.count : pos.count, [i1, i2] = [(k + 1) % 3, (k + 2) % 3], P = [0, 1, 2].map(() => new THREE.Vector3()), next = new Map(), key = q => q.map(x => Math.round(x * 200)).join();
  for (let i = 0; i < n; i += 3) {
    const t = P.map((q, j) => q.fromBufferAttribute(pos, ix ? ix.getX(i + j) : i + j).applyMatrix4(m).toArray()), over = t.map(q => q[k] >= at), ends = [];
    if (over[0] === over[1] && over[1] === over[2]) continue;
    for (let j = 0; j < 3; j++) { const a = t[j], b = t[(j + 1) % 3]; if (over[j] !== over[(j + 1) % 3]) { const f = (at - a[k]) / (b[k] - a[k]); ends[over[j] ? 0 : 1] = [i1, i2].map(c => a[c] + (b[c] - a[c]) * f); } }
    const [a, b] = ends, ka = key(a); if (ka !== key(b)) next.set(ka, [...(next.get(ka) || []), [a, b]]);
  }
  const path = new THREE.ShapePath();
  // an outline left open (a wall has no underside) is closed straight across, so it is followed from its loose end
  const led = new Set([...next.values()].flat().map(s => key(s[1])));
  for (const first of [...next.keys()].sort((a, b) => led.has(a) - led.has(b))) while (next.get(first)?.length) {
    const loop = []; let spot = first, end = null; do { const s = next.get(spot)?.pop(); if (!s) break; loop.push(s[0]); end = s[1]; spot = key(end); } while (spot !== first);
    if (spot !== first) loop.push(end); if (Math.abs(THREE.ShapeUtils.area(loop.map(([x, y]) => ({ x, y })))) < 1e-4) continue; // a sheet has no inside
    path.moveTo(...loop[0]); for (const q of loop.slice(1)) path.lineTo(...q); path.currentPath.closePath();
  }
  if (!path.subPaths.length) return null;
  const outer = path.subPaths.reduce((a, b) => (Math.abs(THREE.ShapeUtils.area(b.getPoints())) > Math.abs(THREE.ShapeUtils.area(a.getPoints())) ? b : a)), f = new THREE.ShapeGeometry(path.toShapes(THREE.ShapeUtils.isClockWise(outer.getPoints()) === false)), q = f.attributes.position;
  for (let i = 0; i < q.count; i++) { const o = []; o[i1] = q.getX(i); o[i2] = q.getY(i); o[k] = at; q.setXYZ(i, ...o); }
  f.computeVertexNormals(); return f;
}

// the few of `points` that stand farthest out, whichever way they are seen: enough to frame the thing by
const WAYS = Array.from({ length: 96 }, (_, i) => { const y = 1 - (i + 0.5) / 48, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [r * Math.cos(a), y, r * Math.sin(a)]; });
export const outmost = points => [...new Set(WAYS.map(w => { let best = null, far = -Infinity; for (const p of points) { const d = p[0] * w[0] + p[1] * w[1] + p[2] * w[2]; if (d > far) { far = d; best = p; } } return best; }))];

// [x, y, w, h] of what is drawn in a picture of `n` by `m` pixels: the part that is not the paper of its first pixel
export function trim(data, n, m) {
  let x0 = n, y0 = m, x1 = -1, y1 = -1;
  for (let y = 0, i = 0; y < m; y++) for (let x = 0; x < n; x++, i += 4) if (Math.abs(data[i] - data[0]) + Math.abs(data[i + 1] - data[1]) + Math.abs(data[i + 2] - data[2]) > 24) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = y; }
  return x1 < 0 ? [0, 0, n, m] : [x0, y0, x1 + 1 - x0, y1 + 1 - y0];
}

// (hidden for good, like the opening a stair makes in a floor, is no part of it; hidden at this zoom, like a railing's pickets, is)
const drawn = o => o.isMesh && !o.isLineSegments2 && !o.userData.poche && !!o.geometry?.attributes.position && (o.visible || !!(o.userData.lod || o.userData.lodMax));
const under = (o, m) => { for (let q = m; q; q = q.parent) if (q === o) return true; return false; };
const carOf = o => { for (const { mesh } of o.userData.part?.train?.cars || []) if (under(mesh, o)) return mesh; return null; };
// two lengths of one straight wall: the same across, end to end
const inLine = (a, b) => K.filter((_, i) => Math.abs(a.min[i] - b.min[i]) < TOUCH && Math.abs(a.max[i] - b.max[i]) < TOUCH).length > 1;
const nameOf = o => (o.userData.info || o.userData.part?.info)?.t;

// the thing a press on `o` means: { frame: its own axes, box: its extent in them, meshes: what draws it }. `along`: the axes of
// the track where it curves, to look only at what is near and square to it
export function thingOf(o, { faceIndex = null, instanceId = null } = {}, along = null) {
  if (o.isSprite) { const p = o.getWorldPosition(new THREE.Vector3()), r = o.getWorldScale(new THREE.Vector3()).y * 1.1; return { frame: new THREE.Matrix4().setPosition(p), box: { min: [-r, -r, -r], max: [r, r, r] }, meshes: [o] }; }
  const frame = (along || o.matrixWorld).clone(), back = frame.clone().invert(), M = new THREE.Matrix4(), I = new THREE.Matrix4(), B = new THREE.Box3(), p = new THREE.Vector3();
  const moved = (b, m) => { B.min.set(...b.min); B.max.set(...b.max); B.applyMatrix4(m); return { min: B.min.toArray(), max: B.max.toArray() }; };
  // the boxes of a mesh's pieces, by piece; null: none of it is near
  const boxesOf = m => {
    M.multiplyMatrices(back, m.matrixWorld); const { boxes, of } = piecesOf(m.geometry);
    if (m.isInstancedMesh) return Array.from({ length: m.count }, (_, i) => { m.getMatrixAt(i, I); const b = moved(boxes.reduce(join), I.premultiply(M)); return along && (b.min[2] > NEAR || b.max[2] < -NEAR) ? null : b; });
    if (!along) return boxes.map(b => moved(b, M));
    const { index: ix, attributes: { position: pos } } = m.geometry, out = boxes.map(() => null);
    of.forEach((k, f) => { for (let i = f * 3; i < f * 3 + 3; i++) { const q = p.fromBufferAttribute(pos, ix ? ix.getX(i) : i).applyMatrix4(M).toArray(); if (Math.abs(q[2]) <= NEAR) out[k] = out[k] ? join(out[k], { min: q, max: q }) : { min: q, max: q }; } });
    return out;
  };
  let box = boxesOf(o)[o.isInstancedMesh ? instanceId ?? 0 : faceIndex === null ? 0 : piecesOf(o.geometry).of[faceIndex]];
  // the rest of it: every part of the same thing that touches it (a track's ties and rails, a sign's hangers and its face).
  // One car of a train; a wall as far as its corner; a stair with its rails
  const part = o.userData.part?.group, t = nameOf(o), car = o.userData.wall ? null : carOf(o), end = o.userData.wall && box, rails = o.userData.info === o.userData.part?.info, all = [];
  (car || part || o).traverse(m => { if (drawn(m) && (nameOf(m) === t || under(o, m) || rails && m.userData.climb)) all.push([m, boxesOf(m).filter(b => b && (!end || under(o, m) || inLine(end, b)))]); });
  box = grow(box, all.flatMap(([, bs]) => bs));
  const meshes = [o, ...all.filter(([m, bs]) => m !== o && bs.some(b => touch(box, b))).map(([m]) => m)];
  return { frame, box, meshes, rows: all.flatMap(([m, bs]) => (m.isInstancedMesh ? bs : [])) };
}

const SIZE = [270, 132], ROOM = 1.08, SHARP = 2; // css px, until the card says; paper round the thing; px a css px, at least
const SWING = { from: 0.6, ms: 700 }, MOVES = 80, DRAG = 0.012; // radians it comes round by as it opens; ms between looks at a thing that moves by itself; radians a px you drag

// `detail(cam, pxPerFt)`: the drawing's own detail for this picture; `still`: no motion that wasn't asked for
export function createItem({ renderer, scene, detail, still = false }) {
  // a pen and paper of its own: sharing the drawing's would resize its buffers, and move its light, on every picture
  const halftone = createHalftone(renderer, { paper: T.bg }), outline = createOutline(renderer, { ink: T.ink, accent: T.accent, shade: T.shade });
  const rt = new THREE.WebGLRenderTarget(2, 2), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 600), white = new THREE.MeshBasicMaterial({ color: T.cut, side: THREE.DoubleSide });
  const planes = Array.from({ length: 6 }, () => new THREE.Plane()), M = new THREE.Matrix4(), I = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), way = new THREE.Vector3(), mid = new THREE.Vector3();
  let it = null, px = null, img = null;
  const drop = () => { if (it) for (const x of it.faces.children) x.geometry.dispose(); it = null; };

  // take up what `hit` met, or the floor under it, and draw it on `canvas` from now on; `along`: the axes of the track there, if it curves
  function show(canvas, hit, along = null) {
    drop(); const o = hit.object;
    let { frame, box, meshes, rows } = thingOf(o, hit); const bends = along && Math.max(...box.min.map((x, i) => box.max[i] - x)) > WHOLE;
    if (bends) ({ frame, box, meshes, rows } = thingOf(o, hit, along)); else rows ??= [];
    const back = frame.clone().invert(), { min, max } = pieceOf(box, v.copy(hit.point).applyMatrix4(back).toArray(), bends ? 0 : WHOLE, rows);
    // a solid cut open is shut again with a flat white face
    const faces = new THREE.Group(), points = [], cuts = [0, 1, 2].flatMap(k => [[min[k] > box.min[k], k, min[k] - SKIN + 0.01], [max[k] < box.max[k], k, max[k] + SKIN - 0.01]]).filter(([cut]) => cut);
    // what to frame it by: all that stands inside the piece, and where its edges leave it
    const inside = q => q.every((x, k) => x > min[k] - SKIN && x < max[k] + SKIN), put = (g, m) => {
      const { index: ix, attributes: { position: p } } = g, all = Array.from({ length: p.count }, (_, i) => v.fromBufferAttribute(p, i).applyMatrix4(m).toArray()), n = ix ? ix.count : p.count, at = i => all[ix ? ix.getX(i) : i];
      for (const q of all) if (inside(q)) points.push(q);
      for (const [, k, c] of cuts) for (let i = 0; i < n; i++) { const a = at(i), b = at(i % 3 === 2 ? i - 2 : i + 1); if (a[k] < c === b[k] < c) continue; const f = (c - a[k]) / (b[k] - a[k]), q = a.map((x, j) => x + (b[j] - x) * f); if (inside(q)) points.push(q); }
    };
    faces.matrixAutoUpdate = false;
    for (const [, k, at] of cuts) {
      for (const m of meshes) if (drawn(m) && !m.isInstancedMesh) { const f = faceOf(m.geometry, M.multiplyMatrices(back, m.matrixWorld), k, at); if (f) { const x = new THREE.Mesh(f, white); x.layers.mask = m.layers.mask; faces.add(x); put(f, I.identity()); } }
    }
    for (const m of meshes) m.traverse(x => { if (!drawn(x)) return; M.multiplyMatrices(back, x.matrixWorld); if (!x.isInstancedMesh) put(x.geometry, M); else for (let i = 0; i < x.count; i++) { x.getMatrixAt(i, I); put(x.geometry, I.premultiply(M)); } });
    const all = new Set(), line = new Set(); for (const m of meshes) { m.traverse(x => all.add(x)); for (let q = m.parent; q; q = q.parent) line.add(q); }
    it = { o, canvas, min, max, faces, meshes, all, line, fixed: bends ? frame : null, points: outmost(points), person: o.isSprite, moves: !!(o.isSprite || carOf(o)), turn: 0, since: null, drawn: null, at: -1e9, held: false };
    canvas.addEventListener('pointerdown', e => { if (!it || it.canvas !== canvas) return; it.held = true; it.x = e.clientX; try { canvas.setPointerCapture(e.pointerId); } catch { /* the finger is gone */ } });
    canvas.addEventListener('pointermove', e => { if (!it?.held || it.canvas !== canvas) return; it.turn += (e.clientX - it.x) * DRAG; it.x = e.clientX; });
    for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(k, () => { if (it?.canvas === canvas) it.held = false; });
    canvas.addEventListener('keydown', e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!d || it?.canvas !== canvas) return; e.preventDefault(); e.stopPropagation(); it.turn += d * 0.26; });
  }

  // the half width and height of the picture in ft, and its middle, from what is in it
  function frameOn(aspect) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    if (it.person) [x0, x1, y0, y1] = it.body || [it.min[0], it.max[0], it.min[1], it.max[1]];
    else for (const p of it.points) { v.set(...p).applyMatrix4(it.faces.matrix).applyMatrix4(cam.matrixWorldInverse); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
    const half = Math.max((y1 - y0) / 2, (x1 - x0) / 2 / aspect, 0.1) * ROOM, x = (x0 + x1) / 2, y = (y0 + y1) / 2;
    Object.assign(cam, { left: x - half * aspect, right: x + half * aspect, top: y + half, bottom: y - half }); cam.updateProjectionMatrix(); return half;
  }

  function render(dir, W, H, dpr) {
    const { o, min, max, faces, meshes } = it, hidden = [], lit = [], cuts = new Map(), was = renderer.clippingPlanes;
    const aim = () => {
      faces.matrix.copy(it.fixed || (it.person ? M.makeTranslation(o.getWorldPosition(v)) : o.matrixWorld));
      mid.set(...min).add(v.set(...max)).multiplyScalar(0.5).applyMatrix4(faces.matrix); cam.position.copy(mid).addScaledVector(dir, 300); cam.lookAt(mid); cam.updateMatrixWorld();
      return H / dpr / (2 * frameOn(W / H));
    }, pxPerFt = aim(); detail(cam, pxPerFt); if (it.person) aim(); // a person turns to the eye, about their feet
    if (!meshes.some(m => m.visible)) return false; for (let q = o.parent; q !== scene; q = q.parent) if (!q?.visible) return false; // it has left: its last picture stays
    planes.forEach((p, i) => { const k = i >> 1; p.normal.set(...AXES[k]); if (i & 1) { p.normal.negate(); p.constant = max[k] + SKIN; } else p.constant = SKIN - min[k]; p.applyMatrix4(faces.matrix); });
    renderer.clippingPlanes = planes;
    // only the thing itself, and none of the cut the drawing is showing: the insides it would open are white, edged in ink
    for (const q of it.line) for (const c of q.children) if (c.visible && !it.all.has(c) && !it.line.has(c)) { c.visible = false; hidden.push(c); }
    for (const x of it.all) {
      if (x.userData.poche && !x.layers.isEnabled(0)) { x.layers.enable(0); lit.push(x); }
      const own = (x.userData.poche ? x.parent : x)?.userData.planes || [];
      for (const y of [x.material, x.userData.occluder].flat()) for (const p of y?.clippingPlanes || []) if (!own.includes(p) && !cuts.has(p)) { cuts.set(p, p.clone()); p.normal.set(0, -1, 0); p.constant = 1e6; }
    }
    scene.add(faces); faces.updateMatrixWorld(true);
    if (rt.width !== W || rt.height !== H) rt.setSize(W, H);
    try {
      halftone.scene(scene, cam, { masked: true, origin: mid, pxPerFt, to: rt });
      for (const _ of outline.passes(scene, cam, { pxPerFt, target: mid, origin: mid, to: rt, cast: true }));
      halftone.sheet(rt); outline.lay(rt);
    } finally {
      faces.removeFromParent(); renderer.setRenderTarget(null); renderer.clippingPlanes = was;
      for (const x of hidden) x.visible = true; for (const x of lit) x.layers.disable(0); for (const [p, q] of cuts) p.copy(q);
    }
    if (px?.length !== W * H * 4) { px = new Uint8Array(W * H * 4); img = new ImageData(W, H); }
    renderer.readRenderTargetPixels(rt, 0, 0, W, H, px); const row = W * 4;
    for (let y = 0; y < H; y++) img.data.set(px.subarray((H - 1 - y) * row, (H - y) * row), y * row); // read from the bottom up
    for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
    return true;
  }

  // the picture as it is `now`, seen from `dir`: drawn again only when the thing or the view has moved. True if it was
  function draw(dir, now) {
    if (!it) return false; it.since ??= now;
    const t = still ? 1 : Math.min(1, (now - it.since) / SWING.ms), swing = SWING.from * (1 - t) ** 3;
    way.copy(dir).applyAxisAngle(up, swing - it.turn);
    if (it.drawn && it.drawn.angleTo(way) < 1e-3 && !(it.moves && now - it.at >= MOVES)) return false;
    const { canvas } = it, dpr = renderer.getPixelRatio(), k = Math.max(SHARP, dpr), W = Math.round((canvas.clientWidth || SIZE[0]) * k), H = Math.round((canvas.clientHeight || SIZE[1]) * k);
    if (!render(way, W, H, dpr)) return false;
    if (it.person && !it.body) { // a figure fills less of its sprite than the sprite's own size says: look once, then come close
      const [x, y, w, h] = trim(img.data, W, H), ft = (cam.top - cam.bottom) / H, l = cam.left + x * ft, top = cam.top - y * ft; it.body = [l, l + w * ft, top - h * ft, top]; render(way, W, H, dpr);
    }
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    canvas.getContext('2d').putImageData(img, 0, 0); it.drawn = (it.drawn || new THREE.Vector3()).copy(way); it.at = now; return true;
  }
  return { show, draw, drop, get live() { return !!it; }, get held() { return !!it?.held; } };
}
