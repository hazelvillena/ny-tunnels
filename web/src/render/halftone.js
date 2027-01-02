// The sheet: the scene renders to a buffer, then a screen pass lays it on opaque paper, so stacked
// translucent layers can't let the page show through. Earth (layer 3) is ruled
// in one even hatch, heavier near the work, pinned to the drawing; modelled surfaces stay flat.
import * as THREE from 'three';
import { NOISE, PAPER, handOf } from './noise.js';

const FRAG = `uniform sampler2D tScene, tMask; uniform float useMask; uniform float unit, strength, dpr, marks, glides; uniform vec2 pin; uniform vec3 paper, ink; varying vec2 vUv;
  ${NOISE}${PAPER}
  // earth is ruled, as an engraver would: one even hatch, soil leaning one way and rock, closer, the other. The lines
  // never move or scatter; they only swell toward the structure and the street
  float near(){
    float s = 0.0; vec2 t = dpr / vec2(textureSize(tMask, 0));
    for (int k = 0; k < 8; k++) { float a = 0.785398 * float(k) + 0.39; for (int r = 1; r <= 6; r++) { float d = float(r) / 6.0; s += (1.0 - d) * (1.0 - texture2D(tMask, vUv + vec2(cos(a), sin(a)) * t * 56.0 * d).r); } }
    return smoothstep(0.0, 7.0, s);
  }
  // lines every 1/k of a pattern step, wide css px thick. As you zoom in they part, and new ones grow between them, so the spacing never jumps
  float ruled(float y, float k, float wide){
    float px = dpr / unit * k, grow = smoothstep(0.25, 1.0, log2(unit / (45.0 * dpr))), l = 0.0; y *= k;
    for (int i = 0; i < 2; i++) { float w = wide * (i == 0 ? 1.0 : grow), d = abs(fract(y + (i == 0 ? 0.0 : 0.5)) - 0.5) / px; l = max(l, min(w, 1.0) * (1.0 - smoothstep(max(w, 1.0) * 0.5 - 0.5 / dpr, max(w, 1.0) * 0.5 + 0.5 / dpr, d))); }
    return l;
  }
  float hatch(vec2 p, bool stone){
    float n = near(); p.y += 0.02 * (vnoise(p * 1.5) - 0.5); // the hand
    return stone ? ruled((p.x - p.y) * 0.70711, 13.0, 0.4 + 0.5 * n) : ruled((p.x + p.y) * 0.70711, 11.0, 0.26 + 0.6 * n);
  }
  void main(){
    vec4 c = texture2D(tScene, vUv);
    float earth = texture2D(tMask, vUv).r * useMask;
    if (earth > 0.0) { c.rgb = mix(c.rgb, ink, strength * earth * hatch((gl_FragCoord.xy - pin) / unit, c.b > c.r)); }
    // composite in display space, the way the browser did when the canvas was transparent
    // what is see-through lets the paper in: its colour is encoded before it is thinned, or glass turns white
    gl_FragColor = vec4(sRGBTransferOETF(vec4(c.rgb / max(c.a, 0.001), 1.0)).rgb * c.a + paper * (1.0 - c.a), 1.0);
    // the sheet's marks, where nothing is drawn; a picture on the move keeps in its alpha where that is (glide.js)
    float bare = marks * (1.0 - c.a);
    if (glides > 0.0) gl_FragColor.a = 1.0 - bare; else gl_FragColor.rgb = marked(gl_FragColor.rgb, (gl_FragCoord.xy - pin) / unit, unit, dpr, bare);
  }`;

export function createHalftone(renderer, { samples = 4, strength = 0.6, paper = '#ededeb', ink = '#1f2550' } = {}) {
  const rt = new THREE.WebGLRenderTarget(2, 2, { samples, colorSpace: THREE.SRGBColorSpace });
  // mask: only objects on layer 3 (earth) take the pattern when `masked` is on
  const maskRT = new THREE.WebGLRenderTarget(2, 2, { samples }), white = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  const mat = new THREE.ShaderMaterial({
    uniforms: { tScene: { value: rt.texture }, tMask: { value: maskRT.texture }, useMask: { value: 0 }, unit: { value: 1 }, pin: { value: new THREE.Vector2() }, ink: { value: new THREE.Color(ink) }, strength: { value: strength }, dpr: { value: 1 }, marks: { value: 0 }, glides: { value: 0 }, paper: { value: new THREE.Color(paper).convertLinearToSRGB() } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: FRAG, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const size = new THREE.Vector2();
  return {
    mat,
    // the scene, into a buffer the size of `to` (null: the canvas). `origin`: the point its patterns are pinned to. `marks`: is it on a drafting sheet
    scene(scene, camera, { masked = false, marks = false, origin = null, pxPerFt = 1, to = null } = {}) {
      if (to) size.set(to.width, to.height); else renderer.getDrawingBufferSize(size);
      if (rt.width !== size.x || rt.height !== size.y) { rt.setSize(size.x, size.y); maskRT.setSize(size.x, size.y); }
      const u = mat.uniforms, dpr = renderer.getPixelRatio();
      u.useMask.value = masked ? 1 : 0; u.dpr.value = dpr; u.marks.value = marks && u.strength.value ? 1 : 0; // no patterns, no marks: a plate (tools/plates.mjs)
      u.glides.value = to ? 1 : 0;
      if (masked) {
        const bg = scene.background; scene.background = null; scene.overrideMaterial = white; camera.layers.set(3);
        renderer.setRenderTarget(maskRT); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(scene, camera);
        camera.layers.set(0); scene.overrideMaterial = null; scene.background = bg;
      }
      if (origin) { const h = handOf(camera, origin, size, dpr, pxPerFt); u.pin.value.copy(h.pin); u.unit.value = h.unit; }
      renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear();
      renderer.render(scene, camera);
    },
    // that buffer laid on paper, onto `to`
    sheet(to = null) { renderer.setRenderTarget(to); renderer.clear(); renderer.render(quad, cam); },
  };
}
