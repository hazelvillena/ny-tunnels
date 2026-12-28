// The wave: fine rings that ease out over a floor from where you clicked, like a drop in still water, and keep coming,
// slower, until you arrive. They lie on the floor and end where it ends; behind a column or a train they are faint.
import * as THREE from 'three';
import { T } from '../theme.js';

const LIFE = 1.8, REST = 0.35, RADIUS = { tap: 26, go: 52 }; // s a drop's rings last; s between drops while you travel; css px
const FRAG = /* glsl */`
  uniform float uT, uPx, uFade; uniform vec3 uColor; uniform vec4 uOn; varying vec2 vP, vFloor;
  void main() {
    if (vFloor.x < uOn.x || vFloor.y < uOn.y || vFloor.x > uOn.z || vFloor.y > uOn.w) discard;
    float d = length(vP), px = fwidth(d), a = 0.0; if (d > 1.0) discard;
    for (int i = 0; i < 3; i++) {
      float t = clamp((uT - float(i) * 0.14) / 0.72, 0.0, 1.0); if (t <= 0.0 || t >= 1.0) continue;
      float r = 0.96 * sin(t * 1.5708), k = pow(1.0 - t, 1.1) * (1.0 - float(i) * 0.25);
      a = max(a, (1.0 - smoothstep(0.45 * uPx, 0.45 * uPx + 1.0, abs(d - r) / px)) * k);          // the pen line, 1 px
      a = max(a, 0.16 * k * smoothstep(r - 0.3, r, d) * step(d, r));                                // the wash it pushes ahead of it
    }
    a = max(a, (1.0 - smoothstep(2.2 * uPx, 2.2 * uPx + 1.0, 1.4 * d / length(vec2(length(dFdx(vP)), length(dFdy(vP)))))) * (1.0 - smoothstep(0.5, 0.95, uT))); // where it fell
    if (a < 0.004) discard;
    gl_FragColor = vec4(uColor, a * uFade);
    #include <colorspace_fragment>
  }`;
const VERT = `uniform vec3 uAt; uniform float uR; varying vec2 vP, vFloor;
  void main() { vP = position.xz; vFloor = vec2(uAt.x + vP.x * uR, -uAt.z - vP.y * uR); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const ALL = [-1e9, -1e9, 1e9, 1e9];

// the ring you stand in, ft: a fine line round a faint wash
export function footRing() {
  const g = new THREE.Group(), flat = (geo, opacity) => { const m = new THREE.Mesh(geo.rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: T.accent, transparent: true, opacity, depthWrite: false })); m.position.y = 0.1; g.add(m); };
  flat(new THREE.CircleGeometry(1.7, 48), 0.18); flat(new THREE.RingGeometry(1.7, 1.86, 48), 1);
  return g;
}

export function createWaves(root, { still = false } = {}) {
  const geo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), live = [];
  // `on`: the floor's rect [u0, v0, u1, v1]
  function send(at, { kind = 'tap', hold = false, on = ALL } = {}) {
    const uniforms = { uT: { value: 0 }, uPx: { value: 1 }, uR: { value: 1 }, uAt: { value: at.clone() }, uOn: { value: new THREE.Vector4(...on) }, uColor: { value: new THREE.Color(T.accent) } };
    const g = new THREE.Group(); g.position.copy(at); g.position.y += 0.12;
    for (const [depthFunc, fade] of [[THREE.LessEqualDepth, 1], [THREE.GreaterDepth, 0.3]]) {
      const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { ...uniforms, uFade: { value: fade } }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, depthFunc }));
      m.renderOrder = 6; g.add(m);
    }
    root.add(g);
    const w = { g, u: uniforms, r: RADIUS[kind], t: 0, hold, done() { w.hold = false; } };
    live.push(w); return w;
  }
  const drop = w => { root.remove(w.g); for (const m of w.g.children) m.material.dispose(); };
  // `pxPerFt` css px to a foot
  function step(dt, pxPerFt, dpr) {
    for (let i = live.length - 1; i >= 0; i--) {
      const w = live[i]; w.t += dt;
      if (w.t > LIFE) { if (!w.hold) { drop(w); live.splice(i, 1); continue; } w.t = -REST; }
      w.u.uT.value = still ? 0.45 : Math.max(0, w.t / LIFE); // reduced motion: rings that stand still, then go
      w.u.uPx.value = dpr; w.u.uR.value = w.r / pxPerFt; w.g.scale.setScalar(w.r / pxPerFt);
    }
  }
  return { send, step, dispose() { live.forEach(drop); geo.dispose(); live.length = 0; } };
}
