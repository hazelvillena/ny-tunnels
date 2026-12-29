// Kit geometry helpers (detail system). Spec frame (u, v, z) in feet maps to three as (u, z, -v).
// Faces take the three-tone shade from their normal; outlines come from the screen-space pass, so kit
// parts carry no mesh edges of their own.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// [brightness, lavender mix] for +x -x +y -y +z -z: tops full, sides a step darker. Only neutrals turn lavender in the
// shade: a colour keeps its hue and goes deeper, so what is coloured stays vivid (docs/visual-language.md)
export const SHADE = [[0.72, 0.2], [0.72, 0.2], [1.0, 0], [0.55, 0.4], [0.9, 0.08], [0.9, 0.08]];
const LAV = new THREE.Color('#8f87b5');
export function toned(color, [k, l], out = new THREE.Color()) {
  out.set(color); const hi = Math.max(out.r, out.g, out.b), chroma = hi ? 1 - Math.min(out.r, out.g, out.b) / hi : 0;
  return out.lerp(LAV, l * (1 - Math.min(1, chroma * 1.4))).multiplyScalar(k);
}
export const V = (u, v, z) => new THREE.Vector3(u, z, -v);
// ft: how far a solid sits off the one it rests on, so no two faces share a plane (coplanar faces fight in every pass)
export const SEAT = 0.05;
export const FLOOR_T = 1.5; // ft: a hall's floor slab
export const ISO = new THREE.Vector3(1, 1, 1); // true isometric: 35.26° down, 45° to the station grid
const tmp = new THREE.Color(), n = new THREE.Vector3();
export function toneFor(nx, ny, nz) {
  const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
  return ay >= ax && ay >= az ? (ny > 0 ? SHADE[2] : SHADE[3]) : ax >= az ? SHADE[nx > 0 ? 0 : 1] : SHADE[nz > 0 ? 4 : 5];
}

// flat-shaded vertex colours from face normals
export function shaded(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  const c = new THREE.Color(color), nm = g.attributes.normal, col = new Float32Array(nm.count * 3);
  for (let i = 0; i < nm.count; i++) {
    n.fromBufferAttribute(nm, i);
    toned(c, toneFor(n.x, n.y, n.z), tmp); col.set([tmp.r, tmp.g, tmp.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
  return g;
}

export const solidMat = () => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });

// merge shaded pieces into one mesh: [[geometry, color], ...]
export function solid(pieces) {
  const m = new THREE.Mesh(mergeGeometries(pieces.map(([g, c]) => shaded(g, c))), solidMat());
  m.userData.kit = true;
  return m;
}

// rods and rails thinner than the pen: drawn as a line in their own colour, with no ink round them
export const fine = pieces => { const m = solid(pieces); m.userData.fine = true; return m; };

// box in spec coordinates
export function boxGeo(u0, u1, v0, v1, z0, z1) {
  const g = new THREE.BoxGeometry(u1 - u0, z1 - z0, v1 - v0);
  g.translate((u0 + u1) / 2, (z0 + z1) / 2, -(v0 + v1) / 2);
  return g;
}

// a 2D cross-section [[across, up], ...] extruded `len` ft along the run. Run axis 'u' or 'v'; the section's
// `across` runs along the other axis. Origin: (u, v, z) of the run's start, centre of the section.
export function extrude(section, len, axis, u, v, z) {
  const flip = axis === 'v' ? -1 : 1; // rotations only (no mirroring), so faces keep their winding
  const shape = new THREE.Shape(section.map(([x, y]) => new THREE.Vector2(x * flip, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false, curveSegments: 6 });
  g.rotateY(axis === 'u' ? Math.PI / 2 : Math.PI); // 'u': run +x, across +v; 'v': run -z (+v), across +u
  g.translate(u, z, -v);
  return g;
}

// a round bar between two spec points (handrails, posts)
export function bar(a, b, r = 0.0625, seg = 6) {
  const A = V(...a), B = V(...b), d = B.clone().sub(A), L = d.length();
  const g = new THREE.CylinderGeometry(r, r, L, seg, 1);
  g.translate(0, L / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate(A.x, A.y, A.z);
  return g;
}
