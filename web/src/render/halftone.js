// The sheet: the scene renders to a buffer, then a screen pass lays it on opaque textured paper, so stacked
// translucent layers can't let the page show through. Earth (layer 3) is hatched as an engraver would:
// diagonals that hug the work in soil, facets in rock, pinned to the drawing; modelled surfaces stay flat.
import * as THREE from 'three';
import { NOISE, handOf } from './noise.js';

const FRAG = `uniform sampler2D tScene, tMask; uniform float useMask; uniform float unit, strength, dpr, H, grain; uniform vec2 pin; uniform vec3 paper, ink; varying vec2 vUv;
  ${NOISE}
  float tooth(vec2 p){ return 0.5 * vnoise(p / 2.2) + 0.3 * vnoise(p / 1.1 + 7.0) + 0.2 * vnoise(p / 9.0 + 3.0); }
  // earth is drawn as an engraver would, in line work alone: no dots, no stones. w is one css px in the pattern
  // a ruled stroke, broken along its length, that swells and tapers: y in lines, x along them
  float stroke(vec2 q, float len, float thick, float w){
    float row = floor(q.y), x = q.x / len + 13.7 * hash21(vec2(row, 1.0)), f = fract(x), gap = 0.05 + 0.3 * hash21(vec2(floor(x), row)); // where it lifts
    float t = thick * smoothstep(0.0, 0.3, f) * smoothstep(1.0 - gap + 0.02, 0.7 - gap, f);
    return t < 0.02 * thick ? 0.0 : 1.0 - smoothstep(t * 0.5 - 0.35 * w, t * 0.5 + 0.35 * w, abs(fract(q.y) - 0.5));
  }
  // how near the structure or the street is, 0 (a hand away) to 1, ragged from stroke to stroke
  float near(float rag){
    float s = 0.0; vec2 t = dpr / vec2(textureSize(tMask, 0));
    for (int k = 0; k < 8; k++) { float a = 0.785398 * float(k) + 0.39; for (int r = 1; r <= 5; r++) { float d = float(r) / 5.0; if (1.05 - d > s) s = max(s, (1.05 - d) * (1.0 - texture2D(tMask, vUv + vec2(cos(a), sin(a)) * t * 64.0 * d * rag).r)); } }
    return s;
  }
  const vec2 DIAG = vec2(0.70711);
  // soil: a close diagonal hatch that hugs the work and the street and lifts off raggedly, then only short level strokes
  float soil(vec2 p, float px){
    vec2 d = vec2(dot(p, DIAG), dot(p, vec2(-DIAG.x, DIAG.y))) * vec2(1.0, 8.0) + vec2(0.0, 0.25 * vnoise(p * 0.8));
    float n = near(0.65 + 0.9 * hash21(vec2(floor(d.y), 4.0))), a = stroke(d, 1.7, (0.55 + 0.6 * n) * px * 8.0, px * 8.0) * smoothstep(0.02, 0.2, n);
    vec2 q = vec2(p.x, (p.y + 0.12 * vnoise(p * vec2(0.4, 0.6))) * 3.6); float row = floor(q.y), k = floor(q.x / 1.1 + 13.7 * hash21(vec2(row, 1.0)));
    float b = stroke(q, 1.1, 0.7 * px * 3.6, px * 3.6) * step(hash21(vec2(k, row + 17.0)), 0.55 * smoothstep(0.25, 0.7, vnoise(p * vec2(0.22, 0.5) + 5.0)) + 0.08);
    return max(a, b * (1.0 - smoothstep(0.0, 0.12, n)));
  }
  // rock: angular facets, each hatched at its own angle, some left bare; closer hatching near the work
  float rock(vec2 p, float px){
    vec2 q = p * vec2(0.5, 0.72) + 0.12 * vnoise(p * 1.3), c = floor(q), id; float d = 9.0;
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { vec2 n = c + vec2(float(i), float(j)), s = n + 0.1 + 0.8 * vec2(hash21(n + 3.0), hash21(n + 11.0)), v = abs(q - s); float l = max(v.x + 0.35 * v.y, v.y + 0.25 * v.x); if (l < d) { d = l; id = n; } }
    float t = (hash21(id + 5.0) > 0.5 ? 0.95 : -0.6) + 0.5 * (hash21(id) - 0.5), n = near(1.0), k = 5.5 + 1.5 * step(0.5, hash21(id + 9.0));
    float h = stroke(mat2(cos(t), -sin(t), sin(t), cos(t)) * p * vec2(1.0, k), 2.0, (0.65 + 0.6 * n) * px * k, px * k);
    return h * max(step(0.4, hash21(id + 21.0)), smoothstep(0.1, 0.3, n));
  }
  void main(){
    vec4 c = texture2D(tScene, vUv);
    float earth = texture2D(tMask, vUv).r * useMask;
    if (earth > 0.0) { vec2 p = (gl_FragCoord.xy - pin) / unit; float px = dpr / unit; c.rgb = mix(c.rgb, ink, strength * earth * (c.r > c.b ? soil(p, px) : rock(p, px))); }
    vec2 css = vec2(gl_FragCoord.x, H - gl_FragCoord.y) / dpr;
    // composite in display space, the way the browser did when the canvas was transparent
    gl_FragColor = vec4(sRGBTransferOETF(vec4(c.rgb, 1.0)).rgb + paper * (1.0 - c.a), 1.0);
    // paper tooth, lit from the upper left like the drawing
    if (grain > 0.0) gl_FragColor.rgb *= 1.0 + 0.06 * (tooth(css) - tooth(css + 1.2));
  }`;

