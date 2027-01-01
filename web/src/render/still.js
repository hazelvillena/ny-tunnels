// Pieces that never move, joined: in the outline's passes a wall is only an id and a normal, so every still piece cut by the
// same planes goes to the graphics chip as one order, not one each. Which pieces show is picked anew for each picture, and
// only those are held there.
import * as THREE from 'three';

const FEWEST = 8; // pieces worth joining
const V = new THREE.Vector3(), M = new THREE.Matrix4(), N = new THREE.Matrix3(), Q = new THREE.Quaternion();

// finds what never moves under `root`. `idOf(mesh)`: its id, the same in every pass; `matFor(mesh)`: its material in them
export function joinStill(root, { idOf, matFor }) {
  const sets = new Map(); root.updateWorldMatrix(true, true);
  root.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o.isLineSegments2 || o.userData.poche || o.userData.car || o.userData.person || !o.geometry.attributes.normal) return;
    const mat = matFor(o); if (!sets.has(mat)) sets.set(mat, []); sets.get(mat).push(o);
  });
  for (const [mat, all] of sets) {
    if (all.length < FEWEST) continue;
    const set = { mat, inv: root.matrixWorld.clone().invert(), at: root.matrixWorld.clone(), all, key: '', way: new THREE.Quaternion(0, 0, 0, 0), last: new THREE.Quaternion(), rank: new Map(), turns: 0, from: new Map(), room: 0 };
    for (const o of all) o.userData.still = { set, o, id: idOf(o), n: o.geometry.index?.count ?? o.geometry.attributes.position.count, at: o.matrixWorld.clone(), geometry: o.geometry, baked: null };
    all[0].geometry.addEventListener('dispose', () => { set.mesh?.geometry.dispose(); set.lit?.geometry.dispose(); set.mesh = set.lit = null; set.room = 0; set.key = ''; }); // goes with the station
  }
}
// is this piece still where it was, as it was?
export const still = o => { const s = o.userData.still; return s && s.geometry === o.geometry && s.at.equals(o.matrixWorld) ? s : null; };

// a piece's corners, in the station's own feet: place and id, and normals
function bake(s) {
  const { position: P, normal: R } = s.geometry.attributes, G = s.geometry.index, at = new Float32Array(4 * s.n), nor = new Int16Array(4 * s.n);
  const flip = M.multiplyMatrices(s.set.inv, s.at).determinant() < 0; N.getNormalMatrix(M);
  for (let k = 0; k < s.n; k++) {
    const j = flip ? k - k % 3 + [0, 2, 1][k % 3] : k, i = G ? G.getX(j) : j;
    V.fromBufferAttribute(P, i).applyMatrix4(M).toArray(at, 4 * k); at[4 * k + 3] = s.id;
    V.fromBufferAttribute(R, i).applyMatrix3(N).normalize().multiplyScalar(32767).round().toArray(nor, 4 * k);
  }
  return { at, nor };
}
function meshOf(set, geo) { const m = new THREE.Mesh(geo, set.mat); m.layers.enableAll(); m.frustumCulled = m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false; m.matrixWorld.copy(set.at); return m; }
const sent = (a, n) => { a.clearUpdateRanges(); a.addUpdateRange(0, n); a.needsUpdate = true; };
const bySet = pieces => { const by = new Map(); for (const p of pieces) { if (!by.has(p.set)) by.set(p.set, []); by.get(p.set).push(p); } return by; };

// the joined meshes that show `pieces` (what still() gave) and nothing else. Where two surfaces lie in one plane the later
// one shows, so pieces go in the order three.js would draw them: nearest first, by their middles. That is worked out again
// once a turn of the camera has come to rest; on the way nobody sees a tie
export function show(pieces, camera) {
  return [...bySet(pieces)].map(([set, ps]) => {
    const way = camera.getWorldQuaternion(Q);
    if (!set.way.equals(way) && (set.last.equals(way) || !set.turns)) {
      const far = new Map(set.all.map(o => { o.geometry.boundingSphere || o.geometry.computeBoundingSphere(); return [o, V.copy(o.geometry.boundingSphere.center).applyMatrix4(o.userData.still.at).project(camera).z]; }));
      set.all.slice().sort((a, b) => far.get(a) - far.get(b) || a.id - b.id).forEach((o, i) => set.rank.set(o, i)); set.way.copy(way); set.turns++;
    }
    set.last.copy(way);
    const key = `${set.turns}:${ps.map(p => p.id).join()}`; if (key === set.key) return set.mesh; set.key = key;
    const total = ps.reduce((n, p) => n + p.n, 0);
    if (total > set.room) {
      set.mesh?.geometry.dispose(); set.lit?.geometry.dispose(); set.lit = null; set.room = Math.ceil(total * 1.25);
      const g = new THREE.BufferGeometry(), at = new THREE.InterleavedBuffer(new Float32Array(4 * set.room), 4).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('position', new THREE.InterleavedBufferAttribute(at, 3, 0)); g.setAttribute('aId', new THREE.InterleavedBufferAttribute(at, 1, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int16Array(4 * set.room), 4, true).setUsage(THREE.DynamicDrawUsage));
      set.mesh = meshOf(set, g);
    }
    const g = set.mesh.geometry, at = g.attributes.position.data, nor = g.attributes.normal; let n = 0; set.from.clear();
    for (const p of ps.sort((a, b) => set.rank.get(a.o) - set.rank.get(b.o))) { p.baked ??= bake(p); at.array.set(p.baked.at, 4 * n); nor.array.set(p.baked.nor, 4 * n); set.from.set(p, n); n += p.n; }
    sent(at, 4 * n); sent(nor, 4 * n); g.setDrawRange(0, n); return set.mesh;
  });
}
// of what show() last gave, only `pieces`: for the light, which passes through some floors
export function part(pieces) {
  return [...bySet(pieces)].map(([set, ps]) => {
    if (ps.length === set.from.size) return set.mesh;
    if (!set.lit) { const g = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'aId']) g.setAttribute(k, set.mesh.geometry.attributes[k]); g.setIndex(new THREE.BufferAttribute(new Uint32Array(set.room), 1).setUsage(THREE.DynamicDrawUsage)); set.lit = meshOf(set, g); set.lit.key = ''; }
    const key = `${set.key}/${ps.map(p => p.id).join()}`; if (key === set.lit.key) return set.lit; set.lit.key = key;
    const { index } = set.lit.geometry; let n = 0; for (const p of ps) { const f = set.from.get(p); if (f !== undefined) for (let k = 0; k < p.n; k++) index.array[n++] = f + k; }
    sent(index, n); set.lit.geometry.setDrawRange(0, n); return set.lit;
  });
}
