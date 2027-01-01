// Runs inside the page, on any browser: plays the same journey with synthetic fingers or a mouse, and times every screen
// refresh. Each function stands alone, so it can also be handed to a page as text (run.mjs, or a site already open).

// count what the page asks of the graphics chip; call before the app starts to see its memory too. Counting slows the page,
// so a run that is timed goes without it
export function watch(w) {
  if (w.__gpu) return w.__gpu;
  const g = w.__gpu = { calls: 0, tris: 0, bytes: 0, peak: 0, stall: 0, breakIt: null }, P = w.WebGL2RenderingContext.prototype;
  const wrap = (k, f) => { const was = P[k]; P[k] = function (...a) { const r = was.apply(this, a); f.call(this, a, r); return r; }; };
  const n = (mode, count, times = 1) => { g.calls++; if (mode === 4) g.tris += count / 3 * times; };
  wrap('drawArrays', a => n(a[0], a[2])); wrap('drawElements', a => n(a[0], a[1]));
  wrap('drawArraysInstanced', a => n(a[0], a[2], a[3])); wrap('drawElementsInstanced', a => n(a[0], a[1], a[4]));
  // what each texture, buffer and render target holds, by the object bound when it was filled
  const held = new Map(), set = (o, k, b) => { if (!o) return; const m = held.get(o) || {}; g.bytes += b - (m[k] || 0); m[k] = b; held.set(o, m); g.peak = Math.max(g.peak, g.bytes); };
  const gone = o => { const m = held.get(o); if (m) { for (const b of Object.values(m)) g.bytes -= b; held.delete(o); } };
  const px = f => ({ 0x8058: 4, 0x8C43: 4, 0x81A5: 2, 0x81A6: 4, 0x8CAC: 4, 0x88F0: 4, 0x8CAD: 8, 0x881A: 8, 0x8814: 16, 0x8229: 1, 0x822B: 2 }[f] || 4), tex = t => ({ 0x0DE1: 0x8069, 0x806F: 0x806A, 0x8C1A: 0x8C1D }[t] || 0x8514);
  const on = (gl, t) => gl.getParameter(tex(t));
  wrap('texStorage2D', function ([t, levels, f, W, H]) { set(on(this, t), 's', W * H * px(f) * (levels > 1 ? 4 / 3 : 1) * (tex(t) === 0x8514 ? 6 : 1)); });
  wrap('texStorage3D', function ([t, levels, f, W, H, D]) { set(on(this, t), 's', W * H * D * px(f) * (levels > 1 ? 4 / 3 : 1)); });
  wrap('texImage2D', function (a) { const s = a[a.length - 1], W = a.length > 6 ? a[3] : s?.width || 0, H = a.length > 6 ? a[4] : s?.height || 0; set(on(this, a[0]), a[0] + '/' + a[1], W * H * px(a[2])); });
  wrap('renderbufferStorage', function ([, f, W, H]) { set(this.getParameter(0x8CA7), 's', W * H * px(f)); });
  wrap('renderbufferStorageMultisample', function ([, s, f, W, H]) { set(this.getParameter(0x8CA7), 's', W * H * px(f) * Math.max(1, s)); });
  wrap('bufferData', function ([t, d]) { set(this.getParameter(t === 0x8893 ? 0x8895 : t === 0x8892 ? 0x8894 : 0x8A28), 's', typeof d === 'number' ? d : d?.byteLength || 0); });
  for (const k of ['deleteTexture', 'deleteBuffer', 'deleteRenderbuffer']) wrap(k, a => gone(a[0]));
  return g;
}

