// Screen-space outlines (detail system, line roles): one pass draws every edge from what's on screen, so line
// weight never depends on how a mesh was built. Meshes render their surface id and normal; a second pass inks
// pixels where the id changes, the normal turns or the depth folds, each at its own weight (PEN).
// The same pass lays the cast shadow (render/light.js) under the ink, and gives the line a hand: weight and position
// drift a little along it, on a pattern pinned to the drawing so it holds still when you pan.
// Method: O. Shehata, "Better outline rendering using surface IDs with WebGL"; Red Blob Games, isometric outlines.
import * as THREE from 'three';
import { createLight, biasFt, CHINK } from './light.js';
import { NOISE, handOf } from './noise.js';
import { joinStill, still, show, part } from './still.js';

const ID_VERT = `#include <common>
  #include <clipping_planes_pars_vertex>
  varying vec3 vN;
  #ifdef JOINED
    attribute float aId; flat varying float vId; // still.js: many pieces, an id each
  #endif
  void main() {
    #ifdef JOINED
      vId = aId;
    #endif
    #include <beginnormal_vertex>
    #include <defaultnormal_vertex>
    #include <begin_vertex>
    #include <project_vertex>
    #include <clipping_planes_vertex>
    vN = normalize(transformedNormal);
  }`;
const ID_FRAG = `#ifdef JOINED
    flat varying float vId;
    #define uId vId
  #else
    uniform float uId;
  #endif
  varying vec3 vN;
  #include <clipping_planes_pars_fragment>
  void main() {
    #include <clipping_planes_fragment>
    vec3 n = gl_FrontFacing ? normalize(vN) : vec3(0.0, 0.0, -1.0); // the inside of a thing cut open is one flat cut: no creases, no shadow
    vec2 o = n.xy / (abs(n.x) + abs(n.y) + abs(n.z));
    if (n.z < 0.0) o = (1.0 - abs(o.yx)) * vec2(o.x >= 0.0 ? 1.0 : -1.0, o.y >= 0.0 ? 1.0 : -1.0);
    gl_FragColor = vec4(mod(uId, 256.0) / 255.0, floor(uId / 256.0) / 255.0, o * 0.5 + 0.5);
  }`;
