// Ordered-dither fade: a fading surface keeps a 4x4 Bayer share of its screen pixels instead of turning translucent,
// so it never sorts wrongly or veils what is behind it. Used by people and by kit parts as they come into legibility.
export const BAYER = /* glsl */`float bayer4(vec2 p) { vec2 b = floor(p), h = floor(b * 0.5);
  return fract(dot(h, vec2(0.5, h.y * 0.75))) * 0.25 + fract(dot(b, vec2(0.5, b.y * 0.75))); }`;
// `fade` {value: 0..1}: the share of pixels kept
export function ditherFade(mat, fade) {
  if (mat.dither) { mat.dither.by = fade; mat.needsUpdate = true; return mat; } // two meshes may share it: patched once, the last fade holds
  const own = mat.dither = { by: fade }, prev = mat.onBeforeCompile, key = mat.customProgramCacheKey; // chained after any patch it already has (the provenance wash)
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    sh.uniforms.uFade = own.by;
    sh.fragmentShader = `uniform float uFade;\n${BAYER}\n${sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n  if (bayer4(gl_FragCoord.xy) >= uFade) discard;')}`;
  };
  mat.customProgramCacheKey = () => `${key?.call(mat) ?? ''}+dither`;
  mat.needsUpdate = true;
  return mat;
}