export async function journey(w, { touch = false, station = 'fulton', next = '77-st-r', secs = 1, refresh = 16.7, say = () => {} } = {}) {
  const d = w.document, g = w.__gpu, canvas = d.querySelector('#stage canvas'), gl = canvas.getContext('webgl2');
  const hold = w.Element.prototype.setPointerCapture; w.Element.prototype.setPointerCapture = function (id) { try { hold.call(this, id); } catch { /* a synthetic finger */ } };
  const wait = ms => new Promise(r => w.setTimeout(r, ms)), tick = () => new Promise(r => w.requestAnimationFrame(r)), W = () => w.innerWidth, H = () => w.innerHeight;
  const until = async (f, ms) => { const t = w.performance.now(); while (!f() && w.performance.now() - t < ms) await tick(); return w.performance.now() - t; };
  const fire = (el, type, id, x, y, b = 0) => el.dispatchEvent(new w.PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: id, pointerType: touch ? 'touch' : 'mouse', isPrimary: id === 71, clientX: x, clientY: y, button: type === 'pointermove' ? -1 : b, buttons: type === 'pointerup' ? 0 : b === 2 ? 2 : 1 }));
  const mid = a => (a.length ? a.slice().sort((x, y) => x - y)[a.length >> 1] : 0), at = (a, q) => (a.length ? a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))] : 0);
  const sharp = () => canvas.width / canvas.clientWidth;
  const out = {}, r1 = n => +n.toFixed(1);

  const late = Math.max(1.5 * refresh, 20); // a drop under 50 a second is one you see, on any screen

  // time every refresh while `move(k)`, k from 0 to 1, plays for `s` seconds
  async function time(name, s, move) {
    say(name); const gaps = [], from = { calls: g?.calls, tris: g?.tris }; let drawn = 0, calls = g?.calls || 0, low = sharp();
    const t0 = await tick(); let l = t0, n = t0;
    while (n - t0 < s * 1000) { move?.(Math.min(1, (n - t0) / s / 1000)); n = await tick(); gaps.push(n - l); l = n; low = Math.min(low, sharp()); if (g && g.calls !== calls) { calls = g.calls; drawn++; } }
    const sum = gaps.reduce((a, b) => a + b, 0);
    out[name] = { fps: r1(1000 * gaps.length / sum), p50: r1(mid(gaps)), p95: r1(at(gaps, 0.95)), worst: r1(Math.max(...gaps)), late: r1(100 * gaps.filter(x => x > late).reduce((a, b) => a + b, 0) / sum), sharp: r1(low), ...(g && { drawsPerSec: Math.round((g.calls - from.calls) / sum * 1000), busy: r1(100 * drawn / gaps.length), trisPerSec: Math.round((g.tris - from.tris) / sum * 1000) }) };
  }
  // one finger or the mouse: down, along a path, up
  async function drag(name, el, path, { s = 1.6 * secs, b = 0, fingers = 1 } = {}) {
    const p = k => path(k), start = p(0); start.forEach(([x, y], i) => fire(el, 'pointerdown', 71 + i, x, y, b));
    await time(name, s, k => p(k).forEach(([x, y], i) => fire(el, 'pointermove', 71 + i, x, y, b)));
    p(1).forEach(([x, y], i) => fire(el, 'pointerup', 71 + i, x, y, b)); await wait(500);
  }
  const wave = k => Math.sin(k * Math.PI * 2), pair = (r, a) => [[W() / 2 + r * Math.cos(a), H() / 2 + r * Math.sin(a)], [W() / 2 - r * Math.cos(a), H() / 2 - r * Math.sin(a)]];
  const slide = k => [[W() * (0.55 + 0.22 * wave(k)), H() * (0.5 + 0.12 * wave(2 * k))]];
  const zoom = async name => (touch ? drag(name, canvas, k => pair(70 + 45 * wave(k), 0.4)) : (await time(name, 1.6 * secs, k => canvas.dispatchEvent(new w.WheelEvent('wheel', { deltaY: k < 0.5 ? -24 : 24, clientX: W() * 0.55, clientY: H() / 2, bubbles: true, cancelable: true }))), wait(500)));
  const turn = name => (touch ? drag(name, canvas, k => pair(90, 0.2 + 1.1 * k)) : drag(name, canvas, k => [[W() * (0.4 + 0.25 * k), H() / 2]], { b: 2 }));
  // open a station by its address: how long until it is on screen, and the longest the page froze on the way
  async function open(name, id) {
    say(name); const t0 = w.performance.now(), gaps = []; let l = t0, on = 0; w.location.hash = id;
    while (w.performance.now() - t0 < 30000) { const n = await tick(); gaps.push(n - l); l = n; if (!on && d.body.classList.contains('mode-station') && !(canvas.width < 3)) on = n - t0; if (on && n - t0 > on + 1500) break; }
    out[name] = { ms: Math.round(on), freeze: Math.round(Math.max(...gaps)) };
  }
  // what one refresh costs: the script alone, then with the chip finished (read a pixel back, which waits for it)
  async function cost(name) {
    say(name); const raf = w.requestAnimationFrame, clear = gl.clear, script = [], whole = [], one = new Uint8Array(4); let drew = false;
    gl.clear = function (m) { drew = true; clear.call(gl, m); };
    w.requestAnimationFrame = f => raf.call(w, t => { drew = false; const a = w.performance.now(); f(t); if (!drew) return; script.push(w.performance.now() - a); const was = gl.getParameter(0x8CA6); gl.bindFramebuffer(0x8D40, null); gl.readPixels(0, 0, 1, 1, 0x1908, 0x1401, one); gl.bindFramebuffer(0x8D40, was); whole.push(w.performance.now() - a); });
    for (const s = w.performance.now(); w.performance.now() - s < 1500 * secs;) await new Promise(r => raf.call(w, r));
    w.requestAnimationFrame = raf; delete gl.clear; out[name] = { script: r1(mid(script)), p50: r1(mid(whole)), p95: r1(at(whole, 0.95)), n: whole.length };
  }

  const view = v => d.querySelector(`[data-view=${v}]`).click();
  await time('city, still', 1.5 * secs); await drag('city, slide', canvas, slide); await zoom('city, zoom');
  await open('open a station', station); if (g) out.memory = { station: Math.round(g.bytes / 1e6) };
  await wait(1500); await time('station, still', 2 * secs); await cost('one drawing');
  await drag('station, slide', canvas, slide); await zoom('station, zoom'); await turn('station, turn');
  const stack = d.querySelector('#cut .stack'), box = stack?.getBoundingClientRect();
  if (box?.height) { const x = box.left + box.width / 2; await drag('cut through the levels', stack, k => [[x, box.top + 12 + (box.height - 30) * (1 - Math.abs(2 * k - 1))]]); }
  view('section'); await time('change to section', 1.5 * secs); await drag('section, slide', canvas, slide);
  view('walk'); await wait(1200); { const key = t => w.dispatchEvent(new w.KeyboardEvent(t, { code: 'KeyW', key: 'w', bubbles: true })); key('keydown'); await time('walk', 2 * secs); key('keyup'); }
  view('axon'); await wait(1500); await time('station, still again', 1.5 * secs);
  await open('open the next station', next); w.location.hash = 'map'; await wait(1200); if (g) Object.assign(out.memory, { after: Math.round(g.bytes / 1e6), peak: Math.round(g.peak / 1e6) });
  const e = gl.getExtension('WEBGL_debug_renderer_info');
  return { device: { gpu: e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '', ua: w.navigator.userAgent, dpr: w.devicePixelRatio, view: [W(), H()], refresh: r1(refresh), touch }, steps: out };
}
