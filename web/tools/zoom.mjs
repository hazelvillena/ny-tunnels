// Zooming in never ends on blank paper: scroll all the way in at points across the map and each drawing, and something
// must still be drawn. Usage: npm run build && npx vite preview --port 4173 &  node tools/zoom.mjs [--complex fulton] [--only map,axon] [--shots dir]
import { createRequire } from 'module';
import fs from 'fs';
const { chromium } = createRequire(import.meta.url)('playwright');

const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const BASE = process.env.URL || 'http://localhost:4173/?debug', CX = arg('--complex') || 'fulton', SHOTS = arg('--shots');
const W = 600, H = 420, AT = [[0.5, 0.5], [0.2, 0.75], [0.85, 0.85], [0.75, 0.3]], TICKS = 45, INK = 0.003; // the least share of the page that is not paper
const VIEWS = { map: '#map', axon: `#${CX}`, section: `#${CX}`, plan: `#${CX}` };
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), bad = [];
// the share of a picture that is neither bare paper nor bare land
const drawn = async (p, png) => p.evaluate(async png => {
  const i = new Image(); i.src = `data:image/png;base64,${png}`; await i.decode();
  const k = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height }), g = k.getContext('2d'); g.drawImage(i, 0, 0);
  const d = g.getImageData(0, 0, i.width, i.height).data; let n = 0;
  for (let q = 0; q < d.length; q += 4) if (Math.min(d[q], d[q + 1], d[q + 2]) < 200) n++;
  return n / (d.length / 4);
}, png);
async function run([name, hash]) {
  const p = await (await b.newContext({ viewport: { width: W, height: H } })).newPage();
  await p.route('**', r => (r.request().url().startsWith(new URL(BASE).origin) ? r.continue() : r.abort()));
  await p.addInitScript(() => { try { for (const k of ['nyt-intro', 'nyt-welcome']) localStorage.setItem(k, '1'); } catch { /* about:blank */ } });
  for (const [x, y] of AT) {
    await p.goto('about:blank'); await p.goto(BASE + hash); await p.waitForFunction(() => window.__nyt && !document.getElementById('loading'), null, { timeout: 60000 });
    await p.addStyleTag({ content: 'body > *:not(#stage) { opacity: 0 !important }' });
    if (hash !== '#map') await p.evaluate(v => document.querySelector(`[data-view=${v}]`).click(), name);
    await p.waitForTimeout(3000); await p.mouse.move(x * W, y * H);
    const ms = await p.evaluate(async ([x, y, n]) => { let ms = 0; for (let i = 0; i < n; i++) { const t = performance.now(); document.querySelector('#stage canvas').dispatchEvent(new WheelEvent('wheel', { deltaY: -240, clientX: x, clientY: y, bubbles: true, cancelable: true })); ms = Math.max(ms, performance.now() - t); if (i % 5 === 4) await new Promise(requestAnimationFrame); } return ms; }, [x * W, y * H, TICKS]);
    await p.waitForTimeout(3000);
    const png = (await p.screenshot()).toString('base64'), n = await drawn(p, png), tag = `${name} at ${x}, ${y}`;
    if (SHOTS) fs.writeFileSync(`${SHOTS}/${name}-${x}-${y}.png`, Buffer.from(png, 'base64'));
    if (n < INK) bad.push(tag); console.log(`${tag.padEnd(24)} ${(n * 100).toFixed(1)}% drawn, ${ms.toFixed(0)} ms a step at most${n < INK ? ', blank' : ''}`);
  }
  await p.close();
}
const todo = Object.entries(VIEWS).filter(([v]) => !arg('--only') || arg('--only').split(',').includes(v)); await Promise.all([1, 2].map(async () => { for (let v; (v = todo.shift());) await run(v); }));
await b.close(); process.exit(bad.length ? 1 : 0);