const EDGE_FRAG = `uniform sampler2D tId, tDepth, tSel; uniform vec2 texel; uniform float range, ftPx, detail, selW, weight; uniform vec2 pen; uniform vec3 tone; uniform vec3 ink, accent, ring, shade, sun; varying vec2 vUv;
  uniform sampler2D tSun; uniform mat4 toSun; uniform vec2 sunTexel, sunChink, pin; uniform float sunBias, handScale, hand;
  ${NOISE}
  vec2 idOf(vec4 c) { return c.rg; }
  vec3 nOf(vec4 c) { vec2 o = c.ba * 2.0 - 1.0; vec3 n = vec3(o, 1.0 - abs(o.x) - abs(o.y)); if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * sign(n.xy); return normalize(n); }
  bool alike(vec4 a, vec4 b) { return distance(idOf(a), idOf(b)) < 0.001 && dot(nOf(a), nOf(b)) > 0.94; }
  // 1 where the light can't reach this pixel
  float shadowed(float d, vec3 n) {
    if (dot(n, sun) < 0.17) return 0.0; // faces the light grazes keep their own tone; it already leans dark
    vec3 q = (toSun * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0)).xyz * 0.5 + 0.5;
    if (min(q.x, q.y) < 0.0 || max(q.x, q.y) > 1.0) return 0.0;
    float s = 0.0;
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) s += texture2D(tSun, q.xy + vec2(i, j) * sunTexel * 0.7).r + sunBias < q.z ? 1.0 : 0.0;
    // through a chink in a floor well above, so little light comes down that it only looks like a slip of the pen
    if (s < 6.0) for (int i = 0; i < 4; i++) { vec2 e = vec2(cos(float(i) * 0.785), sin(float(i) * 0.785)) * sunChink.x; if (max(texture2D(tSun, q.xy + e).r, texture2D(tSun, q.xy - e).r) + sunChink.y < q.z) return 1.0; }
    return smoothstep(0.3, 0.7, s / 9.0);
  }
  // a bold stroke just outside a silhouette (tSel): the selected item's, over everything, or that of all things of a kind, where they show
  float selRing() {
    if (selW <= 0.0 || texture2D(tSel, vUv).r > 0.5) return 0.0;
    for (int i = 0; i < 16; i++) {
      float a = float(i) * 0.3927;
      for (int k = 1; k <= 2; k++) if (texture2D(tSel, vUv + vec2(cos(a), sin(a)) * texel * selW * float(k) * 0.5).r > 0.5) return 1.0;
    }
    return 0.0;
  }
  void main() {
    if (selRing() > 0.0) { gl_FragColor = vec4(ring, 1.0); return; }
    vec2 at = (vUv / texel - pin) / handScale;
    vec2 uv = vUv + (vec2(vnoise(at), vnoise(at + 71.0)) - 0.5) * hand * texel;
    float press = 1.0 + 0.2 * (vnoise(at * 1.4 + 9.0) - 0.5); // the hand's pressure: a hint, never a change of weight
    vec4 c = texture2D(tId, uv); float d = texture2D(tDepth, uv).r;
    // a lone pixel unlike all four around it is a hairline crack between two faces, not a thing: it takes no ink, and
    // neither do the pixels beside it (they look one step further before believing it)
    vec4 e = texture2D(tId, uv + vec2(texel.x, 0.0)), wst = texture2D(tId, uv - vec2(texel.x, 0.0)), nth = texture2D(tId, uv + vec2(0.0, texel.y)), sth = texture2D(tId, uv - vec2(0.0, texel.y));
    if (alike(e, wst) && alike(nth, sth) && alike(e, nth) && !alike(c, e)) c = e;
    // the pen has two widths (PEN, below). A line lies on the far side of its edge, never on the thing in front, so a
    // post or a rail keeps its colour however thin it is; an edge between two touching faces is inked on one side only
    float a = 0.0; bool bgC = c == vec4(0.0);
    for (int k = 0; k < 2; k++) {
      if (k == 1 && !bgC) break; // the wider pen is the paper's edge only
      float r = max(1.0, (k == 0 ? pen.x : pen.y) * press);
      for (int i = 0; i < 4; i++) {
        vec2 dir = i == 0 ? vec2(1, 0) : i == 1 ? vec2(0, 1) : i == 2 ? vec2(-1, 0) : vec2(0, -1);
        vec4 q = texture2D(tId, uv + dir * texel * r);
        if (q == vec4(0.0)) continue;
        if (!alike(c, q) && alike(c, texture2D(tId, uv + dir * texel * (r + 1.0)))) continue;
        if (bgC) { a = max(a, tone.x * mix(0.35, 1.0, weight)); continue; }
        float dq = texture2D(tDepth, uv + dir * texel * r).r, gap = (d - dq) * range - 2.0 * r * ftPx; // ft this lies behind it
        if (distance(idOf(c), idOf(q)) > 0.001) {
          // one weight all along an edge, however far off what is behind it
          if (gap > 0.4 || i < 2 && (dq - d) * range - 2.0 * r * ftPx < 0.4) a = max(a, tone.y * mix(0.35, 1.0, weight));
          continue;
        }
        float dq2 = texture2D(tDepth, uv - dir * texel * r).r;
        if (gap > 1.5 && abs(dq + dq2 - 2.0 * d) * range > 1.5) a = max(a, tone.y * detail);
        else if (i < 2 && dot(nOf(c), nOf(q)) < 0.94) a = max(a, tone.z * detail); // a crease in one thing
      }
    }
    vec4 here = texture2D(tId, vUv);
    float sh = here == vec4(0.0) ? 0.0 : 0.62 * shadowed(texture2D(tDepth, vUv).r, nOf(here));
    float cover = a + sh * (1.0 - a); // ink over shadow
    if (cover <= 0.0) discard;
    gl_FragColor = vec4(ink * a + shade * sh * (1.0 - a), cover);
  }`;
