// The judge without a device: what a phone and a desktop are asked to download, draw and hold, and pictures for the eye.
// Emulated graphics say nothing about speed, so speed is left blank here; open device.html on the real thing for that.
//   npm run build && npx vite preview --port 4173 &   node evals/device/run.mjs [--only phone] [--shots dir] [--json file] [--fault leak]
// URL=<site> judges a deployed copy (its downloads are then the compressed ones people get).
import { createRequire } from 'module';
import fs from 'fs';
import { watch } from './probe.js';
import { QUESTIONS, score } from './score.js';
const { chromium } = createRequire(import.meta.url)('playwright'); // the preinstalled one; not a project dependency
const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const BASE = process.env.URL || 'http://localhost:4173/', SHOTS = arg('--shots'), FAULT = arg('--fault'), HEAVY = 'fulton', VISITS = ['77-st-r', HEAVY, '77-st-r', HEAVY];
const KINDS = { phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 }, desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 } };
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function page(kind, hash, query = '') {
  const p = await (await b.newContext({ ...KINDS[kind], reducedMotion: 'reduce' })).newPage(); p.setDefaultTimeout(90000); p.on('pageerror', e => console.log(kind, 'ERR', e.message));
  await p.addInitScript(`for (const k of ['nyt-intro', 'nyt-welcome']) try { localStorage.setItem(k, '1'); } catch {} (${watch})(window);`);
  const net = await p.context().newCDPSession(p); await net.send('Network.enable'); p.bytes = 0; net.on('Network.loadingFinished', e => { p.bytes += e.encodedDataLength; });
  await p.goto(BASE + query + hash); await p.waitForFunction(() => !document.getElementById('loading') && document.querySelector('#stage canvas'));
  return p;
}
// until what it holds and what it draws stop changing: software graphics take their time
async function settled(p) {
  let was = '', same = 0;
  for (const t0 = Date.now(); same < 2 && Date.now() - t0 < 45000;) { const now = await p.evaluate(async () => { const r = () => new Promise(requestAnimationFrame); await r(); await r(); const c = __gpu.calls; await r(); return `${Math.round(__gpu.bytes / 1e6)} ${Math.round((__gpu.calls - c) / 100)}`; }); same = now === was ? same + 1 : 0; was = now; await p.waitForTimeout(800); }
}
const opened = (p, id) => p.evaluate(async id => { await __nyt.open(id, { whole: true }); }, id);
// bytes to see the city, as a first visit
async function city(kind) { const p = await page(kind, '#map'); await p.waitForTimeout(4000); const n = p.bytes; await p.close(); return { city_mb: { v: +(n / 1e6).toFixed(1) } }; }
// one whole drawing of the heaviest station, what it holds, and what a visit leaves behind
async function heavy(kind) {
  const p = await page(kind, `#${HEAVY}`, '?debug'); await settled(p);
  if (FAULT === 'leak') await p.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2'), keep = window.keep = []; addEventListener('popstate', () => 0); const was = history.pushState; history.pushState = function (...a) { const t = gl.createTexture(); gl.bindTexture(3553, t); gl.texStorage2D(3553, 1, 0x8058, 2048, 2048); keep.push(t); return was.apply(this, a); }; });
  const one = await p.evaluate(async () => { const r = () => new Promise(requestAnimationFrame), a = []; await r(); for (let i = 0; i < 4; i++) { const c = __gpu.calls, t = __gpu.tris; await r(); a.push([__gpu.calls - c, __gpu.tris - t]); } return a.reduce((x, y) => [x[0] + y[0] / a.length, x[1] + y[1] / a.length], [0, 0]); });
  const held = [await p.evaluate(() => __gpu.bytes)];
  for (const id of kind === 'phone' || kinds.length === 1 ? VISITS : []) { // what is left behind is the same drawing on any screen: once is enough
    await opened(p, id); await settled(p); if (id === HEAVY) held.push(await p.evaluate(() => __gpu.bytes)); }
  await p.close(); const mb = held.map(n => n / 1e6);
  // the first return may fill caches meant to stay; what the second adds is left behind
  return { calls: { v: Math.round(one[0]) }, tris_k: { v: Math.round(one[1] / 1000) }, memory_mb: { v: Math.round(mb[0]) }, ...(mb.length > 1 && { leak_mb: { v: +Math.max(0, (mb[2] - mb[1]) / 2).toFixed(1) } }), held: mb.map(Math.round) };
}
// the drawings as they rest, for the jury (jury.md)
const click = v => `document.querySelector('[data-view=${v}]').click()`;
const VIEWS = { map: ['#map'], whole: [`#${HEAVY}`], cut: [`#${HEAVY}`, `document.querySelector('#cut .stops button:nth-child(3)').click()`], section: [`#${HEAVY}`, click('section')], plan: [`#${HEAVY}`, click('plan')], walk: [`#${HEAVY}`, click('walk')], small: ['#77-st-r'] };
async function shots(kind) {
  const p = await page(kind, `#${HEAVY}`, '?debug'); let was = `#${HEAVY}`; await settled(p);
  for (const [name, [hash, js]] of Object.entries(VIEWS)) {
    if (hash !== was) await p.evaluate(h => { location.hash = h; }, hash); else if (name === 'cut') await p.waitForTimeout(500); was = hash;
    if (js) await p.evaluate(js); await settled(p); await p.waitForTimeout(1500); await p.screenshot({ path: `${SHOTS}/${kind}-${name}.png` });
  }
  await p.close();
}

const kinds = Object.keys(KINDS).filter(k => !arg('--only') || arg('--only') === k), all = {};
await Promise.all(kinds.map(async kind => {
  const [a, h] = await Promise.all([city(kind), heavy(kind), SHOTS && shots(kind)]); all[kind] = { got: { ...a, ...h } };
}));
for (const [kind, r] of Object.entries(all)) { r.got.leak_mb ??= all.phone?.got.leak_mb; if (!r.got.leak_mb) delete r.got.leak_mb; r.score = score(r.got, { kind, real: false }); }
await b.close();
for (const [kind, { got, score: s }] of Object.entries(all)) {
  console.log(`\n${kind}  (visits hold ${got.held.join(', ')} MB)`);
  for (const [q, name] of Object.entries(QUESTIONS)) { console.log(`  ${name}: ${s[q].mark ?? 'not measured here'}${s[q].mark && s[q].partial ? ' so far' : ''}`); for (const r of s[q].rows) if (!r.blank) console.log(`    ${r.mark}  ${r.k} ${r.v}`); }
}
if (arg('--json')) fs.writeFileSync(arg('--json'), JSON.stringify(all, null, 1));
