// What you pressed, as a thing you could pick up: that thing alone on paper, seen from the same corner as the drawing and
// drawn by the same hand (halftone.js, outline.js). It is whole when it fits; of a long one (a wall, a track, a platform)
// you get a clean square piece round the spot you pressed. Nothing beside it, behind it or on it is in the picture.
import * as THREE from 'three';
import { T } from '../theme.js';

const PX = 400, WHOLE = 80, LEAST = 10, MOST = 20; // px a side; ft: the longest thing shown whole (a 75 ft car); the side of a piece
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
  for (const first of [...next.keys()]) while (next.get(first)?.length) {
    const loop = []; let at2 = first; do { const s = next.get(at2)?.pop(); if (!s) break; loop.push(s[0]); at2 = key(s[1]); } while (at2 !== first);
    if (at2 !== first || loop.length < 3) continue; // an open sheet has no inside
    path.moveTo(...loop[0]); for (const q of loop.slice(1)) path.lineTo(...q); path.currentPath.closePath();
  }
  if (!path.subPaths.length) return null;
  const outer = path.subPaths.reduce((a, b) => (Math.abs(THREE.ShapeUtils.area(b.getPoints())) > Math.abs(THREE.ShapeUtils.area(a.getPoints())) ? b : a)), f = new THREE.ShapeGeometry(path.toShapes(THREE.ShapeUtils.isClockWise(outer.getPoints()) === false)), q = f.attributes.position;
  for (let i = 0; i < q.count; i++) { const o = []; o[i1] = q.getX(i); o[i2] = q.getY(i); o[k] = at; q.setXYZ(i, ...o); }
  f.computeVertexNormals(); return f;
}

// [x, y, w, h] of what is drawn in a picture of `n` by `n` pixels: the part that is not the paper of its first pixel
export function trim(data, n, pad = 6) {
  let x0 = n, y0 = n, x1 = -1, y1 = -1;
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i += 4) if (Math.abs(data[i] - data[0]) + Math.abs(data[i + 1] - data[1]) + Math.abs(data[i + 2] - data[2]) > 24) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = y; }
  if (x1 < 0) return [0, 0, n, n];
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); return [x0, y0, Math.min(n, x1 + 1 + pad) - x0, Math.min(n, y1 + 1 + pad) - y0];
}

const drawn = o => o.isMesh && !o.isLineSegments2 && !o.userData.poche && !!o.geometry?.attributes.position;
const under = (o, m) => { for (let q = m; q; q = q.parent) if (q === o) return true; return false; };
const carOf = o => { for (const { mesh } of o.userData.part?.train?.cars || []) if (under(mesh, o)) return mesh; return null; };
// two lengths of one straight wall: the same across, end to end
const inLine = (a, b) => K.filter((_, i) => Math.abs(a.min[i] - b.min[i]) < TOUCH && Math.abs(a.max[i] - b.max[i]) < TOUCH).length > 1;
const nameOf = o => (o.userData.info || o.userData.part?.info)?.t;

