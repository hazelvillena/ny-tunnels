// Camera rig on camera-controls (ADR 0010): drag pans, wheel zooms to the cursor, right-drag tilts/rotates,
// smooth flights, and a camera distance that follows zoom so float precision never runs out (ADR 0006).
import * as THREE from 'three';
import CameraControls from 'camera-controls';

CameraControls.install({ THREE });
const A = CameraControls.ACTION;

export function createRig(camera, dom, H0) {
  const cc = new CameraControls(camera, dom);
  cc.dollyToCursor = true;
  cc.smoothTime = 0.35; cc.draggingSmoothTime = 0.06;
  cc.minZoom = 0.6; cc.maxZoom = H0 / 30;
  cc.minPolarAngle = 0; cc.maxPolarAngle = Math.PI / 2 - 0.05;
  cc.mouseButtons.left = A.TRUCK; cc.mouseButtons.right = A.ROTATE; cc.mouseButtons.middle = A.ZOOM; cc.mouseButtons.wheel = A.ZOOM;
  cc.touches.one = A.TOUCH_TRUCK; cc.touches.two = A.TOUCH_ZOOM_TRUCK; cc.touches.three = A.TOUCH_ROTATE;
  const T = new THREE.Vector3(), P = new THREE.Vector3();
  const dist = sp => THREE.MathUtils.clamp(sp * 2, 1500, 300000);
  // Long moves fly like a map: zoom out, pan, zoom in along van Wijk and Nuij's optimal path
  // ("Smooth and efficient zooming and panning", 2003; same as d3.interpolateZoom), so you never lose your place.
  let flight = null;
  cc.addEventListener('controlstart', () => { flight = null; });
  const RHO = 1.4;
  function zoomPath(x0, y0, w0, x1, y1, w1) {
    const dx = x1 - x0, dy = y1 - y0, d2 = dx * dx + dy * dy, R2 = RHO * RHO;
    if (d2 < 1e-6) { const S = Math.log(w1 / w0) / RHO; return { S, at: t => [x0, y0, w0 * Math.exp(RHO * t * S)] }; }
    const d1 = Math.sqrt(d2), b = (wa, wb, sg) => (wb * wb - wa * wa + sg * R2 * R2 * d2) / (2 * (sg > 0 ? wa : wb) * R2 * d1);
    const r0 = Math.log(Math.sqrt(b(w0, w1, 1) ** 2 + 1) - b(w0, w1, 1)), r1 = Math.log(Math.sqrt(b(w0, w1, -1) ** 2 + 1) - b(w0, w1, -1));
    const S = (r1 - r0) / RHO, c0 = Math.cosh(r0);
    return { S, at: t => { const s = t * S, u = w0 / (R2 * d1) * (c0 * Math.tanh(RHO * s + r0) - Math.sinh(r0)); return [x0 + u * dx, y0 + u * dy, w0 * c0 / Math.cosh(RHO * s + r0)]; } };
  }
  const ease = t => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

  return {
    cc,
    target: () => cc.getTarget(T, true).clone(),
    span: () => H0 / camera.zoom,
    dir: () => cc.getPosition(P, true).sub(cc.getTarget(T, true)).normalize(),
    // look at target from direction dir with `span` feet of view height
    view(target, dir, span, smooth = true) {
      const t0 = cc.getTarget(new THREE.Vector3(), true), sp0 = H0 / camera.zoom;
      const far = Math.hypot(target.x - t0.x, target.z - t0.z) > 1.5 * Math.max(span, sp0) || Math.abs(Math.log(span / sp0)) > 1.2;
      if (smooth && far) return this.fly(target, dir, span);
      flight = null;
      const d = dir.clone().normalize().multiplyScalar(dist(span));
      cc.setLookAt(target.x + d.x, target.y + d.y, target.z + d.z, target.x, target.y, target.z, smooth);
      return cc.zoomTo(H0 / span, smooth);
    },
    fly(target, dir, span) {
      const t0 = cc.getTarget(new THREE.Vector3(), true), sp0 = H0 / camera.zoom;
      const path = zoomPath(t0.x, t0.z, sp0, target.x, target.z, span);
      const ms = THREE.MathUtils.clamp(Math.abs(path.S) * 520, 900, 2600);
      flight = { path, ms, t: 0, y0: t0.y, y1: target.y, d0: this.dir(), d1: dir.clone().normalize() };
      return new Promise(res => { flight.done = res; });
    },
    get flying() { return !!flight; },
    fit(box, smooth = true, pad = 0.15) {
      const s = box.getSize(new THREE.Vector3());
      const p = Math.max(s.x, s.y, s.z) * pad;
      return cc.fitToBox(box, smooth, { paddingTop: p, paddingBottom: p, paddingLeft: p, paddingRight: p });
    },
    moveBy(v) { const t = cc.getTarget(T, false); cc.moveTo(t.x + v.x, t.y + v.y, t.z + v.z, false); },
    rotate90(sgn) { return cc.rotate(sgn * Math.PI / 2, 0, true); },
    zoomBy(f) { return cc.zoomTo(camera.zoom * f, true); },
    update(dt) {
      if (flight) {
        const f = flight; f.t = Math.min(1, f.t + dt * 1000 / f.ms);
        const k = ease(f.t), [x, z, w] = f.path.at(k), y = f.y0 + (f.y1 - f.y0) * k;
        const d = f.d0.clone().lerp(f.d1, k).normalize().multiplyScalar(dist(w));
        cc.setLookAt(x + d.x, y + d.y, z + d.z, x, y, z, false); cc.zoomTo(H0 / w, false);
        if (f.t >= 1) { flight = null; f.done(); }
      }
      const changed = cc.update(dt);
      // Ortho: distance doesn't change the picture, so we never move the camera to chase zoom (that fought
      // the smoothing and jittered). Near/far bracket the whole scene around the target: at least 8,000 ft,
      // so a complex never gets clipped when you zoom close.
      const sp = H0 / camera.zoom, R = THREE.MathUtils.clamp(sp * 3, 8000, 450000);
      if (camera.near !== cc.distance - R || camera.far !== cc.distance + R) { camera.near = cc.distance - R; camera.far = cc.distance + R; camera.updateProjectionMatrix(); }
      return changed;
    },
  };
}
