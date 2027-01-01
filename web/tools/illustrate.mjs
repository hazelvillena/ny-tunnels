// The Library's illustrations: the stations of library/illustrations.json, each composed and drawn large.
// Usage: npm run build && npx vite preview --port 4173 &
//   node tools/illustrate.mjs            the ones that have no picture yet
//   node tools/illustrate.mjs --all      every one;  --complex 49-st-nrw,1-av-l  these
// Also writes public/data/illustrations.json: each picture's name, routes and what it shows, in the record's own words.
import { createRequire } from 'module';
import fs from 'fs';
import { GL, sheet, closeUp, webp } from './frame.mjs';
import { pictureFaults } from '../evals/picture.js';
const { chromium } = createRequire(import.meta.url)('playwright');

const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const OUT = 'public/img/illustrations/', BASE = process.env.URL || 'http://localhost:4173/?debug&plate', only = arg('--complex')?.split(',');
const SIZE = 1600, BOLD = 2, SMALL = 640; // px of a picture; drawn at twice that with the pen twice as wide, then reduced, so its lines stay solid; SMALL hangs on the shelf
const read = f => JSON.parse(fs.readFileSync(f)), { pictures } = read('../library/illustrations.json'), seen = read('../library/seen.json'), colors = read('../library/colors.json');
const reg = new Map(read('public/data/complexes/index.json').complexes.map(c => [c.id, c])), stops = new Map(read('public/data/system.json').stations.map(s => [s.id, s]));

const words = stop => {
  const s = seen[stop] || {}, c = colors[stop]?.columns || s.columns, floor = s.floor && `${s.color} ${s.floor}${s.panel ? ` framed in ${s.panel}` : ''}`;
  const t = [floor, s.field && `${s.field} walls`, c && `${c.replace(/[ -]colou?red/, '')} columns`].filter(Boolean).join(', ');
  return t[0].toUpperCase() + t.slice(1);
};
// a name drops the lines at its end: they hang beside it as bullets
fs.writeFileSync('public/data/illustrations.json', `[\n${pictures.map(({ id, without }) => { const { stops: [stop], short } = reg.get(id), s = stops.get(stop), name = short.split(' ').filter((w, i, all) => !all.slice(i).every(x => s.routes.includes(x))).join(' '); return ` ${JSON.stringify({ id, name, line: s.line, routes: s.routes, shows: words(stop) + (without ? `. ${without}` : '') })}`; }).join(',\n')}\n]\n`);

// a composed picture is measured before it is kept: nothing is written of one that breaks a rule of evals/picture.js
const sound = async (p, { id, piece, turn = 0 }) => {
  const seen = await p.evaluate(([piece, turn]) => { const { fx } = __nyt, people = [], up = fx.overview.dir.clone().set(0, 1, 0), eye = fx.overview.dir.clone().applyAxisAngle(up, turn * Math.PI / 180).applyQuaternion(fx.root.quaternion.clone().invert());
    const cars = fx.parts.trains.flatMap(({ train: t }) => { const k = t.t.axis === 'v' ? 1 : 0, far = [eye.x, -eye.z][k] > 0, edge = piece[far ? k + 2 : k]; return t.phase === 'gone' ? [] : t.cars.filter(c => !c.mesh.userData.off).map(c => ({ id: t.t.id, a: t.low + c.a, b: t.low + c.b, edge })); }); fx.root.traverse(o => { const s = o.userData.spot, l = o.children[0]?.userData.look; if (s && l && o.visible && !o.userData.off && !s.aboard && fx.nav.byId.has(s.room)) people.push({ id: l.id, u: o.position.x, v: -o.position.z, z: o.position.y, seated: !!l.seated, stays: !!l.stays, moving: !!o.userData.staged }); });
    return { people, cars, rooms: fx.nav.rooms.map(({ id, kind, z, rect, edge, fare, ramp }) => ({ id, kind, z, rect, edge, fare, ramp: !!ramp })) }; }, [piece, turn]);
  const faults = pictureFaults({ ...seen, piece }); if (faults.length) throw new Error(`${id}: ${faults.map(f => f.join(': ')).join('; ')}`); console.log(`${id}: ${seen.people.length} people, all sound`);
};
const todo = pictures.filter(({ id }) => (only ? only.includes(id) : process.argv.includes('--all') || !fs.existsSync(`${OUT}${id}.webp`)));
fs.mkdirSync(`${OUT}small`, { recursive: true });
const b = await chromium.launch(GL);
{
  const p = await sheet(b, BASE, SIZE, 2, SIZE, BOLD);
  for (let x; (x = todo.shift());) { await closeUp(p, x.id, x); if (x.piece) await sound(p, x); fs.writeFileSync(`${OUT}${x.id}.webp`, await webp(p, 0.9, SIZE)); fs.writeFileSync(`${OUT}small/${x.id}.webp`, await webp(p, 0.85, SMALL)); console.log(x.id); }
}
await b.close();
