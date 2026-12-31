// Ways to compose a station's picture, best first: every stair, gate and crowd it has, from each side, measured for blank
// paper and balance. A person picks from the sheet; the pick goes in library/illustrations.json.
//   node tools/compose.mjs <id> [--ft 45,60] [--out /tmp/compose]
import { createRequire } from 'module';
import fs from 'fs';
import { GL, sheet, closeUp } from './frame.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('--out', '/tmp/compose'), FT = arg('--ft', '55').split(',').map(Number), BASE = process.env.URL || 'http://localhost:4173/?debug&plate', KEEP = 12;
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch(GL), p = await sheet(b, BASE, 400);
for (const id of process.argv[2].split(',')) {
  await closeUp(p, id, { ft: FT[0] });
  const { shots, page } = await p.evaluate(async ({ FT, KEEP }) => {
    const { fx, rig } = __nyt, rooms = fx.nav.rooms.filter(r => !r.mate && r.kind !== 'street'), mid = r => [(r.rect[0] + r.rect[2]) / 2, (r.rect[1] + r.rect[3]) / 2], spots = [];
    for (const r of rooms) {
      for (const f of r.fare || []) if (f.devices.length) spots.push(['gate', ...(f.line ? [(f.line[0] + f.line[2]) / 2, (f.line[1] + f.line[3]) / 2] : f.axis === 'u' ? [f.from + 6, f.at] : [f.at, f.from + 6]), r.z + 3, r.z + 12]);
      if (r.ramp && r.entrance === undefined) { const lo = Math.min(r.ramp.z0, r.ramp.z1), hi = Math.max(r.ramp.z0, r.ramp.z1); if (hi - lo < 25) spots.push(['stair', ...mid(r), (lo + hi) / 2, hi + 9]); }
      if (r.kind === 'platform') for (const k of [0.25, 0.5, 0.75]) { const [a, c, d, e] = r.rect, long = d - a > e - c; spots.push(['platform', ...(long ? [a + (d - a) * k, (c + e) / 2] : [(a + d) / 2, c + (e - c) * k]), r.z + 3, r.z > 0 ? r.z + 9 : r.z + 12]); }
    }
    const some = spots.filter((s, i) => spots.findIndex(t => t[0] === s[0] && Math.hypot(t[1] - s[1], t[2] - s[2]) < 25) === i).slice(0, 14), c = document.querySelector('#stage canvas'), k = Object.assign(document.createElement('canvas'), { width: 200, height: 200 }), g = k.getContext('2d', { willReadFrequently: true });
    const bg = getComputedStyle(document.body).backgroundColor, found = [];
    for (const [what, u, v, z, cut] of some) for (const ft of FT) for (const turn of [0, 90, 180, 270]) {
      fx.setCut(cut); const t = fx.overview.target.clone().set(u, z, -v), dir = fx.overview.dir.clone().applyAxisAngle(t.clone().set(0, 1, 0), turn * Math.PI / 180); fx.root.localToWorld(t.set(u, z, -v));
      rig.view(t, dir, ft, false); await new Promise(d => setTimeout(d, 250)); for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
      g.fillStyle = bg; g.fillRect(0, 0, 200, 200); g.drawImage(c, 0, 0, 200, 200);
      const d = g.getImageData(0, 0, 200, 200).data, q = [0, 0, 0, 0]; let blank = 0, sx = 0, sy = 0, n = 0, busy = 0;
      for (let i = 0; i < 40000; i++) { const [r, G, B] = [d[4 * i], d[4 * i + 1], d[4 * i + 2]], x = i % 200, y = i / 200 | 0;
        if (Math.abs(r - 237) < 14 && Math.abs(G - 237) < 14 && Math.abs(B - 235) < 14) { blank++; q[(y > 99) * 2 + (x > 99)]++; } else { n++; sx += x; sy += y; }
        if (x && Math.abs(r + G + B - d[4 * i - 4] - d[4 * i - 3] - d[4 * i - 2]) > 90) busy++; }
      const off = Math.hypot(sx / n - 100, sy / n - 100) / 100, paper = blank / 40000, worst = Math.max(...q) / 10000;
      found.push({ what, ft, turn, look: [u, v, z].map(x => Math.round(x * 2) / 2), cut: Math.round(cut * 2) / 2, paper: +paper.toFixed(2), worst: +worst.toFixed(2), off: +off.toFixed(2), busy: +(busy / 40000).toFixed(3), score: busy / 40000 * 4 - Math.max(0, paper - 0.12) * 2 - Math.max(0, worst - 0.35) - off, img: c.toDataURL('image/webp', 0.8) });
    }
    found.sort((a, z) => z.score - a.score); const kept = []; // no two of one spot and side
    for (const f of found) if (kept.length < KEEP && !kept.some(k => k.look + '' === f.look + '' && (k.turn === f.turn || kept.filter(x => x.look + '' === f.look + '').length > 1))) kept.push(f);
    return { shots: kept.map(({ img, ...f }) => f), page: kept.map(f => f.img) };
  }, { FT, KEEP });
  fs.writeFileSync(`${OUT}/${id}.json`, JSON.stringify(shots, null, 1)); page.forEach((x, i) => fs.writeFileSync(`${OUT}/${id}-${String(i).padStart(2, '0')}.webp`, Buffer.from(x.split(',')[1], 'base64')));
  console.log(id, shots.map((s, i) => `${i} ${s.what} ${s.ft}ft ${s.turn}° paper ${s.paper} off ${s.off}`).join('\n  '));
}
await b.close();
