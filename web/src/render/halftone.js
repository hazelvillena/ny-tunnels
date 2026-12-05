// Soft halftone: the scene renders to a buffer, then a screen pass darkens mid-tones with
// 45° dots, like a printed drawing. Paper (light) and ink (dark) stay clean.
import * as THREE from 'three';

const FRAG = `uniform sampler2D tScene; uniform float cell, strength; varying vec2 vUv;
  void main(){
    vec4 c = texture2D(tScene, vUv);
    float lum = dot(sqrt(c.rgb / max(c.a, 1e-3)), vec3(0.299, 0.587, 0.114));
    float tone = smoothstep(0.97, 0.55, lum) * smoothstep(0.05, 0.25, lum);
    vec2 p = mat2(0.7071, -0.7071, 0.7071, 0.7071) * gl_FragCoord.xy / cell;
    float d = length(fract(p) - 0.5);
    float r = 0.48 * sqrt(tone);
    float dotv = 1.0 - smoothstep(r - 0.12, r + 0.12, d);
    c.rgb *= 1.0 - strength * dotv * tone * c.a;
    gl_FragColor = c;
    #include <colorspace_fragment>
  }`;

export function createHalftone(renderer, { cell = 4.5, strength = 0.22 } = {}) {
  const rt = new THREE.WebGLRenderTarget(2, 2, { samples: 4, colorSpace: THREE.SRGBColorSpace });
  const mat = new THREE.ShaderMaterial({
    uniforms: { tScene: { value: rt.texture }, cell: { value: cell }, strength: { value: strength } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: FRAG, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const size = new THREE.Vector2();
  return {
    mat,
    render(scene, camera) {
      renderer.getDrawingBufferSize(size);
      if (rt.width !== size.x || rt.height !== size.y) rt.setSize(size.x, size.y);
      mat.uniforms.cell.value = cell * renderer.getPixelRatio();
      renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear();
      renderer.render(scene, camera);
      renderer.setRenderTarget(null); renderer.clear();
      renderer.render(quad, cam);
    },
  };
}