// the thing a press on `o` means: { frame: its own axes, box: its extent in them, meshes: what draws it }. `along`: the axes of
// the track where it curves, to look only at what is near and square to it
export function thingOf(o, { faceIndex = null, instanceId = null } = {}, along = null) {
  if (o.isSprite) { const p = o.getWorldPosition(new THREE.Vector3()), r = o.getWorldScale(new THREE.Vector3()).y * 0.6; return { frame: new THREE.Matrix4().setPosition(p), box: { min: [-r, -r, -r], max: [r, r, r] }, meshes: [o] }; }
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

export function createItem({ renderer, scene, halftone, outline, detail }) {
  const rt = new THREE.WebGLRenderTarget(PX, PX), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 600), px = new Uint8Array(PX * PX * 4);
  const canvas = document.createElement('canvas'), white = new THREE.MeshBasicMaterial({ color: T.cut, side: THREE.DoubleSide }), v = new THREE.Vector3();
  // `hit`: what the press met, or the floor under it; `dir`: where you look from; `along`: the axes of the track there, if it curves
  return function take(hit, dir, along = null) {
    let { frame, box, meshes, rows } = thingOf(hit.object, hit); const bends = along && Math.max(...box.min.map((v, i) => box.max[i] - v)) > WHOLE;
    if (bends) ({ frame, box, meshes, rows } = thingOf(hit.object, hit, along));
    const { min, max } = pieceOf(box, v.copy(hit.point).applyMatrix4(frame.clone().invert()).toArray(), bends ? 0 : WHOLE, rows);
    const was = renderer.clippingPlanes, hidden = [], lit = [], cuts = new Map(), keep = new Set();
    renderer.clippingPlanes = AXES.flatMap((n, i) => [new THREE.Plane(new THREE.Vector3(...n), SKIN - min[i]), new THREE.Plane(new THREE.Vector3(...n).negate(), max[i] + SKIN)]).map(p => p.applyMatrix4(frame));
    // the corners of the piece, as you see them, fill the picture
    const mid = new THREE.Vector3(...min).add(v.set(...max)).multiplyScalar(0.5).applyMatrix4(frame); cam.position.copy(mid).addScaledVector(dir, 300); cam.lookAt(mid); cam.updateMatrixWorld();
    let half = 0; for (let i = 0; i < 8; i++) { v.set(...[0, 1, 2].map(a => (i >> a & 1 ? max : min)[a])).applyMatrix4(frame).applyMatrix4(cam.matrixWorldInverse); half = Math.max(half, Math.abs(v.x), Math.abs(v.y)); }
    half *= 1.06; Object.assign(cam, { left: -half, right: half, top: half, bottom: -half }); cam.updateProjectionMatrix();
    const pxPerFt = PX / (2 * half); detail(cam, pxPerFt);
    // only the thing itself, and none of the cut the drawing is showing: the insides it would open are white, edged in ink
    for (const m of meshes) { m.traverse(o => keep.add(o)); for (let q = m.parent; q; q = q.parent) keep.add(q); }
    scene.traverse(o => { if (o.visible && !keep.has(o)) { o.visible = false; hidden.push(o); } });
    for (const m of meshes) m.traverse(o => {
      if (o.userData.poche && !o.layers.isEnabled(0)) { o.layers.enable(0); lit.push(o); }
      const own = (o.userData.poche ? o.parent : o).userData.planes || [];
      for (const x of [o.material, o.userData.occluder].flat()) for (const p of x?.clippingPlanes || []) if (!own.includes(p) && !cuts.has(p)) { cuts.set(p, p.clone()); p.normal.set(0, -1, 0); p.constant = 1e6; }
    });
    // a solid cut open is shut again with a flat white face on each side you can see
    const faces = new THREE.Group(), back = frame.clone().invert(), M = new THREE.Matrix4(), look = v.copy(dir).transformDirection(back).toArray(); faces.matrixAutoUpdate = false; faces.matrix.copy(frame); scene.add(faces);
    for (let k = 0; k < 3; k++) {
      const far = look[k] > 0, at = far ? max[k] + SKIN - 0.01 : min[k] - SKIN + 0.01; if (far ? box.max[k] < at : box.min[k] > at) continue;
      for (const m of meshes) if (drawn(m) && !m.isInstancedMesh) { const f = faceOf(m.geometry, M.multiplyMatrices(back, m.matrixWorld), k, at); if (f) { const x = new THREE.Mesh(f, white); x.layers.mask = m.layers.mask; faces.add(x); } }
    }
    faces.updateMatrixWorld(true);
    halftone.scene(scene, cam, { masked: true, origin: mid, pxPerFt, to: rt });
    for (const _ of outline.passes(scene, cam, { pxPerFt, target: mid, origin: mid, to: rt, cast: true }));
    halftone.sheet(rt); outline.lay(rt);
    renderer.readRenderTargetPixels(rt, 0, 0, PX, PX, px); renderer.setRenderTarget(null);
    faces.removeFromParent(); for (const x of faces.children) x.geometry.dispose();
    renderer.clippingPlanes = was; for (const o of hidden) o.visible = true; for (const o of lit) o.layers.disable(0); for (const [p, q] of cuts) p.copy(q);
    canvas.width = canvas.height = PX;
    const g = canvas.getContext('2d'), img = g.createImageData(PX, PX), row = PX * 4; // read from the bottom up
    for (let y = 0; y < PX; y++) img.data.set(px.subarray((PX - 1 - y) * row, (PX - y) * row), y * row);
    for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
    const [x, y, w, h] = trim(img.data, PX); canvas.width = w; canvas.height = h;
    g.putImageData(img, -x, -y); return canvas.toDataURL('image/webp', 0.9);
  };
}
