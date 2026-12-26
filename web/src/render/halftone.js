// The sheet: the scene renders to a buffer, then a screen pass lays it on opaque textured paper, so stacked
// translucent layers can't let the page show through. Earth (layer 3) also takes a 45° dot screen, like a printed
// section; modelled surfaces stay flat.
import * as THREE from 'three';
import { NOISE } from './noise.js';

const FRAG = `uniform sampler2D tScene, tMask; uniform float useMask; uniform float cell, strength, dpr, H; uniform vec3 paper; varying vec2 vUv;
  ${NOISE}
  float tooth(vec2 p){ return 0.5 * vnoise(p / 2.2) + 0.3 * vnoise(p / 1.1 + 7.0) + 0.2 * vnoise(p / 9.0 + 3.0); }
  void main(){
    vec4 c = texture2D(tScene, vUv);
    float lum = dot(sqrt(c.rgb / max(c.a, 1e-3)), vec3(0.299, 0.587, 0.114));
    float tone = smoothstep(0.97, 0.55, lum) * smoothstep(0.05, 0.25, lum) * texture2D(tMask, vUv).r * useMask;
    vec2 p = mat2(0.7071, -0.7071, 0.7071, 0.7071) * gl_FragCoord.xy / cell;
    float d = length(fract(p) - 0.5);
    float r = 0.48 * sqrt(tone);
    float dotv = 1.0 - smoothstep(r - 0.12, r + 0.12, d);
    c.rgb *= 1.0 - strength * dotv * tone * c.a;
    vec2 css = vec2(gl_FragCoord.x, H - gl_FragCoord.y) / dpr;
    // composite in display space, the way the browser did when the canvas was transparent
    gl_FragColor = vec4(linearToOutputTexel(vec4(c.rgb, 1.0)).rgb + paper * (1.0 - c.a), 1.0);
    // paper tooth, lit from the upper left like the drawing
    gl_FragColor.rgb *= 1.0 + 0.06 * (tooth(css) - tooth(css + 1.2));
  }`;

export function createHalftone(renderer, { cell = 4.5, strength = 0.22, paper = '#ededeb' } = {}) {
  const rt = new THREE.WebGLRenderTarget(2, 2, { samples: 4, colorSpace: THREE.SRGBColorSpace });
  // mask: only objects on layer 3 (earth, poché) take the dots when `masked` is on
  const maskRT = new THREE.WebGLRenderTarget(2, 2, { samples: 4 }), white = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  const mat = new THREE.ShaderMaterial({
    uniforms: { tScene: { value: rt.texture }, tMask: { value: maskRT.texture }, useMask: { value: 0 }, cell: { value: cell }, strength: { value: strength }, dpr: { value: 1 }, H: { value: 1 }, paper: { value: new THREE.Color(paper).convertLinearToSRGB() } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: FRAG, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const size = new THREE.Vector2();
  return {
    mat,
    render(scene, camera, masked = false) {
      renderer.getDrawingBufferSize(size);
      if (rt.width !== size.x || rt.height !== size.y) { rt.setSize(size.x, size.y); maskRT.setSize(size.x, size.y); }
      mat.uniforms.useMask.value = masked ? 1 : 0;
      if (masked) {
        const bg = scene.background; scene.background = null; scene.overrideMaterial = white; camera.layers.set(3);
        renderer.setRenderTarget(maskRT); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(scene, camera);
        camera.layers.set(0); scene.overrideMaterial = null; scene.background = bg;
      }
      mat.uniforms.cell.value = cell * renderer.getPixelRatio(); mat.uniforms.dpr.value = renderer.getPixelRatio(); mat.uniforms.H.value = size.y;
      renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear();
      renderer.render(scene, camera);
      renderer.setRenderTarget(null); renderer.clear();
      renderer.render(quad, cam);
    },
  };
}
