// Kinematic walker on the nav mesh: acceleration, friction, wall sliding, stairs change height. No three.js.
import { STEP } from './navmesh.js';
const LIFT = 2; // an elevator is this many times faster than the walk that took it
export const WALK = 10, RUN = 24, ACCEL = 60, FRICTION = 14, STAIR = 2.5; // stairs take this many times longer on a found walk, so you see the climb

export function createMover(nav, start) {
  const room0 = nav.byId.get(start.room) || nav.locate(start.u, start.v, start.z ?? 0);
  const s = { u: start.u, v: start.v, z: nav.z(room0, start.u, start.v), room: room0.id, vu: 0, vv: 0, heading: 0, moving: false };

  // an elevator, once taken, goes to its floor: `ft` more of the ride; returns what is left of it
  let ride = null;
  function lift(ft) {
    const d = ride - s.z, go = ft * LIFT; s.moving = false;
    if (Math.abs(d) > go) { s.z += Math.sign(d) * go; return 0; }
    s.z = ride; ride = null; return ft - Math.abs(d) / LIFT;
  }

  function tryMove(u, v) {
    const r = nav.locate(u, v, s.z);
    if (!r || nav.barred(nav.byId.get(s.room), [s.u, s.v], [u, v])) return false;
    s.u = u; s.v = v; s.room = r.id; s.z = nav.z(r, u, v);
    return true;
  }

  // intent: {u, v} desired direction in the complex frame (any length), run: bool. dt seconds.
  function tick(intent, dt) {
    if (ride !== null) { lift((intent.run ? RUN : WALK) * dt); return s; }
    let iu = intent.u || 0, iv = intent.v || 0;
    const len = Math.hypot(iu, iv);
    if (len > 1) { iu /= len; iv /= len; }
    const max = intent.run ? RUN : WALK;
    if (len > 0.01) {
      s.vu += (iu * max - s.vu) * Math.min(1, ACCEL * dt / max);
      s.vv += (iv * max - s.vv) * Math.min(1, ACCEL * dt / max);
      s.heading = Math.atan2(iv, iu);
    } else {
      const k = Math.max(0, 1 - FRICTION * dt);
      s.vu *= k; s.vv *= k;
    }
    const sp = Math.hypot(s.vu, s.vv);
    if (sp > max) { s.vu *= max / sp; s.vv *= max / sp; }
    s.moving = sp > 0.3;
    const du = s.vu * dt, dv = s.vv * dt;
    if (du === 0 && dv === 0) return s;
    if (tryMove(s.u + du, s.v + dv)) return s;
    // slide: keep the component that is still allowed
    const okU = tryMove(s.u + du, s.v);
    const okV = tryMove(s.u, s.v + dv);
    if (!okU) s.vu = 0;
    if (!okV) s.vv = 0;
    return s;
  }
  // walk `pace` ft/s along a found path (nav/path.js), taking the points off it as they are reached
  function along(path, pace, dt) {
    let left = pace * dt; s.vu = s.vv = 0; s.moving = path.length > 0;
    if (ride !== null) left = lift(left);
    while (path.length && left > 0) {
      const p = path[0], r = nav.byId.get(p.room);
      if (p.room !== s.room && !r.ramp && !nav.byId.get(s.room).ramp && Math.abs(r.z - s.z) > STEP) { s.room = p.room; ride = r.z; left = lift(left); continue; }
      const du = p.u - s.u, dv = p.v - s.v, d = Math.hypot(du, dv), go = left / (r.ramp ? STAIR : 1);
      if (d > 1e-6) s.heading = Math.atan2(dv, du);
      const k = d > go ? go / d : 1;
      s.u += du * k; s.v += dv * k; s.room = p.room; s.z = nav.z(r, s.u, s.v);
      if (k < 1) return s;
      left -= d * (r.ramp ? STAIR : 1); path.shift();
    }
    return s;
  }
  return { state: s, tick, along, teleport: (u, v, room) => { const r = nav.byId.get(room); s.u = u; s.v = v; s.room = room; s.z = nav.z(r, u, v); s.vu = s.vv = 0; ride = null; } };
}
