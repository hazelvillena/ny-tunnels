// The Library's illustrations: the stations of library/illustrations.json, each composed and drawn large.
// Usage: npm run build && npx vite preview --port 4173 &
//   node tools/illustrate.mjs            the ones that have no picture yet
//   node tools/illustrate.mjs --all      every one;  --complex 49-st-nrw,1-av-l  these
// Also writes public/data/illustrations.json: each picture's name, routes and what it shows, in the record's own words.
import { createRequire } from 'module';
import fs from 'fs';
import { GL, sheet, closeUp, webp } from './frame.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const OUT = 'public/img/illustrations/', BASE = process.env.URL || 'http://localhost:4173/?debug&plate', only = arg('--complex')?.split(',');
const SIZE = 800, DPR = 2, SMALL = 640; // px across the view, and the picture's px for each: pen lines keep their weight at print size; SMALL hangs on the shelf
const read = f => JSON.parse(fs.readFileSync(f)), { pictures } = read('../library/illustrations.json'), seen = read('../library/seen.json'), colors = read('../library/colors.json');
const reg = new Map(read('public/data/complexes/index.json').complexes.map(c => [c.id, c])), stops = new Map(read('public/data/system.json').stations.map(s => [s.id, s]));

const words = stop => {
  const s = seen[stop] || {}, c = colors[stop]?.columns || s.columns, floor = s.floor && `${s.color} ${s.floor}${s.panel ? ` framed in ${s.panel}` : ''}`;
  const t = [floor, s.field && `${s.field} walls`, c && `${c.replace(/[ -]colou?red/, '')} columns`].filter(Boolean).join(', ');
  return t[0].toUpperCase() + t.slice(1);
};
// a name drops the lines at its end: they hang beside it as bullets
fs.writeFileSync('public/data/illustrations.json', `[\n${pictures.map(({ id, without }) => { const { stops: [stop], short } = reg.get(id), s = stops.get(stop), name = short.split(' ').filter((w, i, all) => !all.slice(i).every(x => s.routes.includes(x))).join(' '); return ` ${JSON.stringify({ id, name, line: s.line, routes: s.routes, shows: words(stop) + (without ? `. ${without}` : '') })}`; }).join(',\n')}\n]\n`);

const todo = pictures.filter(({ id }) => (only ? only.includes(id) : process.argv.includes('--all') || !fs.existsSync(`${OUT}${id}.webp`)));
fs.mkdirSync(`${OUT}small`, { recursive: true });
const b = await chromium.launch(GL);
await Promise.all([1, 2].map(async () => {
  const p = await sheet(b, BASE, SIZE, DPR);
  for (let x; (x = todo.shift());) { await closeUp(p, x.id, x); fs.writeFileSync(`${OUT}${x.id}.webp`, await webp(p, 0.9)); fs.writeFileSync(`${OUT}small/${x.id}.webp`, await webp(p, 0.85, SMALL)); console.log(x.id); }
}));
await b.close();
