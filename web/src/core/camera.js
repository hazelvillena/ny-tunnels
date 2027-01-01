// Camera rig on camera-controls (ADR 0010): drag pans, wheel zooms to the cursor, right-drag tilts/rotates,
// smooth flights, and a camera distance that follows zoom so float precision never runs out (ADR 0006).
import * as THREE from 'three';
import CameraControls from 'camera-controls';
import { createTouch } from './touch.js';

CameraControls.install({ THREE });
const A = CameraControls.ACTION, SUNK = 400; // ft the target may leave the street by

export function createRig(camera, dom, H0) {
  const cc = new CameraControls(camera, dom);
  let about = null; // the screen point (-1..1) the zoom under way holds still; null: the middle
  cc.dollyToCursor = true;
  cc.truckSpeed = 1; // what you grab stays under the pointer (the default, 2, slid the drawing at twice the drag)
  // zoom steps build on the zoom being headed to, not the one on screen mid-animation, so quick wheel ticks,
  // pinches and button taps all count (camera-controls used the animated value and dropped most of a pinch)
  cc._zoomInternal = (delta, x, y, instant = false) => {
    const last = cc._zoomEnd, zoom = held(last * Math.pow(0.95, delta * cc.dollySpeed));
    flight = null; if (zoom !== last) rigRef.zoomed = zoom > last ? 1 : -1;
    // what is left of earlier steps happens about this point too, so the whole way there is planned from here
    // (a step past the closest it goes included: the zoom is still on its way there)
    if (zoom >= last && zoom > camera.zoom && rigRef.steer) [x, y] = rigRef.steer(zoom / camera.zoom, x, y, headed());
    cc.zoomTo(zoom, !instant); about = [x, y];
  };
  cc.smoothTime = 0.35; cc.draggingSmoothTime = 0.06;
  cc.minZoom = 0.6; cc.maxZoom = H0 / 30;
  cc.minPolarAngle = 0; cc.maxPolarAngle = Math.PI / 2 - 0.05;
  cc.mouseButtons.left = A.TRUCK; cc.mouseButtons.right = A.ROTATE; cc.mouseButtons.middle = A.ZOOM; cc.mouseButtons.wheel = A.ZOOM;
  cc.touches.one = cc.touches.two = cc.touches.three = A.NONE; // fingers have their own hand (core/touch.js)
  const G = new THREE.Vector3(), Q = new THREE.Vector3();
  const spot = (x, y) => { const r = dom.getBoundingClientRect(); return [(x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2, r]; };
  const touch = createTouch(dom, {
    // a hand on the drawing stops whatever it was doing, where it is
    grab() { cc.dispatchEvent({ type: 'controlstart' }); cc.getTarget(T, false); cc.getPosition(P, false); cc.setLookAt(P.x, P.y, P.z, T.x, T.y, T.z, false); cc.zoomTo(camera.zoom, false); },
    pan(dx, dy) { const k = (camera.right - camera.left) / camera.zoom / dom.getBoundingClientRect().width; cc.truck(-dx * k, -dy * k, false); settle(); },
    zoom(f, x, y) { const [nx, ny] = spot(x, y); if (f !== 1) rigRef.zoomed = f > 1 ? 1 : -1; cc.zoomTo(held(cc._zoomEnd * f), false); about = [nx, ny]; settle(); },
    step(f, x, y) { const [nx, ny] = spot(x, y); rigRef.pace?.(f > 1 ? 1 : -1, nx, ny) || rigRef.zoomAt(f, nx, ny); },
    turns: () => cc.mouseButtons.right !== A.NONE,
    // about the ground between the two fingers
    turn(a, x, y) {
      const [nx, ny, r] = spot(x, y), d = rigRef.dir(); camera.updateMatrixWorld(); G.set(nx, ny, 0).unproject(camera).addScaledVector(d, d.y > 0.1 ? (rigRef.ground - G.y) / d.y : 0);
      cc.rotate(a, 0, false); settle(); camera.updateMatrixWorld(); Q.copy(G).project(camera); this.pan((nx - Q.x) * r.width / 2, (Q.y - ny) * r.height / 2);
    },
    tap: e => rigRef.onTap?.(e), eager: e => !!rigRef.eager?.(e), idle: () => rigRef.onIdle?.(),
  });
  // the camera takes up a finger's move at once, so the next is measured from where the drawing really is
  const settle = () => { const z0 = camera.zoom; cc.update(0); slide(z0); };
  let rigRef = null;
  // the zoom a step may reach; already closer than `closest` (a flight out of a station), it can only go out
  const held = z => THREE.MathUtils.clamp(z, cc.minZoom, Math.max(cc._zoomEnd, Math.min(cc.maxZoom, H0 / rigRef.closest)));
  // the camera without the lag of a pan or a turn: zoom steps are planned from it
  const ahead = camera.clone();
  function headed() {
    ahead.copy(camera); cc.getPosition(ahead.position, true); ahead.lookAt(cc.getTarget(T, true)); ahead.updateMatrixWorld(); ahead.updateProjectionMatrix(); return ahead;
  }
  const T = new THREE.Vector3(), P = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3();
  // hold `about` still through a zoom from z0: slide in the picture's plane, however the camera is turning meanwhile
  // (camera-controls slid along last frame's line of sight, so a zoom during a turn threw the view miles away)
  function slide(z0) {
    const k = 1 / z0 - 1 / camera.zoom; if (!about || !k) return;
    camera.updateMatrix(); camera.matrix.extractBasis(X, Y, P); X.multiplyScalar(about[0] * camera.right * k).addScaledVector(Y, about[1] * camera.top * k);
    cc._target.add(X); cc._targetEnd.add(X); cc._needsUpdate = true; cc.update(0);
  }
  const dist = sp => THREE.MathUtils.clamp(sp * 2, 1500, 300000);
  // Long moves fly like a map: zoom out, pan, zoom in along van Wijk and Nuij's optimal path
  // ("Smooth and efficient zooming and panning", 2003; same as d3.interpolateZoom), so you never lose your place.
  let flight = null;
  // any input ends a flight and carries on from where the camera is
  // (one that was changing scale still counts as a zoom, so it comes to rest somewhere good)
  const land = () => { if (flight) { rigRef.zoomed = flight.in_; flight = null; } };
  cc.addEventListener('controlstart', land);
  dom.addEventListener('wheel', land, { passive: true });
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
  // Turns always take the short way round: azimuths are compared modulo a full turn.
  const wrap = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
  const sph = d => ({ th: Math.atan2(d.x, d.z), ph: Math.acos(THREE.MathUtils.clamp(d.y / d.length(), -1, 1)) });

  return rigRef = {
    cc,
    closest: 30, // ft of view height the hand can zoom in to
    steer: null, // (factor, x, y, camera) => the screen point to zoom about, so a zoom never ends on blank paper (nav/steer.js)
    square: null, // a direction to look from and no other (Section, square to its cut): a hand or a new move that stops a flight half way can't leave the picture on the slant
    ground: 0, // ft: the height of the floor under your fingers, which two fingers turn about
    zoomed: 0, // which way the hand last zoomed, until something takes it up (main.js): 1 in, -1 out
    pace: null, // (dir, x, y) => true: a step of the zoom that goes to a framing of its own (core/stops.js)
    onTap: null, eager: null, onIdle: null, // a tap; does this one act without waiting for a second; the hand is off and the drawing has come to rest
    // something lying on the drawing: fingers may start from it, and a wheel over it still zooms
    through(el) { touch.over(el); el.addEventListener('wheel', e => { e.preventDefault(); dom.dispatchEvent(new e.constructor(e.type, e)); }, { passive: false }); },
    get held() { return touch.busy; }, get down() { return touch.down; },
    target: () => cc.getTarget(T, true).clone(),
    // what the middle of the screen shows at height y (Section, which looks level, has none: its target)
    over(y = 0) { const t = this.target(), d = this.dir(); return d.y > 0.1 ? t.addScaledVector(d, (y - t.y) / d.y) : t; },
    span: () => H0 / camera.zoom, heading: () => H0 / cc._zoomEnd, // where the zoom under way will end
    dir: () => cc.getPosition(P, true).sub(cc.getTarget(T, true)).normalize(),
    // look at target from direction dir with `span` feet of view height
    view(target, dir, span, smooth = true, gait = {}) {
      const t0 = cc.getTarget(new THREE.Vector3(), true), sp0 = H0 / camera.zoom;
      const far = Math.hypot(target.x - t0.x, target.z - t0.z) > 1.5 * Math.max(span, sp0) || Math.abs(Math.log(span / sp0)) > 1.2;
      if (smooth && far) return this.fly(target, dir, span, gait);
      flight = about = null; rigRef.zoomed = 0; touch.stop();
      cc.normalizeRotations();
      const d = dir.clone().normalize().multiplyScalar(dist(span));
      const done = cc.setLookAt(target.x + d.x, target.y + d.y, target.z + d.z, target.x, target.y, target.z, smooth);
      cc._sphericalEnd.theta = cc._spherical.theta + wrap(cc._sphericalEnd.theta - cc._spherical.theta);
      if (!smooth) cc._spherical.theta = cc._sphericalEnd.theta;
      cc.zoomTo(H0 / span, smooth);
      return done;
    },
    // `pace`: how much longer than usual to take; `turnBy`: how far along (0-1) any turn is done, so the rest only slides and scales
    fly(target, dir, span, { pace = 1, turnBy = 1 } = {}) {
      const t0 = cc.getTarget(new THREE.Vector3(), true), sp0 = H0 / camera.zoom;
      const path = zoomPath(t0.x, t0.z, sp0, target.x, target.z, span);
      const ms = THREE.MathUtils.clamp(Math.abs(path.S) * 520, 900, 2600) * pace;
      const a = sph(this.dir()), b = sph(dir);
      flight = { in_: Math.sign(sp0 - span), path, ms, turnBy, t: 0, y0: t0.y, y1: target.y, th0: a.th, th1: a.th + wrap(b.th - a.th), ph0: a.ph, ph1: b.ph };
      about = null; this.zoomed = 0; touch.stop(); return new Promise(res => { flight.done = res; });
    },
    get flying() { return !!flight; },
    get closing() { return flight?.in_ > 0 ? flight.path.at(1)[2] : null; }, // ft of view height a flight inwards ends at
    // frame a box from the current direction (camera-controls' fitToBox snaps the view to 90° steps, which spun it)
    fit(box, smooth = true, pad = 0.15) {
      const c = box.getCenter(new THREE.Vector3()), d = this.dir(), up = new THREE.Vector3(0, 1, 0);
      const right = new THREE.Vector3().crossVectors(up, d).normalize(), top = new THREE.Vector3().crossVectors(d, right);
      let w = 0, h = 0;
      for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
        const q = new THREE.Vector3(x, y, z).sub(c); w = Math.max(w, Math.abs(q.dot(right))); h = Math.max(h, Math.abs(q.dot(top)));
      }
      const aspect = camera.right !== undefined ? (camera.right - camera.left) / (camera.top - camera.bottom) : 1;
      return this.view(c, d, (aspect < 1 ? Math.max(2 * w, 2 * h * aspect) : Math.max(2 * h, 2 * w / aspect)) * (1 + 2 * pad), smooth); // a span is ft across a tall screen, up a wide one
    },
    moveBy(v) { const t = cc.getTarget(T, false); cc.moveTo(t.x + v.x, t.y + v.y, t.z + v.z, false); },
    rotate90(sgn) { flight = null; return cc.rotate(sgn * Math.PI / 2, 0, true); },
    // slide the picture by a part of the screen (ndc)
    slideBy(x, y) { cc.truck(-x * camera.right / camera.zoom, y * camera.top / camera.zoom, true); },
    zoomBy(f) { flight = about = null; return cc.zoomTo(held(cc._zoomEnd * f), true); },
    // zoom by f keeping the point at screen ndc (x, y) still
    zoomAt(f, x, y, instant = false) { cc._zoomInternal(Math.log(f) / (Math.log(0.95) * cc.dollySpeed), x, y, instant); },
    update(dt) {
      touch.step(dt);
      if (flight) {
        const f = flight; f.t = Math.min(1, f.t + dt * 1000 / f.ms);
        const k = ease(f.t), [x, z, w] = f.path.at(k), y = f.y0 + (f.y1 - f.y0) * k;
        const q = f.turnBy < 1 ? ease(Math.min(1, f.t / f.turnBy)) : k, d = new THREE.Vector3().setFromSphericalCoords(dist(w), f.ph0 + (f.ph1 - f.ph0) * q, f.th0 + (f.th1 - f.th0) * q);
        cc.setLookAt(x + d.x, y + d.y, z + d.z, x, y, z, false); cc.zoomTo(H0 / w, false);
        if (f.t >= 1) { flight = null; f.done(); }
      }
      if (rigRef.square && !flight) { const { th, ph } = sph(rigRef.square), e = cc._sphericalEnd, a = wrap(th - e.theta); if (Math.abs(a) > 1e-4 || Math.abs(ph - e.phi) > 1e-4) cc.rotateTo(e.theta + a, ph, true); }
      const z0 = camera.zoom, changed = cc.update(dt) || touch.busy; slide(z0);
      // Zooming and panning slide the target in the picture's plane, so far across the city it ends miles under the ground
      // and the ground falls outside near and far: a white screen. Bring it back along the line of sight, which an
      // orthographic picture can't show.
      const d = cc.getPosition(P, false).sub(cc.getTarget(T, false)).normalize();
      if (Math.abs(cc._target.y) > SUNK && d.y > 0.1) { const k = cc._target.y / d.y; cc._target.addScaledVector(d, -k); cc._targetEnd.addScaledVector(d, -k); cc._needsUpdate = true; cc.update(0); }
      // Ortho: distance doesn't change the picture, so we never move the camera to chase zoom (that fought
      // the smoothing and jittered). Near/far bracket the whole scene around the target: at least 8,000 ft,
      // so a complex never gets clipped when you zoom close.
      const sp = H0 / camera.zoom, R = THREE.MathUtils.clamp(sp * 3, 8000, 450000);
      if (camera.near !== cc.distance - R || camera.far !== cc.distance + R) { camera.near = cc.distance - R; camera.far = cc.distance + R; camera.updateProjectionMatrix(); }
      return changed;
    },
  };
}
