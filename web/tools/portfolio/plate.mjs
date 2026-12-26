// Opens the built app with a stepped clock and photographs its canvas: no interface, any size, the same picture every run.
import { createRequire } from 'module';
import fs from 'fs';
const { chromium } = createRequire(import.meta.url)('playwright'); // the preinstalled one; not a project dependency

export const PAPER = '#ffffff'; // the ground: white, so a drawing sits on the page with no frame
const BASE = process.env.URL || 'http://localhost:4173/';
const FONTS = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//;
export const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

export async function openPage(path, { w = 1440, h = 900, scale = 2, paper = PAPER } = {}) {
  const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
  p.on('pageerror', e => console.log(path, 'ERR', e.message));
  await p.route('**', async r => {
    const u = r.request().url();
    if (FONTS.test(u)) return r.continue();
    if (!u.startsWith(new URL(BASE).origin)) return r.abort(); // the live feed: plates always show berthed trains
    if (r.request().resourceType() !== 'document') return r.continue();
    const res = await r.fetch(); // the page's own paper token, set to the board ground before any script reads it
    return r.fulfill({ response: res, body: (await res.text()).replace('</head>', `<style>:root{--bg:${paper}!important}</style></head>`) });
  });
  return p;
}

// page-side helpers for a shot: complex coordinates in feet (u, v, z), berthed trains, and where a point lands on the plate
const HELP = () => {
  localStorage.setItem('nyt-onboarded-2', '1'); localStorage.setItem('nyt-intro', '1');
  let now = 0, queue = [];
  window.requestAnimationFrame = f => { queue.push(f); return queue.length; };
  performance.now = () => now;
  window.step = (n = 1, ms = 1000 / 60) => { for (let i = 0; i < n; i++) { now += ms; const q = queue; queue = []; for (const f of q) f(now); } };
  const V = (x, y, z) => __nyt.camera.position.clone().set(x, y, z);
  Object.assign(window, {
    V, at: (u, v, z) => __nyt.fx.root.localToWorld(V(u, z, -v)),
    dir: (x, y, z) => V(x, y, z).applyQuaternion(__nyt.fx.root.quaternion).normalize(),
    look: (target, d, span) => { __nyt.rig.cc.maxZoom = 1e5; __nyt.rig.view(target, d, span, false); }, // closer than the app itself goes
    hide: part => part.group.removeFromParent(), // for good: the app sets `visible` again every frame
    noPeople: () => { const out = []; __nyt.fx.root.traverse(o => { if (o.userData.person) out.push(o); }); for (const o of out) o.removeFromParent(); }, // specks, in a wide view
    berth: () => { for (const p of __nyt.fx.parts.trains) Object.assign(p.train, { phase: 'dwell', low: p.train.stop, timer: 1e9 }); },
    px: p => { const q = p.clone().project(__nyt.camera); return [(q.x + 1) / 2 * innerWidth, (1 - q.y) / 2 * innerHeight]; },
  });
};

export async function openApp(hash, size) {
  const p = await openPage(`#${hash}`, size);
  await p.addInitScript(HELP);
  await p.goto(`${BASE}?debug#${hash}`, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__nyt, null, { polling: 100 });
  await p.waitForTimeout(400);
  await p.addStyleTag({ content: 'body>*:not(#stage){display:none!important}' });
  await p.evaluate(() => { const u = __nyt.halftone.mat.uniforms; u.grain.value.copy(u.paper.value);  berth(); });
  return p;
}

export const canvas = async (p, type = 'image/png', q) =>
  Buffer.from((await p.evaluate(([t, q]) => document.querySelector('#stage canvas').toDataURL(t, q), [type, q])).split(',')[1], 'base64');

// one still: run `shot` in the page, settle, save; what the shot returns (label positions) comes back
export async function plate(file, { hash, size, shot, arg }) {
  const p = await openApp(hash, size);
  await p.evaluate(shot, arg); await p.evaluate(() => step(3));
  const marks = await p.evaluate(() => window.marks?.());
  fs.writeFileSync(file, await canvas(p));
  await p.close();
  return marks;
}
