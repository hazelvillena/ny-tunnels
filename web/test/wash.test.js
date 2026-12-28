// How we know: the wash reaches a surface whichever came first, it or the fade a part comes into view with.
import { it, expect } from 'vitest';
import * as THREE from 'three';
import { ditherFade } from '../src/render/dither.js';
import { wash } from '../src/render/wash.js';

const FRAG = '#include <clipping_planes_fragment>\n#include <opaque_fragment>';
const steps = { wash: m => wash(m, 'sourced', 'all'), fade: m => ditherFade(m, { value: 0.5 }) };
for (const order of [['wash', 'fade'], ['fade', 'wash']]) it(`${order[0]} then ${order[1]}: both are in the shader`, () => {
  const m = new THREE.MeshBasicMaterial(), sh = { uniforms: {}, fragmentShader: FRAG }; for (const s of order) steps[s](m);
  m.onBeforeCompile(sh); expect(Object.keys(sh.uniforms).sort()).toEqual(['uFade', 'uWash']);
  expect(sh.fragmentShader).toContain('uWash.a'); expect(sh.fragmentShader).toContain('bayer4(gl_FragCoord.xy)');
  expect(m.customProgramCacheKey()).toMatch(/wash/); expect(m.customProgramCacheKey()).toMatch(/dither/);
});
