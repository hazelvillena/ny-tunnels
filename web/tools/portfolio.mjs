// The portfolio kit: boards (2880 x 1800 PNG, the hero 16:9) and loops (MP4) for the project page, drawn from the live model and data.
// What is in it: tools/portfolio/boards.mjs. How to use it: docs/portfolio-kit.md.
// Usage: npm run build && npx vite preview --port 4173 &
//   npm run portfolio                         everything, into kit-out/
//   npm run portfolio -- --only hero,cover    just these
//   npm run portfolio -- --to <folder>        and copy the results there (the portfolio site's media folder)
import fs from 'fs';
import { spawnSync } from 'child_process';
import { browser, openPage, openApp, plate, canvas } from './portfolio/plate.mjs';
import { BOARDS, LOOPS } from './portfolio/boards.mjs';

const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const ONLY = arg('--only')?.split(','), TO = arg('--to'), OUT = 'kit-out', TMP = `${OUT}/plates`, FPS = 24;
const root = new URL('../', import.meta.url), json = f => JSON.parse(fs.readFileSync(new URL(`public/data/${f}`, root)));
fs.mkdirSync(TMP, { recursive: true });

const registry = json('complexes/index.json').complexes;
const specs = Object.fromEntries(registry.map(c => [c.id, json(`complexes/${c.file}`)]));
const data = { open: id => json(`open/complexes/${id}.json`), registry, specs, fulton: specs.fulton, system: json('system.json'), total: fs.readdirSync(new URL('public/data/open/complexes/', root)).filter(f => f.endsWith('.json')).length };
const css = fs.readFileSync(new URL('tools/portfolio/board.css', root), 'utf8'), mark = fs.readFileSync(new URL('public/favicon.svg', root), 'utf8');
const uri = f => `data:image/png;base64,${fs.readFileSync(f).toString('base64')}`;

// a few pages at a time: software GL is slow, and more pages than cores is slower
async function pool(jobs, n = 3) { const q = [...jobs]; await Promise.all(Array.from({ length: n }, async () => { while (q.length) await q.shift()(); })); }

let sheet; // the reference sheet, opened once: every type drawn alone by the station's own code
const specimens = ids => (sheet ??= (async () => {
  const p = await openPage('specimens'); await p.goto(`${process.env.URL || 'http://localhost:4173/'}specimens.html`); await p.waitForSelector('#sheet .card');
  return p;
})()).then(p => p.evaluate(ids => ids.map(id => ({ id, src: document.querySelector(`#${CSS.escape(id)} figure img`)?.src, name: document.querySelector(`#${CSS.escape(id)} h3`)?.textContent })), ids));

async function board(b) {
  const plates = b.each ? Object.fromEntries(b.each(data).map(({ key, ...v }) => [key, v])) : b.plates || {}, p = {};
  await pool(Object.entries(plates).map(([k, v]) => async () => { const file = `${TMP}/${b.id}-${k}.png`; p[k] = { marks: await plate(file, v), src: uri(file) }; }), 2);
  const ordered = Object.fromEntries(Object.keys(plates).map(k => [k, p[k]])), text = t => (typeof t === 'function' ? t(data) : t);
  const page = await browser.newPage({ viewport: { width: 1440, height: b.height ?? 900 }, deviceScaleFactor: 2 });
  await page.setContent(`<meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400..700&family=Archivo:wght@700&family=Geist+Mono&display=block"><style>${css}</style>
    <body class="${[b.low && 'low', b.wide && 'wide', b.dark && 'dark'].filter(Boolean).join(' ')}">${b.html({ d: data, p: ordered, s: b.specimens && await specimens(b.specimens) })}<div class="brand">${mark}NY Tunnels</div><h1>${text(b.title)}</h1><p class="sub">${text(b.sub)}</p>`);
  await page.evaluate(() => Promise.all([document.fonts.load('500 46px "Instrument Sans"'), ...[...document.images].map(i => i.decode())]));
  if (!await page.evaluate(() => document.fonts.check('500 46px "Instrument Sans"') && [...document.fonts].some(f => f.status === 'loaded'))) console.log(b.id, 'WARNING: the headline font did not load');
  await page.screenshot({ path: `${OUT}/${b.id}.png` }); await page.close();
  return `${b.id}.png`;
}

async function loop(l) {
  const p = await openApp(l.hash, l.size), n = l.seconds * FPS, dir = `${TMP}/${l.id}`;
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
  await p.evaluate(l.setup);
  for (let i = 0; i < n; i++) {
    await p.evaluate(l.frame, i / (n - 1)); await p.evaluate(ms => step(1, ms), 1000 / FPS);
    fs.writeFileSync(`${dir}/${String(i).padStart(4, '0')}.jpg`, await canvas(p, 'image/jpeg', 0.95));
  }
  await p.close();
  // a bounce plays forward, rests, and plays back, so the loop has no seam
  const TV = 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p'; // or the paper turns green
  const vf = l.bounce ? '[0]split[a][b];[b]reverse[r];[a]tpad=stop_mode=clone:stop_duration=0.8[f];[r]tpad=stop_mode=clone:stop_duration=0.8[g];[f][g]concat,' + TV : '[0]' + TV;
  const r = spawnSync('ffmpeg', ['-y', '-v', 'error', '-framerate', String(FPS), '-i', `${dir}/%04d.jpg`, '-filter_complex', vf, '-c:v', 'libx264', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-crf', '20', '-preset', 'medium', '-movflags', '+faststart', `${OUT}/${l.id}.mp4`], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error('ffmpeg failed');
  fs.copyFileSync(`${dir}/${String(Math.round((l.poster ?? 0) * (n - 1))).padStart(4, '0')}.jpg`, `${OUT}/${l.id}-poster.jpg`);
  return [`${l.id}.mp4`, `${l.id}-poster.jpg`];
}

const want = x => !ONLY || ONLY.includes(x.id), made = [];
const run = (x, f) => async () => { const t = Date.now(); made.push(...[].concat(await f(x))); console.log(x.id.padEnd(10), `${((Date.now() - t) / 1000).toFixed(0)} s`); };
await pool([...LOOPS.filter(want).map(l => run(l, loop)), ...BOARDS.filter(want).map(b => run(b, board))]);
await browser.close();
if (TO) { fs.mkdirSync(TO, { recursive: true }); for (const f of made) fs.copyFileSync(`${OUT}/${f}`, `${TO}/${f}`); console.log(`${made.length} files copied to ${TO}`); }
