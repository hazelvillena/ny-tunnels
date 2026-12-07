// Screen-space outlines (detail system, line roles): one pass draws every edge from what's on screen, so line
// weight never depends on how a mesh was built. Meshes render their surface id and normal; a second pass inks
// pixels where the id changes (outline), the normal turns (crease) or the depth folds (step).
// Method: O. Shehata, "Better outline rendering using surface IDs with WebGL"; Red Blob Games, isometric outlines.
import * as THREE from 'three';

const ID_VERT = `#include <common>
  #include <clipping_planes_pars_vertex>
  varying vec3 vN;
  void main() {
    #include <beginnormal_vertex>
    #include <defaultnormal_vertex>
    #include <begin_vertex>
    #include <project_vertex>
    #include <clipping_planes_vertex>
    vN = normalize(transformedNormal);
  }`;
const ID_FRAG = `uniform float uId;
  varying vec3 vN;
  #include <clipping_planes_pars_fragment>
  void main() {
    #include <clipping_planes_fragment>
    vec3 n = normalize(vN);
    vec2 o = n.xy / (abs(n.x) + abs(n.y) + abs(n.z));
    if (n.z < 0.0) o = (1.0 - abs(o.yx)) * vec2(o.x >= 0.0 ? 1.0 : -1.0, o.y >= 0.0 ? 1.0 : -1.0);
    gl_FragColor = vec4(mod(uId, 256.0) / 255.0, floor(uId / 256.0) / 255.0, o * 0.5 + 0.5);
  }`;
const EDGE_FRAG = `uniform sampler2D tId, tDepth, tSel; uniform vec2 texel; uniform float w, step, detail, selW; uniform vec3 ink, accent; varying vec2 vUv;
  vec2 idOf(vec4 c) { return c.rg; }
  vec3 nOf(vec4 c) { vec2 o = c.ba * 2.0 - 1.0; vec3 n = vec3(o, 1.0 - abs(o.x) - abs(o.y)); if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * sign(n.xy); return normalize(n); }
  // selection: a bold accent stroke just outside the selected item's silhouette (tSel), drawn over everything
  float selRing() {
    if (selW <= 0.0 || texture2D(tSel, vUv).r > 0.5) return 0.0;
    for (int i = 0; i < 16; i++) {
      float a = float(i) * 0.3927;
      for (int k = 1; k <= 2; k++) if (texture2D(tSel, vUv + vec2(cos(a), sin(a)) * texel * selW * float(k) * 0.5).r > 0.5) return 1.0;
    }
    return 0.0;
  }
  void main() {
    if (selRing() > 0.0) { gl_FragColor = vec4(accent, 1.0);
    #include <colorspace_fragment>
    return; }
    vec4 c = texture2D(tId, vUv); float d = texture2D(tDepth, vUv).r;
    float outline = 0.0, crease = 0.0, fold = 0.0;
    for (int i = 0; i < 4; i++) {
      vec2 dir = i == 0 ? vec2(1, 0) : i == 1 ? vec2(-1, 0) : i == 2 ? vec2(0, 1) : vec2(0, -1);
      vec4 q = texture2D(tId, vUv + dir * texel * w);
      float dq = texture2D(tDepth, vUv + dir * texel * w).r, dq2 = texture2D(tDepth, vUv - dir * texel * w).r;
      bool bgC = c == vec4(0.0), bgQ = q == vec4(0.0);
      if (bgC && bgQ) continue;
      if (bgC != bgQ || distance(idOf(c), idOf(q)) > 0.001) { outline = max(outline, bgQ || bgC ? 1.0 : 0.9); continue; }
      if (dot(nOf(c), nOf(q)) < 0.94) crease = 1.0;
      if (abs(dq + dq2 - 2.0 * d) > step) fold = 1.0;
    }
    // zoomed out, only part boundaries ink; creases and folds join as detail becomes legible
    float a = max(outline, max(crease * 0.75, fold * 0.85) * detail);
    if (a <= 0.0) discard;
    gl_FragColor = vec4(ink, a);
    #include <colorspace_fragment>
  }`;

export const PEOPLE_LAYER = 5; // pixel people (people/sprites.js) join the id pass on this layer

