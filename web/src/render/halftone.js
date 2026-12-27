// The sheet: the scene renders to a buffer, then a screen pass lays it on opaque textured paper, so stacked
// translucent layers can't let the page show through. Earth (layer 3) is drawn as earth: stones in soil, bedding in
// rock, pinned to the drawing; modelled surfaces stay flat.
import * as THREE from 'three';
import { NOISE, handOf } from './noise.js';

const FRAG = `uniform sampler2D tScene, tMask; uniform float useMask; uniform float unit, strength, dpr, H, grain; uniform vec2 pin; uniform vec3 paper, ink; varying vec2 vUv;
  ${NOISE}
  float tooth(vec2 p){ return 0.5 * vnoise(p / 2.2) + 0.3 * vnoise(p / 1.1 + 7.0) + 0.2 * vnoise(p / 9.0 + 3.0); }
  // soil: stones of a few sizes scattered in fine grit
  float soil(vec2 p){
    float l = 0.0;
    for (int k = 0; k < 2; k++) { vec2 q = p * (k == 0 ? 1.1 : 2.7) + float(k) * 31.0, i = floor(q), f = fract(q) - 0.5; float h = hash21(i); if (h > 0.45) { vec2 e = f - 0.28 * (vec2(hash21(i + 3.0), hash21(i + 8.0)) - 0.5); float t = h * 40.0; e = mat2(cos(t), sin(t), -sin(t), cos(t)) * e * vec2(1.0, 1.5); float r = 0.13 + 0.16 * hash21(i + 5.0) + 0.03 * vnoise(q * 6.0); l = max(l, smoothstep(0.035, 0.0, abs(length(e) - r)) * smoothstep(-0.5, 0.4, e.x + e.y + vnoise(q * 3.0))); } }
    vec2 g = floor(p * 9.0); return max(l, step(0.93, hash21(g)) * smoothstep(0.3, 0.12, length(fract(p * 9.0) - 0.5)));
  }
  // rock: broken bedding lines, a few cracks across them
  float rock(vec2 p){
    float y = p.y * 1.3 + 1.6 * vnoise(p * vec2(0.18, 0.4)) + 0.25 * vnoise(p * 1.7), l = smoothstep(0.07, 0.02, abs(fract(y) - 0.5)) * smoothstep(0.42, 0.55, vnoise(vec2(p.x * 0.7, floor(y) * 7.3)));
    float x = p.x * 0.45 + 0.8 * vnoise(p * vec2(0.5, 1.4) + 40.0); return max(l, smoothstep(0.03, 0.008, abs(fract(x) - 0.5)) * smoothstep(0.6, 0.7, vnoise(vec2(floor(x) * 5.1, p.y * 0.8))));
  }
  void main(){
    vec4 c = texture2D(tScene, vUv);
    float earth = texture2D(tMask, vUv).r * useMask;
    if (earth > 0.0) { vec2 p = (gl_FragCoord.xy - pin) / unit; c.rgb = mix(c.rgb, ink, strength * earth * (c.r > c.b ? soil(p) : rock(p * 1.8))); }
    vec2 css = vec2(gl_FragCoord.x, H - gl_FragCoord.y) / dpr;
    // composite in display space, the way the browser did when the canvas was transparent
    gl_FragColor = vec4(sRGBTransferOETF(vec4(c.rgb, 1.0)).rgb + paper * (1.0 - c.a), 1.0);
    // paper tooth, lit from the upper left like the drawing
    if (grain > 0.0) gl_FragColor.rgb *= 1.0 + 0.06 * (tooth(css) - tooth(css + 1.2));
  }`;

export function createHalftone(renderer, { samples = 4, strength = 0.4, paper = '#ededeb', ink = '#1f2550' } = {}) {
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
