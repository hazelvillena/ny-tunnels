// Golden views: the standard captures of every station, compared with the approved set in docs/golden/.
// Per complex: overview, a platform close-up per line, cut, section, plan, walk start; then phone and tablet, except
// for template-drafted complexes (the screen layout they would check is the same for every station).
// App-wide: map and network. Trains are berthed and the live feed is off, so two runs draw the same picture.
// Usage: npm run build && npx vite preview --port 4173 &
//   node tools/golden.mjs            capture to golden-out/ and compare; exits 1 if a view moved
//   node tools/golden.mjs --approve  capture straight into docs/golden/ (commit it with the change that moved it)
//   --only overview,section          limit to these views;  --complex fulton,77-st-r  these complexes (default: those approved before)
import { createRequire } from 'module';
import fs from 'fs';
const { chromium } = createRequire(import.meta.url)('playwright'); // the preinstalled one; not a project dependency

const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APPROVE = process.argv.includes('--approve'), ONLY = arg('--only')?.split(','), CX = arg('--complex')?.split(',');
const GOLD = new URL('../../docs/golden/', import.meta.url).pathname, OUT = APPROVE ? GOLD : 'golden-out/';
const BASE = process.env.URL || 'http://localhost:4173/?debug';
const DESK = { width: 1280, height: 860 }, PHONE = { width: 390, height: 844 }, TABLET = { width: 820, height: 1180 };
const KEEP = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//; // the webfonts load; every other outside request (the live feed) is cut
const MOVED = 0.01; // a view fails when more than 1% of its pixels change visibly

// page-side steps, run after the complex has settled
const click = sel => `document.querySelector('${sel}').click()`;
const close = id => `(() => { const fx = __nyt.fx, r = fx.nav.byId.get('${id}'), t = fx.overview.target.clone();
  t.set((r.rect[0] + r.rect[2]) / 2, r.z + 3, -(r.rect[1] + r.rect[3]) / 2); fx.root.localToWorld(t);
  fx.setCut(r.z + 11); fx.setView('axon', { target: t, span: 70 }); })()`;
const BERTH = `for (const p of __nyt.fx.parts.trains) p.train.wear(p.train.routes[0]), Object.assign(p.train, { phase: 'dwell', low: p.train.stop, timer: 1e9 })`;

function stationViews(cx, spec) {
  const plats = Object.keys(spec.lines).map(l => spec.rooms.filter(r => r.kind === 'platform' && r.line === l)
    .sort((a, b) => (b.rect[2] - b.rect[0]) * (b.rect[3] - b.rect[1]) - (a.rect[2] - a.rect[0]) * (a.rect[3] - a.rect[1]))[0]).filter(Boolean);
  const mid = plats.map(p => p.z).sort((a, b) => a - b)[plats.length >> 1];
  return [
    ['overview', null],
    ...plats.map(p => [`close-${p.line}`, close(p.id)]),
    ['cut', `__nyt.fx.setCut(${mid + 11})`],
    ['section', click('[data-view=section]')],
    ['plan', click('[data-view=plan]')],
    ['walk', click('[data-view=walk]')],
    ['phone-overview', null, PHONE],
    ['phone-section', click('[data-view=section]'), PHONE],
    ['tablet-overview', null, TABLET],
  ].filter(([, , vp]) => !(vp && cx.template)).map(([name, js, vp]) => ({ file: `${cx.id}/${name}`, name, hash: `#${cx.id}`, js, vp }));
}

const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const open = async (hash, vp = DESK) => {
  const p = await b.newPage({ viewport: vp, reducedMotion: 'reduce' });
  p.on('pageerror', e => console.log(hash, 'ERR', e.message));
  await p.route('**', r => (KEEP.test(r.request().url()) || r.request().url().startsWith(new URL(BASE).origin) ? r.continue() : r.abort()));
  await p.addInitScript(() => { localStorage.setItem('nyt-onboarded-2', '1'); for (const k of ['nyt-intro', 'nyt-welcome']) localStorage.setItem(k, '1'); });
  await p.goto(BASE + hash);
  await p.addStyleTag({ content: '#monitor { display: none !important }' }); // live times are never the same twice
  return p;
};

