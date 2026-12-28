import { expect, it } from 'vitest';
import { ditherFade } from '../src/render/dither.js';

it('fades a material two meshes share once, over the patch it already had', () => {
  const mat = { onBeforeCompile: sh => { sh.fragmentShader += '\n// wash'; } }, a = { value: 1 }, b = { value: 0.5 };
  ditherFade(ditherFade(mat, a), b);
  const sh = { uniforms: {}, fragmentShader: '#include <clipping_planes_fragment>' }; mat.onBeforeCompile(sh);
  expect(sh.fragmentShader.match(/uniform float uFade/g)).toHaveLength(1);
  expect(sh.fragmentShader).toContain('// wash');
  expect(sh.uniforms.uFade).toBe(b);
});
