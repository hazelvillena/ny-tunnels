// The Library's station pictures: each station from the same side and at one scale, from a middle distance: where its way in
// comes down to a platform, with the floors over it. Usage: npm run build && npx vite preview --port 4173 &
//   node tools/plates.mjs            the stations that have no picture yet
//   node tools/plates.mjs --all      every station;  --complex 77-st-r,fulton  these;  --ft 125  --out dir
import { createRequire } from 'module';
import fs from 'fs';
import { GL, sheet, closeUp, fill, webp } from './frame.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const OUT = arg('--out') || 'public/img/stations/', BASE = process.env.URL || 'http://localhost:4173/?debug&plate';
const W = 640, H = 453, FT = Number(arg('--ft')) || 125; // px, and ft from top to bottom: a stair, a platform and the people on it
const reg = JSON.parse(fs.readFileSync('public/data/complexes/index.json')).complexes, only = arg('--complex')?.split(',');
const todo = reg.map(c => c.id).filter(id => (only ? only.includes(id) : process.argv.includes('--all') || !fs.existsSync(`${OUT}${id}.webp`)));
fs.mkdirSync(OUT, { recursive: true });

const b = await chromium.launch(GL);
await Promise.all([1, 2, 3].map(async () => {
  const p = await sheet(b, BASE, W, 1, H);
  await p.evaluate(() => { __nyt.halftone.mat.uniforms.strength.value = 0; }); // the sheet's own paper shows round it
  await closeUp(p, reg[0].id, { ft: FT }); // the first one a page opens comes with the map leaving; it is not kept
  for (let id; (id = todo.shift());) {
    try { await closeUp(p, id, { ft: FT, at: 'landing' }); await fill(p, FT); } catch (e) { console.log(id, e.message.split('\n')[0]); continue; }
    fs.writeFileSync(`${OUT}${id}.webp`, await webp(p, 0.84, W, H)); console.log(id);
  }
}));
await b.close();
