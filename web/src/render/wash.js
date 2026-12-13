// Provenance wash: a colour laid over a surface in its shader, by how the surface is known. It keeps the surface's own
// light and shade (the wash takes its brightness), so textures, finishes and the inked look still read through it.
import * as THREE from 'three';
import { T } from '../theme.js';

export const PROVENANCE = ['sourced', 'derived', 'estimated', 'artistic'];
const HUE = Object.fromEntries(PROVENANCE.map(c => [c, new THREE.Color(T[c])]));
const MUTE = new THREE.Color(T.rule); // everything outside the kind you picked

// strength of the wash: the whole layer, the kind you picked, the rest while one is picked
const ALL = 0.5, PICKED = 0.68, REST = 0.72;

// the uniform of a material, patched in once (and chained after any patch it already has, like the dither fade)
function uniformOf(mt) {
  if (mt.userData.wash) return mt.userData.wash;
  const u = mt.userData.wash = { value: new THREE.Vector4() };
  const prev = mt.onBeforeCompile, key = mt.customProgramCacheKey;
  mt.onBeforeCompile = (sh, r) => {
    prev?.call(mt, sh, r);
    sh.uniforms.uWash = u;
    sh.fragmentShader = `uniform vec4 uWash;\n${sh.fragmentShader.replace('#include <opaque_fragment>',
      'outgoingLight = mix(outgoingLight, uWash.rgb * (0.42 + 0.7 * dot(outgoingLight, vec3(0.299, 0.587, 0.114))), uWash.a);\n#include <opaque_fragment>')}`;
  };
  mt.customProgramCacheKey = () => `${key.call(mt)}+wash`;
  mt.needsUpdate = true;
  return u;
}

// `layer`: null (off), 'all', or the one kind picked in the legend
export function wash(mt, cls, layer) {
  if (!mt.isMeshBasicMaterial || (!layer && !mt.userData.wash)) return; // nothing patched until the layer is first used
  const u = uniformOf(mt).value;
  if (!layer) { u.w = 0; return; }
  const c = layer === 'all' || layer === cls ? HUE[cls] || HUE.estimated : MUTE;
  u.set(c.r, c.g, c.b, layer === 'all' ? ALL : layer === cls ? PICKED : REST);
}

// fill opacity for a kind under the layer: atmosphere steps back unless it is the kind you picked
export const layerAlpha = (cls, layer) => !layer || layer === cls ? 1 : cls === 'artistic' ? (layer === 'all' ? 0.35 : 0.15) : 1;

// the kind of a mesh: its own tag, else its card's, else its part's
export const kindOf = (o, part) => o.userData.cls || o.userData.info?.cls || part?.info?.cls || 'estimated';
