// The Library's station pictures: each station alone, from the same side and at one scale, without the page around it.
// Usage: npm run build && npx vite preview --port 4173 &
//   node tools/plates.mjs            the stations that have no picture yet
//   node tools/plates.mjs --all      every station;  --complex 77-st-r,fulton  these
import { createRequire } from 'module';
import fs from 'fs';
const { chromium } = createRequire(import.meta.url)('playwright');

const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const OUT = 'public/img/stations/', BASE = process.env.URL || 'http://localhost:4173/?debug&plate';
const W = 640, H = 453, FT = 700, WIDE = 1.08; // px; ft across every picture (a station longer than that is fitted, with this margin)
const reg = JSON.parse(fs.readFileSync('public/data/complexes/index.json')).complexes, only = arg('--complex')?.split(',');
const todo = reg.filter(c => (only ? only.includes(c.id) : process.argv.includes('--all') || !fs.existsSync(`${OUT}${c.id}.webp`)));
fs.mkdirSync(OUT, { recursive: true });

const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = async () => {
  const p = await (await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })).newPage();
  await p.route('**', r => (r.request().url().startsWith(new URL(BASE).origin) ? r.continue() : r.abort()));
  await p.addInitScript(() => localStorage.setItem('nyt-intro', '1'));
  await p.goto(BASE); await p.waitForFunction(() => window.__nyt && !document.getElementById('loading'), null, { timeout: 60000 });
  await p.addStyleTag({ content: 'body > *:not(#stage), #stage > *:not(canvas) { visibility: hidden !important }' });
  return p;
};
const work = async () => {
  const p = await page();
  for (let c; (c = todo.shift());) {
    await p.evaluate(id => __nyt.open(id, { quiet: true, there: true }), c.id); // the same page for every station: only the first load costs
    const err = await p.evaluate(async ([FT, WIDE]) => {
      const { fx, rig, halftone } = __nyt, rooms = fx.nav.rooms.filter(r => r.kind !== 'street' && !r.mate), t = fx.overview.target.clone(), d = fx.overview.dir;
      halftone.mat.uniforms.strength.value = 0; // no patterns: the page's own paper shows round it
      const right = t.clone().set(d.z, 0, -d.x).normalize(), up = d.clone().cross(right), lo = [1e9, 1e9], hi = [-1e9, -1e9];
      for (const r of rooms) for (const u of [r.rect[0], r.rect[2]]) for (const v of [r.rect[1], r.rect[3]]) for (const z of r.ramp ? [r.ramp.z0, r.ramp.z1] : [r.z, r.z + 10]) {
        const q = fx.root.localToWorld(t.clone().set(u, z, -v)); [q.dot(right), q.dot(up)].forEach((x, i) => { lo[i] = Math.min(lo[i], x); hi[i] = Math.max(hi[i], x); });
      }
      fx.root.traverse(o => { const q = o.userData.part; if (q && (q.id === 'street' || q.id === 'lid') && q.group) q.group.visible = false; if (o.isCSS2DObject) o.visible = false; });
      for (const x of fx.parts.trains) x.train.wear(x.train.routes[0]), Object.assign(x.train, { phase: 'dwell', low: x.train.stop, timer: 1e9 });
      const c = t.addScaledVector(right, (lo[0] + hi[0]) / 2 - t.dot(right)).addScaledVector(up, (lo[1] + hi[1]) / 2 - t.dot(up));
      const wide = Math.max(FT, (hi[0] - lo[0]) * WIDE, (hi[1] - lo[1]) * WIDE * innerWidth / innerHeight);
      fx.setLevel(null); rig.view(c, d, wide * innerHeight / innerWidth, false);
      await new Promise(r => setTimeout(r, 1500)); for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
    }, [FT, WIDE]).then(() => null, e => e.message);
    if (err) { console.log(c.id, err.split('\n')[0]); continue; }
    const png = (await p.screenshot()).toString('base64');
    const url = await p.evaluate(async ([png, W, H]) => { const i = new Image(); i.src = `data:image/png;base64,${png}`; await i.decode(); const k = document.createElement('canvas'); k.width = W; k.height = H; const g = k.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, W, H); return k.toDataURL('image/webp', 0.86); }, [png, W, H]);
    fs.writeFileSync(`${OUT}${c.id}.webp`, Buffer.from(url.split(',')[1], 'base64')); console.log(c.id);
  }
};
await Promise.all([1, 2, 3].map(work));
await b.close();
