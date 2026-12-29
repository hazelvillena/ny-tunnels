// The levels column never leads to nothing: in every station, slide the knife to each level, from the whole station and from
// close in on a platform, and that level must be on screen. Usage: npm run build && npx vite preview --port 4173 &
//   node tools/levels.mjs [--complex 77-st-r,fulton] [--part 1/4] [--jobs 2] [--shots dir]
import { createRequire } from 'module';
import fs from 'fs';
import { GL, sheet, webp } from './frame.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const BASE = process.env.URL || 'http://localhost:4173/?debug&plate', SHOTS = arg('--shots'), LEAST = 0.02; // the least share of the page a level may leave drawn
const [part, of] = (arg('--part') || '1/1').split('/').map(Number), only = arg('--complex')?.split(',');
const todo = JSON.parse(fs.readFileSync('public/data/complexes/index.json')).complexes.map(c => c.id).filter((id, i) => (only ? only.includes(id) : i % of === part - 1));
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

// slide the knife down to row `i` as a finger would, wait for the camera, and tell what is there: the share of the page drawn
// on, and whether a floor of that level is on screen
const slide = async i => {
  const { fx, rig, camera } = __nyt, stack = document.querySelector('#cut .stack'), rows = [...stack.querySelectorAll('.stops button')], knife = stack.querySelector('.knife');
  const rest = async () => { for (let n = 0, was = 0; n < 150; n++) { await new Promise(r => setTimeout(r, 40)); if (rig.flying) continue; const t = rig.target(), k = rig.span() + t.x + t.y + t.z + camera.position.x + camera.position.y; if (Math.abs(k - was) < 0.05) break; was = k; } for (let n = 0; n < 3; n++) await new Promise(requestAnimationFrame); };
  stack.setPointerCapture = () => {};
  const at = knife.getBoundingClientRect().top, to = rows[i].getBoundingClientRect().top, go = (type, y) => stack.dispatchEvent(new PointerEvent(type, { pointerId: 7, clientX: 40, clientY: y, bubbles: true }));
  const d = Math.sign(to - at) || 1; go('pointerdown', at); go('pointermove', at + 6 * d); for (let s = 1; s <= 4; s++) { go('pointermove', at + 6 * d + (to - at) * s / 4); await new Promise(requestAnimationFrame); } go('pointerup', to); await rest();
  const l = fx.levels[i], v = fx.overview.target.clone(); let seen = !l.rooms.length;
  for (const r of l.rooms) for (let a = 0; a <= 8 && !seen; a++) for (let b = 0; b <= 8 && !seen; b++) { v.set(r.rect[0] + (r.rect[2] - r.rect[0]) * a / 8, l.z, -(r.rect[1] + (r.rect[3] - r.rect[1]) * b / 8)); fx.root.localToWorld(v); v.project(camera); seen = Math.abs(v.x) < 0.9 && Math.abs(v.y) < 0.9; }
  const c = document.querySelector('#stage canvas'), k = Object.assign(document.createElement('canvas'), { width: 100, height: 100 }), g = k.getContext('2d'); await new Promise(requestAnimationFrame); g.drawImage(c, 0, 0, 100, 100);
  const p = g.getImageData(0, 0, 100, 100).data; let n = 0; for (let q = 0; q < p.length; q += 4) if (Math.min(p[q], p[q + 1], p[q + 2]) < 200) n++;
  return { seen, ink: n / 1e4, z: Math.round(l.z), street: !!l.street, cut: fx.cutZ };
};

const b = await chromium.launch(GL), bad = [];
await Promise.all(Array.from({ length: Number(arg('--jobs')) || 2 }, async () => {
  const p = await sheet(b, BASE, 360); await p.evaluate(() => { __nyt.rig.cc.smoothTime = 0.01; __nyt.rig.cc.draggingSmoothTime = 0.01; });
  for (let id; (id = todo.shift());) try {
    await p.evaluate(id => __nyt.open(id, { quiet: true, there: true }), id);
    await p.waitForFunction(() => document.querySelectorAll('#cut .stops button').length === __nyt.fx.levels.length, null, { timeout: 5000 }); // the column is drawn just after the station
    const rows = await p.evaluate(() => __nyt.fx.levels.length), found = [];
    for (const from of ['whole', 'close']) for (let i = from === 'whole' ? rows - 1 : 0; i < rows; i++) { // from afar only the lowest can be empty
      await p.evaluate(async ([from, i]) => { // start over: the whole station, or a platform's near end, close in
        const { fx, rig } = __nyt, r = fx.nav.rooms.filter(r => r.kind === 'platform' && !r.mate).at(-1), t = fx.overview.target.clone();
        fx.setLevel(null); if (from === 'whole') { const a = fx.whole(); rig.view(a.target, fx.overview.dir, a.span, false); } else rig.view(fx.root.localToWorld(t.set(r.rect[0] + 20, r.z + 4, -(r.rect[1] + r.rect[3]) / 2)), fx.overview.dir, 110, false);
        for (let n = 0; n < 3; n++) await new Promise(requestAnimationFrame);
      }, [from, i]);
      const s = await p.evaluate(slide, i);
      if (!s.seen || s.ink < LEAST) { found.push(`${from} → ${s.street ? 'street' : `${s.z} ft`}: ${s.seen ? `${(s.ink * 100).toFixed(1)}% drawn` : 'its floors are off screen'}`); if (SHOTS) fs.writeFileSync(`${SHOTS}/${id}-${from}-${i}.webp`, await webp(p, 0.8)); }
    }
    for (const f of found) bad.push(`${id}: ${f}`); console.log(`${id.padEnd(36)} ${found.join('; ') || 'ok'}`);
  } catch (e) { bad.push(id); console.log(id, 'ERR', e.message.split('\n')[0]); }
}));
await b.close(); if (bad.length) console.log(`\n${bad.length} blank`); process.exit(bad.length ? 1 : 0);