// the view list: app pages, then each complex in the registry
const reg = await (await fetch(new URL('data/complexes/index.json', BASE))).json();
const views = [
  { file: 'map', name: 'map', hash: '#map' },
  { file: 'network', name: 'network', hash: '#network' },
  { file: 'phone-network', name: 'phone-network', hash: '#network', vp: PHONE },
];
for (const cx of reg.complexes.filter(c => CX ? CX.includes(c.id) : fs.existsSync(GOLD + c.id))) views.push(...stationViews(cx, await (await fetch(new URL(`data/complexes/${cx.file}`, BASE))).json()));

// fraction of pixels whose colour moved visibly between two images (lossy webp noise stays under the threshold)
async function moved(page, a, b) {
  return page.evaluate(async ([a, b]) => {
    const px = async src => { const i = new Image(); i.src = src; await i.decode(); const c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); };
    const [x, y] = await Promise.all([px(a), px(b)]);
    if (x.width !== y.width || x.height !== y.height) return 1;
    let n = 0;
    for (let i = 0; i < x.data.length; i += 4) if (Math.max(Math.abs(x.data[i] - y.data[i]), Math.abs(x.data[i + 1] - y.data[i + 1]), Math.abs(x.data[i + 2] - y.data[i + 2])) > 40) n++;
    return n / (x.width * x.height);
  }, [a, b]);
}
const webp = (page, png) => page.evaluate(async src => {
  const i = new Image(); i.src = src; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height;
  c.getContext('2d').drawImage(i, 0, 0); return c.toDataURL('image/webp', 0.85);
}, png);
const dataUrl = (buf, type) => `data:${type};base64,${buf.toString('base64')}`;

// at rest: any flight brought to its end at once (drawn in software it would take a minute), then time for what eases in
const settle = async (p, ms) => { await p.evaluate(() => { for (let i = 0; i < 3; i++) __nyt.rig.update(5); }); await p.waitForTimeout(ms); };
const report = [], sets = new Map(); // one page serves every view of a station at a screen size
for (const v of views) if (!ONLY || ONLY.includes(v.name)) { const k = `${v.hash}|${v.vp?.width}`; if (!sets.has(k)) sets.set(k, []); sets.get(k).push(v); }
const shoot = async set => { const p = await open(set[0].hash, set[0].vp); for (const v of set) {
  const station = !['#map', '#network'].includes(v.hash);
  await p.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 60000 });
  await settle(p, v === set[0] ? 2500 : 0);
  if (v !== set[0]) { await p.evaluate(() => { const { fx } = __nyt; fx.resetCut(); document.querySelector('[data-view=axon]').click(); fx.setView('axon', { reset: true }); }); await settle(p, 300); }
  if (station) await p.evaluate(BERTH);
  if (v.js) { await p.evaluate(v.js); await settle(p, 1500); }
  // a full repaint and two fresh frames, so the capture never holds a stale tile (headless software GL leaves some)
  const vp = v.vp || DESK;
  await p.setViewportSize({ ...vp, height: vp.height + 1 }); await p.setViewportSize(vp); await p.waitForTimeout(700);
  await p.evaluate(() => document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))));
  const shot = await webp(p, dataUrl(await p.screenshot({ timeout: 180000 }), 'image/png'));
  const path = `${OUT}${v.file}.webp`, gold = `${GOLD}${v.file}.webp`;
  fs.mkdirSync(path.slice(0, path.lastIndexOf('/')), { recursive: true });
  fs.writeFileSync(path, Buffer.from(shot.split(',')[1], 'base64'));
  if (!APPROVE) {
    const d = fs.existsSync(gold) ? await moved(p, shot, dataUrl(fs.readFileSync(gold), 'image/webp')) : 1;
    report.push([v.file, d]);
    console.log(`${v.file.padEnd(28)} ${fs.existsSync(gold) ? `${(d * 100).toFixed(2)}% moved` : 'new'}${d > MOVED ? '  <-' : ''}`);
  } else console.log(v.file);
} await p.close(); };
const todo = [...sets.values()]; await Promise.all(Array.from({ length: +(arg('--jobs') || 3) }).map(async () => { for (let s; (s = todo.shift());) await shoot(s); }));
await b.close();
const bad = report.filter(([, d]) => d > MOVED);
if (bad.length) console.log(`\n${bad.length} view(s) moved: look at ${OUT}, then --approve if intended`);
process.exit(bad.length ? 1 : 0);
