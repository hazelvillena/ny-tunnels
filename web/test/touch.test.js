// What you touch stays under your fingers (src/core/touch.js, on the camera of src/core/camera.js).
import { it, expect, vi, beforeAll, afterAll } from 'vitest';
import * as THREE from 'three';
import { createRig } from '../src/core/camera.js';

const page = { addEventListener() {}, removeEventListener() {} };
beforeAll(() => { for (const [k, v] of Object.entries({ DOMRect: class {}, window: page, document: page })) vi.stubGlobal(k, v); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }); });
afterAll(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
const H0 = 150000, W = 393, H = 852;
function phone() {
  const on = {}, dom = { ...page, addEventListener: (k, f) => (on[k] ??= []).push(f), ownerDocument: page, setAttribute() {}, style: {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }) };
  const s = H0 * H / W, cam = new THREE.OrthographicCamera(-H0 / 2, H0 / 2, s / 2, -s / 2, 1, 1e6), rig = createRig(cam, dom, H0), taps = [];
  rig.onTap = e => taps.push(e);
  rig.view(new THREE.Vector3(13900, 0, 600), new THREE.Vector3(1, 1, 1), 3000, false); rig.update(0.016);
  const send = (type, id, x, y) => on[type].forEach(f => f({ type, currentTarget: dom, pointerId: id, pointerType: 'touch', clientX: x, clientY: y, buttons: 1 }));
  const tick = (n = 1) => { for (let i = 0; i < n; i++) { vi.advanceTimersByTime(16); rig.update(0.016); cam.updateMatrixWorld(); } };
  const under = (x, y) => new THREE.Vector3(x / W * 2 - 1, 1 - y / H * 2, 0).unproject(cam);
  const at = p => { cam.updateMatrixWorld(); const q = p.clone().project(cam); return [(q.x + 1) / 2 * W, (1 - q.y) / 2 * H]; };
  return { cam, rig, send, tick, under, at, taps };
}
const near = (a, b, d = 0.6) => { expect(Math.abs(a[0] - b[0]), `x ${a} ${b}`).toBeLessThan(d); expect(Math.abs(a[1] - b[1]), `y ${a} ${b}`).toBeLessThan(d); };

it('one finger: the spot under it stays under it, with no lag', () => {
  const { send, tick, under, at } = phone(); tick(); send('pointerdown', 1, 200, 400); send('pointermove', 1, 212, 400); tick(); const p = under(212, 400);
  for (let i = 1; i <= 20; i++) { send('pointermove', 1, 212 + 5 * i, 400 - 7 * i); tick(); near(at(p), [212 + 5 * i, 400 - 7 * i]); }
});
it('a pinch: both spots stay under both fingers, wherever on the screen, and it never twists', () => {
  const { send, tick, under, at, rig } = phone(); tick(); send('pointerdown', 1, 60, 200); send('pointerdown', 2, 120, 260); send('pointermove', 1, 50, 190); tick(); send('pointermove', 1, 49, 189); tick();
  const a = under(49, 189), b = under(120, 260), d = rig.dir().clone();
  for (let i = 1; i <= 30; i++) { send('pointermove', 1, 49 - i, 189 - i); send('pointermove', 2, 120 + 4 * i, 260 + 4 * i); tick(); }
  near(at(a), [19, 159], 1.5); near(at(b), [240, 380], 1.5); expect(rig.dir().distanceTo(d)).toBeLessThan(1e-6);
});
it('two fingers that clearly turn, turn the drawing about them', () => {
  const { send, tick, rig, under, at } = phone(); tick(); send('pointerdown', 1, 100, 300); send('pointerdown', 2, 200, 300); send('pointermove', 2, 200, 310); tick();
  const d = rig.dir().clone(), ground = () => { const p = under(150, 300), k = rig.dir(); return p.addScaledVector(k, -p.y / k.y); }, p = ground();
  for (let i = 1; i <= 40; i++) { const t = i * 0.03; send('pointermove', 1, 150 - 50 * Math.cos(t), 300 - 50 * Math.sin(t)); send('pointermove', 2, 150 + 50 * Math.cos(t), 300 + 50 * Math.sin(t)); tick(); }
  const turned = Math.acos(rig.dir().clone().setY(0).normalize().dot(d.setY(0).normalize())); expect(turned).toBeGreaterThan(0.8); expect(turned).toBeLessThan(1.2);
  near(at(p), [150, 300], 8);
});
it('let go while moving and it glides to a stop; rest first and it stays', () => {
  for (const rest of [false, true]) {
    const { send, tick, rig } = phone(); tick(); send('pointerdown', 1, 200, 400);
    for (let i = 1; i <= 12; i++) { send('pointermove', 1, 200, 400 - 12 * i); tick(); }
    if (rest) tick(12); const t0 = rig.over(); send('pointerup', 1, 200, 256); tick(3); const t1 = rig.over(); tick(200); const t2 = rig.over(); tick(20);
    if (rest) expect(t2.distanceTo(t0)).toBeLessThan(1e-2); else { expect(t1.distanceTo(t0)).toBeGreaterThan(20); expect(t2.distanceTo(t1)).toBeGreaterThan(20); }
    expect(rig.over().distanceTo(t2)).toBeLessThan(1e-2); expect(rig.held).toBe(false);
  }
});
it('one tap opens, two come closer, two fingers step back', () => {
  const tap = (p, x, y) => { p.send('pointerdown', 1, x, y); p.tick(3); p.send('pointerup', 1, x, y); };
  let p = phone(); p.tick(); tap(p, 100, 300); expect(p.taps.length).toBe(0); p.tick(30); expect(p.taps.length).toBe(1);
  p = phone(); p.tick(); const z = p.cam.zoom, w = p.under(100, 300); tap(p, 100, 300); p.tick(5); tap(p, 104, 302); p.tick(150); expect(p.taps.length).toBe(0); expect(p.cam.zoom / z).toBeCloseTo(2.4, 1); near(p.at(w), [94.4, 297.2], 1);
  p = phone(); p.tick(); const y = p.cam.zoom; p.send('pointerdown', 1, 100, 300); p.send('pointerdown', 2, 200, 300); p.tick(4); p.send('pointerup', 1, 100, 300); p.send('pointerup', 2, 200, 300); p.tick(150); expect(p.cam.zoom / y).toBeCloseTo(1 / 2.4, 1);
});
