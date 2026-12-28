// Fingers on the drawing. What you touch stays under your fingers, exactly, for as long as they are down: one finger
// slides it, two slide and scale it, and turn it once they have clearly turned. Let go while moving and it glides to a stop.
// Tap twice to come closer, tap twice and slide to zoom with one thumb, tap with two fingers to step back.
export const TURN = 0.2;          // rad two fingers turn before the drawing starts to: a plain pinch never twists it
const TAU = 0.32, TAU_ZOOM = 0.13; // s: how long a glide and a zoom take to fade
const SLOP = 9, TAP = 280, NEAR = 36, STILL = 0.09; // css px a tap may wander; ms a tap lasts and a second one may follow in; px between them; s a finger rests before letting go to stop dead
const CLOSER = 2.4, DRAG = 130;   // how much two taps zoom; px of a one-thumb slide to zoom by e

// hand: { grab(), pan(dx, dy), zoom(f, x, y), step(f, x, y) eased, turn(a, x, y), turns(), tap(e), eager(), idle() } in css px
export function createTouch(dom, hand, clock = () => performance.now()) {
  const on = new Map(); let ref = null, twist = 0, turning = false;
  let start = null, thumb = null, last = null, waiting = 0, trail = [], fling = null, wasPinch = 0, most = 0, busy = false;
  const now = () => { const p = [...on.values()], [a, b] = p; return b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x) } : { x: a.x, y: a.y, d: 0, a: 0 }; };
  const rebase = () => { ref = on.size ? now() : null; twist = 0; turning = false; trail = []; };
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  // the drawing follows to where the fingers are now
  function follow() {
    if (!ref || !on.size) return; const c = now(), t = clock();
    if (thumb) { const f = Math.exp((c.y - ref.y) / DRAG); if (f !== 1) hand.zoom(f, thumb.x, thumb.y); ref = c; return; }
    let f = 1;
    if (c.x !== ref.x || c.y !== ref.y) hand.pan(c.x - ref.x, c.y - ref.y);
    if (c.d && ref.d) {
      f = c.d / ref.d; if (f !== 1) hand.zoom(f, c.x, c.y);
      if (hand.turns()) { twist += wrap(c.a - ref.a); if (!turning && Math.abs(twist) > TURN) { turning = true; twist = 0; } if (turning && twist) { hand.turn(twist, c.x, c.y); twist = 0; } }
    }
    trail.push({ t, x: c.x - ref.x, y: c.y - ref.y, z: Math.log(f) }); while (trail.length && t - trail[0].t > 90) trail.shift();
    ref = c;
  }
  // how fast it was going over the last moments, per second
  function speed() {
    const t = clock(); trail = trail.filter(p => t - p.t < 90); if (trail.length < 2 || (t - trail.at(-1).t) / 1000 > STILL * 0.6) return null;
    const s = Math.max(0.016, (t - trail[0].t) / 1000), sum = k => trail.slice(1).reduce((a, p) => a + p[k], 0) / s;
    return { x: sum('x'), y: sum('y'), z: sum('z') };
  }
  function down(e) {
    if (e.pointerType !== 'touch' || on.has(e.pointerId)) return; const t = clock();
    if (!on.size) { most = 0; hand.grab(); fling = null; }
    follow(); on.set(e.pointerId, { x: e.clientX, y: e.clientY }); most = Math.max(most, on.size); busy = true;
    if (on.size === 1) { start = { t, x: e.clientX, y: e.clientY, moved: false, id: e.pointerId, name: e.currentTarget !== dom }; thumb = last && t - last.t < TAP && Math.hypot(last.x - e.clientX, last.y - e.clientY) < NEAR ? { x: e.clientX, y: e.clientY } : null; if (thumb) clearTimeout(waiting); } else { thumb = null; for (const id of on.keys()) hold(id); }
    rebase();
  }
  function move(e) {
    const p = on.get(e.pointerId); if (!p) return; const x = e.clientX - p.x, y = e.clientY - p.y;
    // a finger settling is not a drag
    if (start && !start.moved) { if (Math.hypot(x, y) < SLOP) return; start.moved = true; hold(e.pointerId); p.x = e.clientX; p.y = e.clientY; rebase(); return; }
    p.x = e.clientX; p.y = e.clientY;
  }
  function up(e) {
    if (!on.has(e.pointerId)) return; const t = clock(), gone = e.type === 'pointercancel';
    follow(); const v = start?.moved && !gone ? speed() : null, two = on.size === 2; on.delete(e.pointerId);
    if (two) { wasPinch = t; if (v) fling = { z: v.z, zx: ref.x, zy: ref.y, x: v.x, y: v.y }; }
    if (on.size) { rebase(); return; }
    const quick = start && !start.moved && t - start.t < TAP && !gone, was = thumb; thumb = null; last = null; ref = null;
    if (quick && most === 2) hand.step(1 / CLOSER, e.clientX, e.clientY);
    else if (quick && was) hand.step(CLOSER, was.x, was.y);
    else if (quick && most === 1 && !start.name) { // (a name's own press is its own business)
      if (hand.eager(e)) hand.tap(e); else { last = { t, x: e.clientX, y: e.clientY }; waiting = setTimeout(() => hand.tap(e), TAP); } }
    // the two fingers of a pinch never lift at once: the drawing goes on as the pair left it
    if (t - wasPinch > 160) fling = v && !was && most === 1 ? { x: v.x, y: v.y, z: 0 } : most > 1 && v ? { x: v.x, y: v.y, z: 0 } : null;
    if (fling && Math.hypot(fling.x, fling.y) < 60) fling.x = fling.y = 0;
    if (fling && Math.abs(fling.z) < 0.25) fling.z = 0;
  }
  // a finger that moves belongs to the drawing, whatever it came down on, and even if that goes away under it
  const hold = id => dom.setPointerCapture?.(id);
  const listen = el => { for (const [k, f] of [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up]]) el.addEventListener(k, f); };
  listen(dom);
  // the second finger of a pinch counts wherever it lands, a control included
  dom.ownerDocument?.addEventListener('pointerdown', e => { if (on.size) down(e); }, true);
  return {
    // names and lenses lie over the drawing: a drag or a pinch may start on one
    over: listen,
    get down() { return on.size > 0; },
    get busy() { return busy; }, // fingers down, or the glide they left
    stop() { fling = null; },
    step(dt) {
      if (on.size) { follow(); return; }
      if (fling) {
        const k = TAU * (1 - Math.exp(-dt / TAU)), kz = TAU_ZOOM * (1 - Math.exp(-dt / TAU_ZOOM));
        if (fling.x || fling.y) hand.pan(fling.x * k, fling.y * k);
        if (fling.z) hand.zoom(Math.exp(fling.z * kz), fling.zx, fling.zy);
        fling.x *= Math.exp(-dt / TAU); fling.y *= Math.exp(-dt / TAU); fling.z *= Math.exp(-dt / TAU_ZOOM);
        if (Math.hypot(fling.x, fling.y) < 12 && Math.abs(fling.z) < 0.03) fling = null;
      }
      if (!fling && busy) { busy = false; hand.idle(); }
    },
  };
}