export function createHalftone(renderer, { samples = 4, strength = 0.6, paper = '#ededeb', ink = '#1f2550' } = {}) {
  const rt = new THREE.WebGLRenderTarget(2, 2, { samples, colorSpace: THREE.SRGBColorSpace });
  // mask: only objects on layer 3 (earth) take the pattern when `masked` is on
  const maskRT = new THREE.WebGLRenderTarget(2, 2, { samples }), white = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  const mat = new THREE.ShaderMaterial({
    uniforms: { tScene: { value: rt.texture }, tMask: { value: maskRT.texture }, useMask: { value: 0 }, unit: { value: 1 }, pin: { value: new THREE.Vector2() }, ink: { value: new THREE.Color(ink) }, strength: { value: strength }, dpr: { value: 1 }, grain: { value: 1 }, H: { value: 1 }, paper: { value: new THREE.Color(paper).convertLinearToSRGB() } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: FRAG, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const size = new THREE.Vector2();
  return {
    mat,
    // the scene, into a buffer the size of `to` (null: the canvas). `origin`: the point its earth pattern is pinned to
    scene(scene, camera, { masked = false, origin = null, pxPerFt = 1, to = null } = {}) {
      if (to) size.set(to.width, to.height); else renderer.getDrawingBufferSize(size);
      if (rt.width !== size.x || rt.height !== size.y) { rt.setSize(size.x, size.y); maskRT.setSize(size.x, size.y); }
      const u = mat.uniforms, dpr = renderer.getPixelRatio();
      u.useMask.value = masked ? 1 : 0; u.dpr.value = dpr; u.H.value = size.y; u.grain.value = to ? 0 : 1; // a picture on the move takes its tooth from the screen (glide.js)
      if (masked) {
        const bg = scene.background; scene.background = null; scene.overrideMaterial = white; camera.layers.set(3);
        renderer.setRenderTarget(maskRT); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(scene, camera);
        camera.layers.set(0); scene.overrideMaterial = null; scene.background = bg;
        const h = handOf(camera, origin, size, dpr, pxPerFt); u.pin.value.copy(h.pin); u.unit.value = h.unit;
      }
      renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear();
      renderer.render(scene, camera);
    },
    // that buffer laid on paper, onto `to`
    sheet(to = null) { renderer.setRenderTarget(to); renderer.clear(); renderer.render(quad, cam); },
  };
}