// the ink is found per pixel, so on its own every slanted line would climb in steps. This pass lays it on the sheet with
// its edges smoothed: along each edge it finds how far off the next step is, and slides the ink that part of a pixel.
// Method: T. Lottes, FXAA 3.11, run on the ink's coverage alone, so the colours and the pixel people stay crisp.
const SMOOTH_FRAG = `uniform sampler2D tInk; uniform vec2 texel; varying vec2 vUv;
  float A(vec2 p) { return texture2D(tInk, p).a; }
  void main() {
    vec2 uv = vUv; float m = A(uv), n = A(uv + vec2(0, texel.y)), s = A(uv - vec2(0, texel.y)), e = A(uv + vec2(texel.x, 0)), w = A(uv - vec2(texel.x, 0));
    float lo = min(m, min(min(n, s), min(e, w))), hi = max(m, max(max(n, s), max(e, w))), range = hi - lo;
    if (range > 0.06) {
      float ne = A(uv + texel), sw = A(uv - texel), nw = A(uv + vec2(-texel.x, texel.y)), se = A(uv + vec2(texel.x, -texel.y));
      bool flat_ = abs(nw + sw - 2.0 * w) + 2.0 * abs(n + s - 2.0 * m) + abs(ne + se - 2.0 * e) >= abs(nw + ne - 2.0 * n) + 2.0 * abs(w + e - 2.0 * m) + abs(sw + se - 2.0 * s);
      float up = flat_ ? n : e, dn = flat_ ? s : w, len = flat_ ? texel.y : texel.x; bool steepUp = abs(up - m) >= abs(dn - m);
      float grad = 0.25 * max(abs(up - m), abs(dn - m)), mid = 0.5 * ((steepUp ? up : dn) + m); if (!steepUp) len = -len;
      vec2 on = uv + (flat_ ? vec2(0, len * 0.5) : vec2(len * 0.5, 0)), go = flat_ ? vec2(texel.x, 0) : vec2(0, texel.y), a = on, b = on;
      float da = 0.0, db = 0.0; bool ea = false, eb = false;
      for (int i = 0; i < 14; i++) {
        float k = i < 5 ? 1.0 : i < 10 ? 2.0 : 4.0;
        if (!ea) { a -= go * k; da = A(a) - mid; ea = abs(da) >= grad; }
        if (!eb) { b += go * k; db = A(b) - mid; eb = abs(db) >= grad; }
        if (ea && eb) break;
      }
      float la = flat_ ? uv.x - a.x : uv.y - a.y, lb = flat_ ? b.x - uv.x : b.y - uv.y; bool nearA = la < lb;
      float edge = ((nearA ? da : db) < 0.0) != (m - mid < 0.0) ? 0.5 - min(la, lb) / (la + lb) : 0.0;
      float sub = clamp(abs((2.0 * (n + s + e + w) + ne + nw + se + sw) / 12.0 - m) / range, 0.0, 1.0); sub = sub * sub * (3.0 - 2.0 * sub); sub *= sub * 0.5;
      uv += (flat_ ? vec2(0, len) : vec2(len, 0)) * max(edge, sub);
    }
    gl_FragColor = texture2D(tInk, uv);
  }`;
// the smoothed ink, laid on the sheet at the screen's own size
const LAY_FRAG = `uniform sampler2D tInk; uniform float show; varying vec2 vUv;
  void main() {
    vec4 c = texture2D(tInk, vUv); if (c.a <= 0.003) discard;
    gl_FragColor = sRGBTransferOETF(vec4(c.rgb / c.a, c.a * show));
  }`;
const FINE = 2, BUDGET = 12e6; // the ink is found on a finer grid than the screen's, up to this many pixels

// Line hierarchy (docs/visual-language.md). Widths in css px: an edge inside the drawing, the drawing against the paper.
// Tones: silhouette, edge, crease; the lighter ones let the colour through.
const PEN = { width: [0.65, 1.1], tone: [1, 0.85, 0.5] };

export const PEOPLE_LAYER = 5; // pixel people (people/sprites.js) join the id pass on this layer

