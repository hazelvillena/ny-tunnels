// What render/spare.js leaves out and render/still.js joins leaves the picture as it was: each drawing, frozen, with it and without it.
// (HAIR: joined, a wall's corner is rounded once more, so a hairline may shift by a pixel here and there.)
//   npm run build && npx vite preview --port 4173 &   node evals/device/same.mjs [--only fulton,77-st-r] [--states 'section,walk']
import { createRequire } from 'module';
import { watch } from './probe.js';
const { chromium } = createRequire(import.meta.url)('playwright'); // the preinstalled one; not a project dependency
const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const BASE = process.env.URL || 'http://localhost:4173/', IDS = arg('--only')?.split(',') || ['fulton', '77-st-r', '14-st-union-sq-l', 'jackson-hts-roosevelt-av-74-st-7'];
const view = v => `document.querySelector('[data-view=${v}]').click()`, level = n => `document.querySelector('#cut .stops button:nth-child(${n})').click()`;
const STATES = [['axon', '0'], ['turned', 'dispatchEvent(new KeyboardEvent("keydown", { code: "KeyR" }))'], ['cut 2', level(2)], ['cut between floors', '__nyt.fx.setCut(__nyt.fx.levels.at(-1).z + 5)'], ['last level', level('last-child').replace('nth-child(last-child)', 'last-child')], ['plan', view('plan')], ['section', view('section')], ['walk', view('walk')]];
const ASKED = arg('--states')?.split(','), TODO = STATES.filter(([name]) => !ASKED || ASKED.includes(name));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); let bad = 0; const HAIR = 640 * 480 / 1000;
// until the camera has come to rest (software graphics take their time)
const still = p => p.evaluate(async () => { let was = '', same = 0; for (const t = Date.now(); same < 4 && Date.now() - t < 15000;) { await new Promise(requestAnimationFrame); const now = [...__nyt.camera.matrixWorld.elements, __nyt.camera.zoom].map(n => n.toFixed(5)).join(); same = now === was ? same + 1 : 0; was = now; } });
async function run(id) {
  const p = await (await b.newContext({ viewport: { width: 640, height: 480 }, reducedMotion: 'reduce' })).newPage(); p.setDefaultTimeout(60000); p.once('pageerror', e => { bad++; console.log(id, 'ERR', e.message); });
  await p.addInitScript(`for (const k of ['nyt-intro', 'nyt-welcome']) localStorage.setItem(k, '1'); (${watch})(window);
    const raf = requestAnimationFrame.bind(window); let held = null; window.requestAnimationFrame = f => (held ? (held.push(f), 0) : raf(f)); const clock = performance.now.bind(performance), date = Date.now; window.freeze = on => { const t = clock(), d = date(); performance.now = on ? () => t : clock; Date.now = on ? () => d : date; if (on) held = []; else { const q = held; held = null; q.forEach(f => raf(f)); } }; window.again = t => { const q = held; held = []; q.forEach(f => f(t)); };`);
  await p.route('**', r => (r.request().url().startsWith(new URL(BASE).origin) ? r.continue() : r.abort()));
  await p.goto(`${BASE}?debug#${id}`); await p.waitForFunction(() => window.__nyt && !document.getElementById('loading')); await p.waitForTimeout(3500);
  for (const [name, js] of TODO) {
    await p.evaluate(js);
    const take = async () => { await p.waitForTimeout(1200); await still(p); return p.evaluate(async () => {
      freeze(true); await new Promise(r => setTimeout(r, 1200)); const { scene } = __nyt, gl = document.querySelector('#stage canvas').getContext('webgl2'), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, t = performance.now();
      const shot = () => { again(t); again(t); const c = __gpu.calls; again(t); again(t); const px = new Uint8Array(W * H * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); return { px, calls: (__gpu.calls - c) / 2 }; };
      const diff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 2) n++; return n; };
      const on = shot(), off = (Object.assign(scene.userData, { spare: false, join: false }), shot()), twice = (Object.assign(scene.userData, { spare: true, join: true }), shot()); freeze(false); return { noise: diff(on.px, twice.px), moved: diff(on.px, off.px), at: (() => { for (let i = 0, k = 0; i < on.px.length; i += 4) if (Math.abs(on.px[i] - off.px[i]) + Math.abs(on.px[i + 1] - off.px[i + 1]) > 2 && ++k === 5) return [i / 4 % W, H - Math.floor(i / 4 / W), [...on.px.slice(i, i + 3)], [...off.px.slice(i, i + 3)]]; })(), on: on.calls, off: off.calls };
    }); };
    let r = await take(); for (let i = 0; i < 2 && (r.noise || !r.off); i++) r = await take(); // not at rest yet, or no frame to look at
    if (!r.off || r.moved > r.noise + HAIR) bad++; console.log(`${id.padEnd(20)} ${name.padEnd(20)} ${r.off} orders, now ${r.on}; ${r.moved} pixels differ${r.noise ? ` (${r.noise} by themselves)` : ''} ${r.at ? JSON.stringify(r.at) : ''}`);
  }
  await p.close();
}
await Promise.all(IDS.map(id => run(id).catch(e => { bad++; console.log(id, 'ERR', e.message.split('\n')[0]); }))); await b.close(); process.exit(bad ? 1 : 0);
