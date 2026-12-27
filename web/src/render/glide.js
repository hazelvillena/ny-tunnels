// Moving a picture instead of drawing it again. A flat (orthographic) drawing slid or scaled is the same drawing slid or
// scaled, so while your fingers move it a phone shows the last picture under them, every refresh, and draws the next one
// a pass at a time in between. A picture reaches MARGIN past the screen's edges, so there is something there to slide in.
// The paper's tooth stays with the screen.
import * as THREE from 'three';
import { NOISE } from './noise.js';

const MARGIN = 72; // css px
const SHOW = `uniform sampler2D tSheet; uniform vec4 at; uniform float dpr, H; uniform vec3 paper; varying vec2 vUv;
  ${NOISE}
  float tooth(vec2 p){ return 0.5 * vnoise(p / 2.2) + 0.3 * vnoise(p / 1.1 + 7.0) + 0.2 * vnoise(p / 9.0 + 3.0); }
  void main(){
    vec2 uv = (vUv * 2.0 - 1.0) * at.xy + at.zw, off = step(1.0, abs(uv)), css = vec2(gl_FragCoord.x, H - gl_FragCoord.y) / dpr;
    gl_FragColor = vec4(max(off.x, off.y) > 0.5 ? paper : texture2D(tSheet, uv * 0.5 + 0.5).rgb, 1.0);
    gl_FragColor.rgb *= 1.0 + 0.06 * (tooth(css) - tooth(css + 1.2));
  }`;

// where a screen point of `now` lies in a picture taken by `shot`: ndc * [sx, sy] + [tx, ty]; null once the view has turned
const A = new THREE.Vector3(), B = new THREE.Vector3();
export function between(shot, now) {
  if (Math.abs(shot.quaternion.dot(now.quaternion)) < 1 - 1e-9) return null;
  now.updateMatrixWorld();
  const sx = (now.right / now.zoom) / (shot.right / shot.zoom), sy = (now.top / now.zoom) / (shot.top / shot.zoom);
  A.set(0, 0, -1).applyMatrix4(now.matrixWorld); B.copy(A).project(shot); A.project(now);
  return [sx, sy, B.x - A.x * sx, B.y - A.y * sy];
}
export const bare = m => Math.abs(m[2]) + m[0] > 1 || Math.abs(m[3]) + m[1] > 1; // does some of the screen lie past the picture's edge?

export function createGlide(renderer, { paper }) {
  const sheet = new THREE.WebGLRenderTarget(2, 2, { depthBuffer: false });
  const mat = new THREE.ShaderMaterial({ uniforms: { tSheet: { value: sheet.texture }, at: { value: new THREE.Vector4(1, 1, 0, 0) }, dpr: { value: 1 }, H: { value: 1 }, paper: { value: new THREE.Color(paper).convertLinearToSRGB() } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: SHOW, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), size = new THREE.Vector2(), css = new THREE.Vector2();
  const next = new THREE.OrthographicCamera(), shown = new THREE.OrthographicCamera(); let any = false, job = null;
  // line widths are set in css px of the canvas; the sheet is bigger than that
  const wide = () => { renderer.getSize(css); renderer.setViewport(0, 0, sheet.width / renderer.getPixelRatio(), sheet.height / renderer.getPixelRatio()); };
  const usual = () => renderer.setViewport(0, 0, css.x, css.y);
  return {
    get drawing() { return !!job; },
    drop() { job = null; any = false; }, // the canvas changed: start over
    // how to lay the last picture under `camera`; null: it can't be, only a new one will do
    fits: camera => (any ? between(shown, camera) : null),
    // begin a picture of what `camera` sees; `passes(camera, target)` draws it, yielding between passes
    begin(camera, passes) {
      renderer.getDrawingBufferSize(size); const m = 2 * Math.round(MARGIN * renderer.getPixelRatio()), w = size.x + m, h = size.y + m;
      if (sheet.width !== w || sheet.height !== h) sheet.setSize(w, h);
      next.copy(camera, false); for (const k of ['left', 'right']) next[k] *= w / size.x; for (const k of ['top', 'bottom']) next[k] *= h / size.y;
      next.updateProjectionMatrix(); next.updateMatrixWorld();
      job = passes(next, sheet);
    },
    // draw up to `n` passes of it; true once it is done
    step(n = Infinity) {
      wide(); let done = false; while (n-- > 0 && !done) done = job.next().done; usual();
      if (done) { job = null; shown.copy(next, false); shown.updateMatrixWorld(); any = true; }
      return done;
    },
    show(camera) {
      const m = this.fits(camera); if (!m) return false;
      renderer.getDrawingBufferSize(size); mat.uniforms.at.value.set(...m); mat.uniforms.dpr.value = renderer.getPixelRatio(); mat.uniforms.H.value = size.y;
      renderer.setRenderTarget(null); renderer.render(quad, cam); return true;
    },
  };
}