export function createOutline(renderer, { ink = '#18181a', accent = '#e0362c' } = {}) {
  const selRT = new THREE.WebGLRenderTarget(2, 2), selMat = new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false, side: THREE.DoubleSide });
  let sel = null; // { object, instance } the item a click picked
  const rt = new THREE.WebGLRenderTarget(2, 2, { depthTexture: new THREE.DepthTexture(2, 2, THREE.FloatType), magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter });
  const idMat = new THREE.ShaderMaterial({ uniforms: { uId: { value: 0 } }, vertexShader: ID_VERT, fragmentShader: ID_FRAG, clipping: true, side: THREE.DoubleSide });
  const edgeMat = new THREE.ShaderMaterial({
    uniforms: { tId: { value: rt.texture }, tDepth: { value: rt.depthTexture }, tSel: { value: selRT.texture }, texel: { value: new THREE.Vector2() }, w: { value: 1 }, step: { value: 1e-5 }, detail: { value: 1 }, selW: { value: 0 }, ink: { value: new THREE.Color(ink) }, accent: { value: new THREE.Color(accent) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: EDGE_FRAG, transparent: true, depthTest: false, depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), edgeMat), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const size = new THREE.Vector2(), hidden = [], hooks = [], swapped = [], people = [];
  // each mesh draws its id through an id material with its own clip planes and depth offset, so the id pass sees
  // exactly what the colour pass shows: no ids from cut-away parts, no z-fighting where one surface sits on another.
  // (one override material would not do: three caches clip planes per material between draws)
  const idMats = new Map();
  const idMatFor = m => {
    const key = m.clippingPlanes || idMat, off = !!m.polygonOffset;
    if (!idMats.has(key)) idMats.set(key, new Map());
    const byOff = idMats.get(key);
    if (!byOff.has(off)) { const x = idMat.clone(); x.uniforms = idMat.uniforms; x.clippingPlanes = m.clippingPlanes || null; Object.assign(x, { polygonOffset: off, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }); byOff.set(off, x); }
    return byOff.get(off);
  };
  const setId = function () { idMat.uniforms.uId.value = this.userData.sid; for (const x of idMats.values()) for (const y of x.values()) y.uniformsNeedUpdate = true; };
  let next = 1;

  // the selected item alone, as a white mask (one instance of an instanced row), clipped like it is on screen
  const proxy = new THREE.Mesh(undefined, selMat), IM = new THREE.Matrix4();
  function renderSel(camera) {
    const o = sel?.object; let vis = !!o; for (let q = o; q && vis; q = q.parent) vis = q.visible;
    renderer.setRenderTarget(selRT); renderer.setClearColor(0x000000, 0); renderer.clear();
    edgeMat.uniforms.selW.value = vis ? 3 * renderer.getPixelRatio() : 0;
    if (!vis) return;
    // a pixel person: its own white silhouette (people/sprites.js), still facing the camera
    if (o.isSprite && o.userData.occluder) {
      const m = o.material, occ = o.userData.occluder, c = occ.color.clone(), solid = o.userData.solid.value;
      o.material = occ; occ.color.set('#ffffff'); o.userData.solid.value = 1;
      const layers = camera.layers.mask; camera.layers.enableAll(); renderer.render(o, camera); camera.layers.mask = layers;
      o.material = m; occ.color.copy(c); o.userData.solid.value = solid;
      return;
    }
    proxy.geometry = o.geometry; proxy.matrixAutoUpdate = false; proxy.matrix.copy(o.matrixWorld);
    if (o.isInstancedMesh && sel.instance != null) { o.getMatrixAt(sel.instance, IM); proxy.matrix.multiply(IM); }
    proxy.matrixWorld.copy(proxy.matrix);
    selMat.clippingPlanes = [].concat(o.material)[0].clippingPlanes;
    const layers = camera.layers.mask; camera.layers.enableAll(); renderer.render(proxy, camera); camera.layers.mask = layers;
  }

  return {
    edgeMat,
    select(object, instance = null) { sel = object ? { object, instance } : null; },
    // draws edges for everything on `layer` straight onto the canvas
    render(scene, camera, layer = 1, pxPerFt = 2) {
      edgeMat.uniforms.detail.value = THREE.MathUtils.smoothstep(pxPerFt, 0.7, 1.6);
      renderer.getDrawingBufferSize(size);
      if (rt.width !== size.x || rt.height !== size.y) rt.setSize(size.x, size.y);
      const dpr = renderer.getPixelRatio();
      edgeMat.uniforms.texel.value.set(1 / size.x, 1 / size.y);
      edgeMat.uniforms.w.value = Math.max(1, 0.7 * dpr);
      // a step of ~1.5 ft in depth reads as an edge
      edgeMat.uniforms.step.value = 1.5 / (camera.far - camera.near);
      camera.layers.set(layer);
      scene.traverseVisible(o => {
        if (o.isSprite && o.userData.occluder) { people.push(o); return; }
        if (o.isLineSegments2 || o.isLine2 || o.isPoints || o.isSprite || o.isLine) { if (o.layers.test(camera.layers)) { o.visible = false; hidden.push(o); } return; }
        if (o.isMesh) { o.userData.sid ??= next++ % 65535 + 1; hooks.push([o, o.onBeforeRender]); o.onBeforeRender = setId; swapped.push([o, o.material]); o.material = idMatFor([].concat(o.material)[0]); }
      });
      const bg = scene.background; scene.background = null;
      if (rt.width !== selRT.width || rt.height !== selRT.height) selRT.setSize(rt.width, rt.height);
      renderSel(camera);
      renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, camera);
      for (const [o, m] of swapped) o.material = m; swapped.length = 0;
      // people: their white silhouettes in their own ids, depth-tested against the scene, so lines behind a
      // person stop at their edge instead of crossing them
      if (people.length) {
        for (const o of people) {
          o.userData.sid ??= next++ % 65535 + 1;
          const m = o.userData.occluder; m.color.setRGB((o.userData.sid % 256) / 255, Math.floor(o.userData.sid / 256) / 255, 0.5, THREE.LinearSRGBColorSpace);
          swapped.push([o, o.material]); o.material = m;
        }
        const auto0 = renderer.autoClear; renderer.autoClear = false; camera.layers.set(PEOPLE_LAYER);
        renderer.render(scene, camera); renderer.autoClear = auto0;
        for (const [o, m] of swapped) o.material = m; swapped.length = 0; people.length = 0;
      }
      renderer.setRenderTarget(null); scene.background = bg; camera.layers.set(0);
      for (const o of hidden) o.visible = true; hidden.length = 0;
      for (const [o, f] of hooks) o.onBeforeRender = f; hooks.length = 0;
      const auto = renderer.autoClear; renderer.autoClear = false; renderer.render(quad, cam); renderer.autoClear = auto;
    },
  };
}
