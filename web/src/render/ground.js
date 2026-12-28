// The city over the tunnels: its streets at their real widths, its parks and the names of its neighbourhoods
// (pipeline/build_ground.py). Nothing is fetched until you come near enough to see it.
import * as THREE from 'three';
import { DOTS } from './sea.js';

const TILE = 24000; // ft a side: what is off screen is not drawn
// ft of view height each layer starts to show at, and is all there by
export const SEEN = { parks: [90000, 45000], wide: [60000, 26000], streets: [17000, 7500] };
export const shown = ([far, near], sp) => { const k = Math.min(1, Math.max(0, Math.log(far / sp) / Math.log(far / near))); return k * k * (3 - 2 * k); };

// [ft across, x, y, dx, dy, ...] in `unit` ft → [[x, y], ...] in ft
export function points(line, unit, from = 1) {
  const out = []; let x = 0, y = 0;
  for (let i = from; i < line.length; i += 2) { x += line[i]; y += line[i + 1]; out.push([x * unit, y * unit]); }
  return out;
}
const tile = (x, y) => `${Math.floor(x / TILE)},${Math.floor(y / TILE)}`;
// each piece of street a ribbon: its two ends, twice, with the way to its side; a tile of the city at a time
export function ribbons(lines, unit) {
  const tiles = new Map();
  for (const line of lines) {
    const pts = points(line, unit), half = line[0] / 2;
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]], d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!d) continue;
      const ux = (b[0] - a[0]) / d, uy = (b[1] - a[1]) / d, key = tile(...a);
      const t = tiles.get(key) || tiles.set(key, { at: [], side: [], index: [] }).get(key), n = t.at.length / 2;
      // `side`: across the street and past its end by half its width, so corners close
      for (const [p, e] of [[a, -1], [b, 1]]) for (const s of [-1, 1]) { t.at.push(p[0], p[1]); t.side.push(-uy * s + ux * e, ux * s + uy * e, half); }
      t.index.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
    }
  }
  return [...tiles.values()];
}

export function createGround(parent, { street, park, dot }) {
  const uniforms = () => ({ color: { value: new THREE.Color(street) }, ftPx: { value: 1 }, dpr: { value: 1 }, opacity: { value: 0 }, under: { value: 0 } });
  // in a station the city lies behind the drawing, wherever the drawing is
  const place = 'gl_Position = projectionMatrix * viewMatrix * vec4(p.x, 0.0, -p.y, 1.0); if (under > 0.5) gl_Position.z = 0.9999 * gl_Position.w;';
  const roads = () => new THREE.ShaderMaterial({ uniforms: uniforms(), transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec2 at; attribute vec3 side; uniform float ftPx, under; void main(){ vec2 p = at + side.xy * max(side.z, 0.45 * ftPx); ${place} }`,
    fragmentShader: 'uniform vec3 color; uniform float opacity; void main(){ gl_FragColor = vec4(color, opacity);\n#include <colorspace_fragment>\n}' });
  const green = new THREE.ShaderMaterial({ uniforms: { ...uniforms(), color: { value: new THREE.Color(park) }, dot: { value: new THREE.Color(dot) } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec2 at; uniform float under; varying vec2 w; void main(){ vec2 p = at; w = p; ${place} }`,
    fragmentShader: `uniform vec3 color, dot; uniform float ftPx, dpr, opacity; varying vec2 w; ${DOTS}
      void main(){ gl_FragColor = vec4(mix(color, dot, 0.55 * dots(w, 0.09, 4.0)), opacity);\n#include <colorspace_fragment>\n}` });
  const root = new THREE.Group(), layers = { parks: { mat: green, z: 5.1 }, streets: { mat: roads(), z: 5.2 }, wide: { mat: roads(), z: 5.3 } };
  parent.add(root); root.visible = false;
  let asked = null, hoods = [];
  const mesh = (g, box, l) => { g.boundingSphere = box; const m = new THREE.Mesh(g, l.mat); m.renderOrder = l.z; l.group.add(m); };
  const sphere = at => { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (let i = 0; i < at.length; i += 2) { x0 = Math.min(x0, at[i]); x1 = Math.max(x1, at[i]); y0 = Math.min(y0, at[i + 1]); y1 = Math.max(y1, at[i + 1]); } return new THREE.Sphere(new THREE.Vector3((x0 + x1) / 2, 0, -(y0 + y1) / 2), Math.hypot(x1 - x0, y1 - y0) / 2 + 200); };
  for (const l of Object.values(layers)) { l.group = new THREE.Group(); root.add(l.group); }
  const rest = () => new Promise(done => setTimeout(done)); // between pieces, so no frame waits for the whole city
  async function build() {
    const d = await fetch('./data/ground.json').then(r => r.json());
    hoods = d.hoods.sort((a, b) => b.acres - a.acres);
    for (const k of ['wide', 'streets']) for (const t of ribbons(d[k], d.unit)) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('at', new THREE.BufferAttribute(new Float32Array(t.at), 2)); g.setAttribute('side', new THREE.BufferAttribute(new Float32Array(t.side), 3));
      g.setAttribute('position', g.attributes.at); g.setIndex(t.index); mesh(g, sphere(t.at), layers[k]);
      if (layers[k].group.children.length % 12 === 0) await rest();
    }
    const lawns = new Map(); // a tile's parks in one piece
    for (const rings of d.parks) {
      const [outer, ...holes] = rings.map(r => points(r, d.unit, 0).map(p => new THREE.Vector2(...p))), key = tile(outer[0].x, outer[0].y), t = lawns.get(key) || lawns.set(key, { at: [], index: [] }).get(key), n = t.at.length / 2;
      for (const p of [outer, ...holes].flat()) t.at.push(p.x, p.y);
      for (const i of THREE.ShapeUtils.triangulateShape(outer, holes).flat()) t.index.push(n + i);
    }
    for (const { at, index } of lawns.values()) {
      const g = new THREE.BufferGeometry(); g.setAttribute('at', new THREE.BufferAttribute(new Float32Array(at), 2)); g.setAttribute('position', g.attributes.at); g.setIndex(index); mesh(g, sphere(at), layers.parks);
    }
    api.ready = true;
  }
  const api = {
    root, ready: false,
    get hoods() { return hoods; },
    // `k`: how much of it to show; `under`: behind the drawing of a station
    set(sp, ftPx, dpr, k, under) {
      if (!asked && sp < SEEN.parks[0]) asked = build().catch(() => {}); // the map does without
      root.visible = false;
      for (const [name, l] of Object.entries(layers)) {
        const o = shown(SEEN[name], sp) * k, u = l.mat.uniforms; l.group.visible = o > 0.01; root.visible ||= l.group.visible;
        u.opacity.value = o; u.ftPx.value = ftPx; u.dpr.value = dpr; u.under.value = under ? 1 : 0;
      }
    },
  };
  return api;
}
