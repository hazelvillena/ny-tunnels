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

  return {
    cc,
    target: () => cc.getTarget(T, true).clone(),
    span: () => H0 / camera.zoom,
    dir: () => cc.getPosition(P, true).sub(cc.getTarget(T, true)).normalize(),
    // look at target from direction dir with `span` feet of view height
    view(target, dir, span, smooth = true) {
      const d = dir.clone().normalize().multiplyScalar(dist(span));
      cc.setLookAt(target.x + d.x, target.y + d.y, target.z + d.z, target.x, target.y, target.z, smooth);
      return cc.zoomTo(H0 / span, smooth);
    },
    fit(box, smooth = true, pad = 0.15) {
      const s = box.getSize(new THREE.Vector3());
      const p = Math.max(s.x, s.y, s.z) * pad;
      return cc.fitToBox(box, smooth, { paddingTop: p, paddingBottom: p, paddingLeft: p, paddingRight: p });
    },
    moveBy(v) { const t = cc.getTarget(T, false); cc.moveTo(t.x + v.x, t.y + v.y, t.z + v.z, false); },
    rotate90(sgn) { return cc.rotate(sgn * Math.PI / 2, 0, true); },
    zoomBy(f) { return cc.zoomTo(camera.zoom * f, true); },
    update(dt) {
      const changed = cc.update(dt);
      // keep the camera near its target; ortho near/far bracket the scene at any zoom
      const sp = H0 / camera.zoom, want = dist(sp);
      if (Math.abs(cc.distance - want) / want > 0.05 && !cc.active) cc.dollyTo(want, false);
      const R = Math.max(1200, sp * 2.5);
      camera.near = cc.distance - R; camera.far = cc.distance + R; camera.updateProjectionMatrix();
      return changed;
    },
  };
}
