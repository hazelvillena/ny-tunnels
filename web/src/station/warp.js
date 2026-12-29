// Lay a station that was built straight on its curve (core/bend.js): long things bend, small things are set down whole
// and turned with it. Runs once, on the finished drawing, before anything is bound to it.
import * as THREE from 'three';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { bent } from '../core/bend.js';

const FACET = 25, SMALL = 12; // ft along the track: the longest edge that follows a curve; what is shorter is not bent

// split every edge longer than `max` ft along z at its middle until none is; both faces of an edge split it alike
export function refine(geo, max) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone(), names = Object.keys(g.attributes), size = names.map(n => g.attributes[n].itemSize), at = names.indexOf('position');
  const old = names.map(n => g.attributes[n]), groups = g.groups.length ? g.groups : [{ start: 0, count: old[at].count, materialIndex: 0 }];
  const out = names.map(() => []), next = [], half = (p, q) => p.map((a, i) => a.map((x, k) => (x + q[i][k]) / 2)), long = (p, q) => Math.abs(p[at][2] - q[at][2]) > max;
  const read = i => old.map((a, n) => Array.from({ length: size[n] }, (_, k) => a.array[i * size[n] + k]));
  const put = (a, b, c) => {
    const [x, y, z] = [long(a, b), long(b, c), long(c, a)], ab = x && half(a, b), bc = y && half(b, c), ca = z && half(c, a);
    if (!x && !y && !z) { for (const p of [a, b, c]) p.forEach((v, n) => out[n].push(...v)); return; }
    if (x && y && z) { put(a, ab, ca); put(ab, b, bc); put(ca, bc, c); put(ab, bc, ca); }
    else if (x && y) { put(ab, b, bc); put(a, ab, bc); put(a, bc, c); } else if (y && z) { put(bc, c, ca); put(b, bc, ca); put(b, ca, a); } else if (z && x) { put(ca, a, ab); put(c, ca, ab); put(c, ab, b); }
    else if (x) { put(a, ab, c); put(ab, b, c); } else if (y) { put(b, bc, a); put(bc, c, a); } else { put(c, ca, b); put(ca, a, b); }
  };
  for (const { start, count, materialIndex } of groups) {
    const from = out[at].length / 3;
    for (let i = start; i < start + count; i += 3) put(read(i), read(i + 1), read(i + 2));
    next.push([from, out[at].length / 3 - from, materialIndex]);
  }
  const r = new THREE.BufferGeometry(); names.forEach((n, k) => r.setAttribute(n, new THREE.Float32BufferAttribute(out[k], size[k])));
  if (g.groups.length) for (const x of next) r.addGroup(...x);
  return r;
}

// `skip`: what moves by itself (trains, you) and finds its own way round the curve
export function warp(root, sp, skip = new Set()) {
  if (!sp) return;
  const M = new THREE.Matrix4(), Q = new THREE.Matrix4(), p = new THREE.Vector3(), n = new THREE.Vector3();
  const turn = ([a, b], h) => [a * Math.cos(h) + b * Math.sin(h), b * Math.cos(h) - a * Math.sin(h)]; // a wall's way out
  const place = o => { const [x, y, h] = bent(sp, o.position.x, -o.position.z); o.position.x = x; o.position.z = -y; o.rotation.y -= h; o.traverse(c => { if (c.userData.wall) c.userData.wall.n = turn(c.userData.wall.n, h); if (c.userData.wallN) c.userData.wallN = turn(c.userData.wallN, h); }); };
  const lay = (a, k, [dx, dz], normal) => { p.fromBufferAttribute(a, k); const [x, y, h] = bent(sp, p.x + dx, -(p.z + dz)); a.setXYZ(k, x, p.y, -y); if (normal) { n.fromBufferAttribute(normal, k); const c = Math.cos(h), s = Math.sin(h); normal.setXYZ(k, n.x * c - n.z * s, n.y, n.x * s + n.z * c); } };
  const bend = q => { const [x, y] = bent(sp, q.x, -q.z); q.set(x, q.y, -y); };
  const size = g => { g.computeBoundingBox(); const { min, max } = g.boundingBox; return Math.max(max.x - min.x, max.z - min.z); };
  function visit(o, off) {
    if (o.isInstancedMesh) {
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); const e = M.elements, [x, y, h] = bent(sp, e[12] + off[0], -(e[14] + off[1])); e[12] = e[14] = 0; Q.makeRotationY(-h).multiply(M); Q.elements[12] = x; Q.elements[14] = -y; o.setMatrixAt(i, Q); }
      o.instanceMatrix.needsUpdate = true; o.boundingSphere = null;
    } else if (o.isLineSegments2) {
      const a = o.geometry.attributes, pts = [];
      for (let i = 0; i < a.instanceStart.count; i++) {
        const s = [a.instanceStart.getX(i), a.instanceStart.getY(i), a.instanceStart.getZ(i)], e = [a.instanceEnd.getX(i), a.instanceEnd.getY(i), a.instanceEnd.getZ(i)], k = Math.max(1, Math.ceil(Math.abs(s[2] - e[2]) / FACET));
        const on = t => { const [x, y] = bent(sp, s[0] + (e[0] - s[0]) * t + off[0], -(s[2] + (e[2] - s[2]) * t + off[1])); return [x, s[1] + (e[1] - s[1]) * t, -y]; };
        for (let j = 0; j < k; j++) pts.push(...on(j / k), ...on((j + 1) / k));
      }
      o.geometry.dispose(); o.geometry = new LineSegmentsGeometry().setPositions(pts); o.computeLineDistances();
    } else if (o.isMesh) {
      o.geometry = refine(o.geometry, FACET);
      const { position: a, normal } = o.geometry.attributes; for (let k = 0; k < a.count; k++) lay(a, k, off, normal);
      o.geometry.computeBoundingSphere(); o.geometry.computeBoundingBox();
      if (o.userData.climb) { bend(o.userData.climb.low); bend(o.userData.climb.high); }
      const h = bent(sp, 0, -off[1])[2]; if (o.userData.wall) o.userData.wall.n = turn(o.userData.wall.n, h); if (o.userData.wallN) o.userData.wallN = turn(o.userData.wallN, h);
    }
    for (const c of o.children) down(c, off);
  }
  function down(o, off) {
    const set = o.position.x || o.position.z || o.rotation.y;
    if (o.isSprite || o.isCSS2DObject || (set && !(o.isMesh && !o.isInstancedMesh && !o.rotation.x && size(o.geometry) > SMALL) && !off[0] && !off[1])) { if (!off[0] && !off[1]) place(o); return; }
    if (o.isMesh && !o.isInstancedMesh && o.rotation.y) { o.geometry = o.geometry.clone().rotateY(o.rotation.y); o.rotation.y = 0; } // a hall's slanted wall
    const next = [off[0] + o.position.x, off[1] + o.position.z]; o.position.x = o.position.z = 0;
    visit(o, next);
  }
  for (const c of root.children) if (!skip.has(c)) down(c, [0, 0]);
}
