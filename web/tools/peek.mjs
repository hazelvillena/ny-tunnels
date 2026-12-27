// The map's peeks (ui/pins.js): a close-up of each drawn place from inside, its busiest platform with a train in.
// Usage: npm run build && npx vite preview --port 4173 &
//   node tools/peek.mjs            the places that have no picture yet
//   node tools/peek.mjs --all      every place;  --complex fulton,86-st-456  these
import { createRequire } from 'module';
import fs from 'fs';
import { GL, sheet, closeUp, webp } from './frame.mjs';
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

const b = await chromium.launch(GL);
await Promise.all([1, 2].map(async () => {
  const p = await sheet(b, BASE, SIZE);
  for (let id; (id = todo.shift());) {
    try { await closeUp(p, id, { ft: FT }); } catch (e) { console.log(id, e.message.split('\n')[0]); continue; }
    fs.writeFileSync(`${OUT}${id}.webp`, await webp(p, 0.82)); console.log(id);
  }
}));
await b.close();