export function createOutline(renderer, { ink = '#18181a', accent = '#e0362c', shade = '#1f2550' } = {}) {
  const light = createLight(matchMedia('(pointer:coarse)').matches ? 2048 : 4096), inv = new THREE.Matrix4();
  const selRT = new THREE.WebGLRenderTarget(2, 2), selMat = new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false, side: THREE.DoubleSide });
  let sel = null; // { object, instance } the item a click picked
  let kin = null, masking = false; // mesh => is it of the kind shown (How we know)
  const RED = new THREE.Color(accent), BLACK = new THREE.Color(ink);
  const codeOf = o => (masking ? (kin(o) ? 255 : 0) : o.userData.sid);
  const rt = new THREE.WebGLRenderTarget(2, 2, { depthTexture: new THREE.DepthTexture(2, 2, THREE.FloatType), magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter });
  const idMat = new THREE.ShaderMaterial({ uniforms: { uId: { value: 0 } }, vertexShader: ID_VERT, fragmentShader: ID_FRAG, clipping: true, side: THREE.DoubleSide });
  const edgeMat = new THREE.ShaderMaterial({
    uniforms: { tId: { value: rt.texture }, tDepth: { value: rt.depthTexture }, tSel: { value: selRT.texture }, tSun: { value: light.rt.depthTexture }, toSun: { value: new THREE.Matrix4() }, sunTexel: { value: new THREE.Vector2(1 / light.rt.width, 1 / light.rt.height) }, sunBias: { value: 0 }, sunChink: { value: new THREE.Vector2() }, sun: { value: new THREE.Vector3() }, shade: { value: new THREE.Color(shade) }, pin: { value: new THREE.Vector2() }, handScale: { value: 60 }, hand: { value: 1 }, texel: { value: new THREE.Vector2() }, pen: { value: new THREE.Vector2() }, tone: { value: new THREE.Vector3(...PEN.tone) }, range: { value: 1 }, ftPx: { value: 1 }, weight: { value: 1 }, detail: { value: 1 }, selW: { value: 0 }, ink: { value: new THREE.Color(ink) }, ring: { value: new THREE.Color(accent) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: EDGE_FRAG, blending: THREE.NoBlending, depthTest: false, depthWrite: false,
  });
  const inkRT = new THREE.WebGLRenderTarget(2, 2, { depthBuffer: false }), softRT = inkRT.clone(), phone = matchMedia('(pointer:coarse)').matches;
  const smoothMat = new THREE.ShaderMaterial({ uniforms: { tInk: { value: inkRT.texture }, texel: edgeMat.uniforms.texel }, vertexShader: edgeMat.vertexShader, fragmentShader: SMOOTH_FRAG, blending: THREE.NoBlending, depthTest: false, depthWrite: false });
  const layMat = new THREE.ShaderMaterial({ uniforms: { tInk: { value: softRT.texture }, show: { value: 1 } }, vertexShader: edgeMat.vertexShader, fragmentShader: LAY_FRAG, transparent: true, depthTest: false, depthWrite: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), edgeMat), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const size = new THREE.Vector2(), hidden = [], hooks = [], stills = [], stage = new THREE.Scene(), lightless = [], swapped = [], people = [];
  // each mesh draws its id through an id material with its own clip planes and depth offset, so the id pass sees
  // exactly what the colour pass shows: no ids from cut-away parts, no z-fighting where one surface sits on another.
  // (one override material would not do: three caches clip planes per material between draws)
  const idMats = new WeakMap(); // goes with the station whose planes they are
  const idMatFor = (m, joined = false) => {
    const key = m.clippingPlanes || idMat, off = !!m.polygonOffset;
    if (!idMats.has(key)) idMats.set(key, new Map());
    const byOff = idMats.get(key);
    const as = joined ? `joined ${off}` : off;
    if (!byOff.has(as)) { const x = idMat.clone(); x.uniforms = idMat.uniforms; x.clippingPlanes = m.clippingPlanes || null; Object.assign(x, { clipIntersection: m.clipIntersection, polygonOffset: off, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }); if (joined) x.defines = { JOINED: '' }; byOff.set(as, x); }
    return byOff.get(as);
  };
  const setId = function (_r, _s, _c, _g, m) { idMat.uniforms.uId.value = codeOf(this); m.uniformsNeedUpdate = true; };
  let next = 1, odd = false;
  const sidOf = o => (o.userData.sid ??= next++ % 65535 + 1);
  stage.matrixWorldAutoUpdate = false;

  // the selected item alone, as a white mask (one instance of an instanced row), clipped like it is on screen
  const proxy = new THREE.Mesh(undefined, selMat), IM = new THREE.Matrix4();
  function renderSel(camera, dpr) {
    const o = sel?.object; let vis = !!o; for (let q = o; q && vis; q = q.parent) vis = q.visible;
    renderer.setRenderTarget(selRT); renderer.setClearColor(0x000000, 0); renderer.clear();
    edgeMat.uniforms.selW.value = vis ? 3 * dpr : 0;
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

  // every mesh in its id for a pass, and back in its own clothes after it
  let bg = null;
  function dress(scene, camera, layer) {
    camera.layers.set(layer);
    scene.traverseVisible(o => {
      if (o.isSprite && o.userData.occluder) { people.push(o); return; }
      if (o.isLineSegments2 || o.isLine2 || o.isPoints || o.isSprite || o.isLine) { if (o.layers.test(camera.layers)) { o.visible = false; hidden.push(o); } return; }
      if (o.userData.lightless) lightless.push(o);
      const s = o.isMesh && !masking && !unjoined(scene) && still(o);
      if (s) { if (o.layers.test(camera.layers)) { stills.push([o, s, o.layers.mask]); o.layers.mask = 0; } return; } // drawn with the rest of its set
      if (o.isMesh) { sidOf(o); hooks.push([o, o.onBeforeRender]); o.onBeforeRender = setId; swapped.push([o, o.material]); o.material = idMatFor([].concat(o.material)[0]); }
    });
    bg = scene.background; scene.background = null;
  }
  const unjoined = scene => scene.userData.join === false; // (evals/device/same.mjs compares)
  // the pieces that never move, over what does; for the light, the same again without `but` and what hangs from them
  function joined(camera, but = null) {
    const off = new Set(but), out = o => { for (let q = o; q; q = q.parent) if (off.has(q)) return true; return false; };
    stage.children = but ? part(stills.filter(([o]) => !out(o)).map(([, s]) => s)) : show(stills.map(([, s]) => s), camera); if (!stage.children.length) return;
    const auto = renderer.autoClear; renderer.autoClear = false; renderer.render(stage, camera); renderer.autoClear = auto;
  }
  // people: their white silhouettes in their own ids, depth-tested against the scene, so lines behind a
  // person stop at their edge instead of crossing them
  function crowd(draw) {
    for (const [o, m] of swapped) o.material = m; swapped.length = 0;
    if (!people.length) return;
    for (const o of people) {
      o.userData.sid ??= next++ % 65535 + 1;
      const m = o.userData.occluder, id = codeOf(o); m.color.setRGB((id % 256) / 255, Math.floor(id / 256) / 255, 1, THREE.LinearSRGBColorSpace);
      swapped.push([o, o.material]); o.material = m;
    }
    const auto = renderer.autoClear; renderer.autoClear = false; draw(); renderer.autoClear = auto;
    for (const [o, m] of swapped) o.material = m; swapped.length = 0; people.length = 0;
  }
  function undress(scene, camera) {
    scene.background = bg; camera.layers.set(0);
    for (const o of hidden) o.visible = true; hidden.length = 0; lightless.length = 0;
    for (const [o, , mask] of stills) o.layers.mask = mask; stills.length = 0;
    for (const [o, f] of hooks) o.onBeforeRender = f; hooks.length = 0;
  }

  return {
    edgeMat,
    bold: 1, // a picture drawn larger than it is shown: its pen, as many times as wide
    // a station just drawn: join its still pieces, before its first picture
    join(root) { joinStill(root, { idOf: sidOf, matFor: o => idMatFor([].concat(o.material)[0], true) }); },
    fine: FINE, // core/pace.js lowers it on a device that can't keep up
    // ring every thing `of(mesh)` is true for; null: none
    kind(of) { kin = of; },
    select(object, instance = null) { sel = object ? { object, instance } : null; },
    // edges for everything on `layer`, in passes: call lay() after the last. `to`: the buffer it will lie on (null: the canvas)
    *passes(scene, camera, { layer = 1, pxPerFt = 2, target = new THREE.Vector3(), origin = target, to = null, cast = odd = !odd } = {}) { // shadows on every other frame: 1/30 s late is too little to see
      edgeMat.uniforms.weight.value = THREE.MathUtils.smoothstep(pxPerFt, 0.35, 1.3); // far out a track is a few pixels wide: the pen lightens so its colour stays
      edgeMat.uniforms.detail.value = THREE.MathUtils.smoothstep(pxPerFt, 0.7, 1.6);
      if (to) size.set(to.width, to.height); else renderer.getDrawingBufferSize(size);
      const fine = phone ? 1 : THREE.MathUtils.clamp(Math.sqrt(BUDGET / (size.x * size.y)), 1, this.fine), dpr = renderer.getPixelRatio() * fine;
      size.multiplyScalar(fine).round();
      if (rt.width !== size.x || rt.height !== size.y) { rt.setSize(size.x, size.y); inkRT.setSize(size.x, size.y); softRT.setSize(size.x, size.y); }
      const u = edgeMat.uniforms;
      u.texel.value.set(1 / size.x, 1 / size.y);
      u.pen.value.set(...PEN.width).multiplyScalar(dpr * this.bold);
      u.range.value = camera.far - camera.near; u.ftPx.value = 1 / (pxPerFt * dpr);
      const { x: W, y: H } = size;
      dress(scene, camera, layer);
      if ((sel || kin) && (W !== selRT.width || H !== selRT.height)) selRT.setSize(W, H);
      u.ring.value = kin ? BLACK : RED; if (!kin) renderSel(camera, dpr);
      renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, camera); joined(camera);
      crowd(() => { camera.layers.set(PEOPLE_LAYER); renderer.setRenderTarget(rt); renderer.render(scene, camera); });
      undress(scene, camera);
      if (kin) {
        masking = true; dress(scene, camera, layer); u.selW.value = 3 * dpr;
        renderer.setRenderTarget(selRT); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, camera);
        crowd(() => { camera.layers.set(PEOPLE_LAYER); renderer.setRenderTarget(selRT); renderer.render(scene, camera); });
        undress(scene, camera); masking = false;
      }
      if (cast) {
        yield;
        // the same meshes, clipped the same way, seen from the light: a cut lets the light in
        dress(scene, camera, layer); light.aim(camera, target); light.cam.layers.mask = camera.layers.mask;
        for (const o of lightless) o.visible = false;
        renderer.setRenderTarget(light.rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, light.cam); joined(light.cam, lightless);
        for (const o of lightless) o.visible = true;
        // and the shadow people cast (their stand-in normal faces away from the light, so none falls on themselves)
        crowd(() => { light.cam.layers.set(PEOPLE_LAYER); renderer.setRenderTarget(light.rt); renderer.render(scene, light.cam); });
        undress(scene, camera);
      }
      yield;
      u.toSun.value.multiplyMatrices(light.cam.projectionMatrix, light.cam.matrixWorldInverse).multiply(inv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert());
      u.sun.value.copy(light.dir).transformDirection(camera.matrixWorldInverse);
      u.sunBias.value = biasFt(light.texelFt, u.ftPx.value) / (light.cam.far - light.cam.near); u.sunChink.value.set(CHINK.half / (light.cam.right - light.cam.left), CHINK.over / (light.cam.far - light.cam.near));
      const hand = handOf(camera, origin, { x: W, y: H }, dpr, pxPerFt); u.pin.value.copy(hand.pin); u.handScale.value = hand.unit;
      u.hand.value = 0.9 * dpr * THREE.MathUtils.smoothstep(pxPerFt, 0.7, 3); // no wobble where parts are a few pixels wide
      quad.material = edgeMat; renderer.setRenderTarget(inkRT); renderer.clear(); renderer.render(quad, cam);
      quad.material = smoothMat; renderer.setRenderTarget(softRT); renderer.clear(); renderer.render(quad, cam);
    },
    lay(to = null, show = 1) { layMat.uniforms.show.value = show; const auto = renderer.autoClear; renderer.autoClear = false; quad.material = layMat; renderer.setRenderTarget(to); renderer.render(quad, cam); renderer.autoClear = auto; },
  };
}
