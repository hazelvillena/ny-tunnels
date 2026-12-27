// The wave: rings that spread over a floor from where you clicked, and stay, slower, until you arrive. Drawn in the
// floor's own plane at a constant size on screen, so it reads at any zoom; where you are
// going shows through a train in front of it.
import * as THREE from 'three';
import { T } from '../theme.js';

const LIFE = 1.1, BEAT = 1.6, RADIUS = { tap: 22, go: 64 }; // s for one wave; s between waves while you travel; css px
const FRAG = /* glsl */`
  uniform float uT, uPx; uniform vec3 uInk, uAccent; varying vec2 vP;
  // a pen line of w px at radius r (0 to 1 of the quad), the same width all the way round
  float ring(float d, float r, float w) { return 1.0 - smoothstep(w * 0.5, w * 0.5 + 1.0, abs(d - r) / fwidth(d)); }
  void main() {
    float d = length(vP); if (d > 1.0) discard;
    vec4 c = vec4(uAccent, (1.0 - smoothstep(0.0, 0.35, uT)) * (1.0 - smoothstep(0.1, 0.12, d)));
    for (int i = 0; i < 3; i++) {
      float t = clamp((uT - float(i) * 0.16) / 0.68, 0.0, 1.0); if (t <= 0.0 || t >= 1.0) continue;
      float a = ring(d, 0.97 * (1.0 - pow(1.0 - t, 2.5)), (i == 0 ? 3.0 : 1.75) * uPx) * (1.0 - t * t);
      c = mix(c, vec4(i == 1 ? uInk : uAccent, 1.0), a * step(c.a, a)); c.a = max(a, c.a * step(a, c.a));
    }
    if (c.a < 0.01) discard;
    gl_FragColor = c;
    #include <colorspace_fragment>
  }`;

// the ring you stand in, ft
export function footRing() {
  const m = new THREE.Mesh(new THREE.RingGeometry(1.5, 2, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: T.accent }));
  m.position.y = 0.1; return m;
}

export function createWaves(root, { still = false } = {}) {
  const geo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), live = [];
  function send(at, { kind = 'tap', hold = false } = {}) {
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uPx: { value: 1 }, uInk: { value: new THREE.Color(T.ink) }, uAccent: { value: new THREE.Color(T.accent) } },
      vertexShader: 'varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: FRAG, transparent: true, depthWrite: false, depthTest: kind !== 'go', side: THREE.DoubleSide,
    }));
    m.position.copy(at); m.position.y += 0.12; m.renderOrder = 6; root.add(m);
    const w = { m, r: RADIUS[kind], t: 0, hold, done() { w.hold = false; } };
    live.push(w); return w;
  }
  // `pxPerFt` css px to a foot
  function step(dt, pxPerFt, dpr) {
    for (let i = live.length - 1; i >= 0; i--) {
      const w = live[i], u = w.m.material.uniforms; w.t += dt;
      if (w.t > LIFE && !w.hold) { root.remove(w.m); w.m.material.dispose(); live.splice(i, 1); continue; }
      if (w.t > BEAT) w.t -= BEAT;
      u.uT.value = still ? 0.3 : Math.min(1, w.t / LIFE); // reduced motion: rings that stand still, then go
      u.uPx.value = dpr; w.m.scale.setScalar(w.r / pxPerFt);
    }
  }
  return { send, step, dispose() { for (const w of live) w.m.material.dispose(); geo.dispose(); live.length = 0; } };
}
