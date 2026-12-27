// The map's peeks (ui/pins.js): a close-up of each drawn place from inside, its busiest platform with a train in.
// Usage: npm run build && npx vite preview --port 4173 &
//   node tools/peek.mjs            the places that have no picture yet
//   node tools/peek.mjs --all      every place;  --complex fulton,86-st-456  these
import { createRequire } from 'module';
import fs from 'fs';
const { chromium } = createRequire(import.meta.url)('playwright');

const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const OUT = 'public/img/peek/', BASE = process.env.URL || 'http://localhost:4173/?debug&plate';
const SIZE = 420, FT = 62; // px, and ft of view height: near enough to read faces and signs in a 170 px lens
const read = f => JSON.parse(fs.readFileSync(`public/data/${f}`)), reg = read('complexes/index.json').complexes, only = arg('--complex')?.split(',');
const drawn = new Map(reg.flatMap(c => c.stops.map(s => [s, c.id]))), seen = new Set();
// one picture a place: the first drawn stop of each station complex, as the search lists it (data/find.js)
const places = [...new Set(read('system.json').stations.filter(s => drawn.has(s.id) && !seen.has(s.complex) && seen.add(s.complex)).map(s => drawn.get(s.id)))];
const todo = places.filter(id => (only ? only.includes(id) : process.argv.includes('--all') || !fs.existsSync(`${OUT}${id}.webp`)));
fs.mkdirSync(OUT, { recursive: true });

const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const work = async () => {
  const p = await (await b.newContext({ viewport: { width: SIZE, height: SIZE }, deviceScaleFactor: 1 })).newPage();
  await p.route('**', r => (r.request().url().startsWith(new URL(BASE).origin) ? r.continue() : r.abort()));
  await p.addInitScript(() => localStorage.setItem('nyt-intro', '1'));
  await p.goto(BASE); await p.waitForFunction(() => window.__nyt?.fx, null, { timeout: 60000 });
  await p.addStyleTag({ content: 'body > *:not(#stage), #stage > *:not(canvas) { visibility: hidden !important }' });
  for (let id; (id = todo.shift());) {
    await p.evaluate(id => __nyt.open(id, { quiet: true, there: true }), id); // the same page for every station: only the first load costs
    const err = await p.evaluate(async FT => {
      const { fx, rig } = __nyt, on = fx.nav.rooms.filter(r => r.kind === 'platform'), people = [];
      fx.root.traverse(o => { if (o.userData.person && o.userData.person !== 'you' && o.userData.room) people.push(o); });
      // the spot on a platform with the most people round it
      const near = q => people.filter(o => o.position.distanceTo(q.position) < 40).length;
      const best = people.filter(o => on.some(r => r.id === o.userData.room)).sort((a, c) => near(c) - near(a))[0], r = on.find(x => x.id === best?.userData.room) || on[0];
      const t = fx.overview.target.clone().set((r.rect[0] + r.rect[2]) / 2, r.z + 4, -(r.rect[1] + r.rect[3]) / 2);
      // never off the end of a platform: a short one is seen at its middle
      const inside = (p, a, b) => (b - a < 2 * FT ? (a + b) / 2 : Math.min(b - FT, Math.max(a + FT, p)));
      if (best) { if (r.rect[2] - r.rect[0] > r.rect[3] - r.rect[1]) t.x = inside(best.position.x, r.rect[0], r.rect[2]); else t.z = inside(best.position.z, -r.rect[3], -r.rect[1]); }
      for (const x of fx.parts.trains) Object.assign(x.train, { phase: 'dwell', low: x.train.stop, timer: 1e9 });
      fx.root.traverse(o => { if (o.isCSS2DObject) o.visible = false; });
      fx.setCut(r.z + (r.z > 0 ? 9 : 13)); // under the canopy of an elevated platform, else over the walls
      rig.view(fx.root.localToWorld(t), fx.overview.dir, FT, false);
      await new Promise(done => setTimeout(done, 900)); for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
    }, FT).then(() => null, e => e.message);
    if (err) { console.log(id, err.split('\n')[0]); continue; }
    const png = (await p.screenshot()).toString('base64');
    const url = await p.evaluate(async png => { const i = new Image(); i.src = `data:image/png;base64,${png}`; await i.decode(); const k = document.createElement('canvas'); k.width = i.width; k.height = i.height; k.getContext('2d').drawImage(i, 0, 0); return k.toDataURL('image/webp', 0.82); }, png);
    fs.writeFileSync(`${OUT}${id}.webp`, Buffer.from(url.split(',')[1], 'base64')); console.log(id);
  }
};
await Promise.all([1, 2].map(work));
await b.close();
