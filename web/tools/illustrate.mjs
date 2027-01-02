// The Library's illustrations: the stations of library/illustrations.json, each composed and drawn large.
// Usage: npm run build && npx vite preview --port 4173 &
//   node tools/illustrate.mjs            the ones that have no picture yet
//   node tools/illustrate.mjs --check    measure them all, small and quick, and keep nothing
//   node tools/illustrate.mjs --all      every one;  --complex 49-st-nrw,1-av-l  these
// Also writes public/data/illustrations.json: each picture's name, routes and what it shows, in the record's own words.
import { createRequire } from 'module';
import fs from 'fs';
import { GL, sheet, closeUp, webp, cabinets } from './frame.mjs';
import { pictureFaults } from '../evals/picture.js';
const { chromium } = createRequire(import.meta.url)('playwright');

const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const OUT = 'public/img/illustrations/', BASE = process.env.URL || 'http://localhost:4173/?debug&plate', only = arg('--complex')?.split(',');
const CHECK = process.argv.includes('--check'), SIZE = CHECK ? 400 : 1600, BOLD = CHECK ? 1 : 2, SMALL = 640; // px of a picture; drawn at twice that with the pen twice as wide, then reduced, so its lines stay solid; SMALL hangs on the shelf
const read = f => JSON.parse(fs.readFileSync(f)), { pictures } = read('../library/illustrations.json'), seen = read('../library/seen.json'), colors = read('../library/colors.json');
const reg = new Map(read('public/data/complexes/index.json').complexes.map(c => [c.id, c])), stops = new Map(read('public/data/system.json').stations.map(s => [s.id, s]));

const words = stop => {
  const s = seen[stop] || {}, c = colors[stop]?.columns || s.columns, floor = s.floor && `${s.color} ${s.floor}${s.panel ? ` framed in ${s.panel}` : ''}`;
  const t = [floor, s.field && `${s.field} walls`, c && `${c.replace(/[ -]colou?red/, '')} columns`].filter(Boolean).join(', ');
  return t[0].toUpperCase() + t.slice(1);
};
// how many of its ways in from the street the cut holds: a stair and the escalator beside it are one
const waysIn = (id, piece, ways) => { const all = read(`public/data/complexes/${id}.json`).rooms.filter(r => r.ramp && Math.max(r.ramp.z0, r.ramp.z1) === 0), on = all.filter(r => (ways ? ways.includes(r.id) : r.rect.every((x, i) => (i < 2 ? x > piece[i] : x < piece[i])))), n = l => new Set(l.map(r => r.id.split('-es')[0])).size; const [x, y] = [n(on), n(all)]; return `Shows ${x < y ? `${x} of its ${y}` : y === 2 ? 'both of its' : `all ${y} of its`} ways in from the street`; };
// a name drops the lines at its end: they hang beside it as bullets
fs.writeFileSync('public/data/illustrations.json', `[\n${pictures.map(({ id, piece, ways }) => { const { stops: [stop], short } = reg.get(id), s = stops.get(stop), name = short.split(' ').filter((w, i, all) => !all.slice(i).every(x => s.routes.includes(x))).join(' '); return ` ${JSON.stringify({ id, name, line: s.line, routes: s.routes, shows: `${words(stop)}. ${waysIn(id, piece, ways)}` })}`; }).join(',\n')}\n]\n`);

// a composed picture is measured before it is kept: nothing is written of one that breaks a rule of evals/picture.js
const sound = async (p, { id, piece, turn = 0, clear = [], ways = [] }) => {
  const seen = await p.evaluate(async ([piece, turn, clear, ways]) => { const { fx } = __nyt, people = [], up = fx.overview.dir.clone().set(0, 1, 0), eye = fx.overview.dir.clone().applyAxisAngle(up, turn * Math.PI / 180).applyQuaternion(fx.root.quaternion.clone().invert());
    const cars = fx.parts.trains.flatMap(({ train: t }) => { const k = t.t.axis === 'v' ? 1 : 0, far = [eye.x, -eye.z][k] > 0, edge = piece[far ? k + 2 : k], back = piece[far ? k : k + 2]; return t.phase === 'gone' || t.t.at < piece[1 - k] || t.t.at > piece[3 - k] ? [] : t.cars.filter(c => !c.mesh.userData.off).map(c => ({ id: t.t.id, a: t.low + c.a, b: t.low + c.b, edge, back, side: [t.t.at - t.w / 2, t.t.at + t.w / 2], cut: [piece[1 - k], piece[3 - k]] })); }); fx.root.traverse(o => { const s = o.userData.spot, l = o.children[0]?.userData.look; if (s && l && o.visible && !o.userData.off && !s.aboard && fx.nav.byId.has(s.room)) people.push({ id: l.id, u: o.position.x, v: -o.position.z, z: o.position.y, seated: !!l.seated, stays: !!l.stays, moving: !!o.userData.staged, outside: !!o.userData.outside, flight: !!fx.nav.byId.get(s.room).ramp }); });
    const ground = [], lifts = []; fx.root.updateMatrixWorld(true); fx.root.traverse(o => { if (o.userData.piece && o.isMesh && o.visible && o.geometry) { o.geometry.computeBoundingBox(); ground.push(o.geometry.boundingBox.clone().applyMatrix4(fx.root.matrixWorld.clone().invert().multiply(o.matrixWorld))); } });
    fx.root.traverse(o => { const e = o.userData.lift?.e, at = [o.position.x + e?.u, e?.v - o.position.z]; if (!e || !o.visible || !(e.stops || []).some(z => Math.abs(z) < 1) || [0, 1].some(k => at[k] < piece[k] || at[k] > piece[k + 2])) return; lifts.push({ id: `elevator at ${at.map(Math.round)}`, step: o.userData.lift.step, ground: ground.some(b => b.min.x < at[0] && b.max.x > at[0] && b.min.z < -at[1] && b.max.z > -at[1]), b: ground.length }); });
    const walks = [], astray = []; fx.root.traverse(o => { if (o.visible && o.userData.edge) walks.push(o.userData.edge); }); const on = (ring, [x, y]) => ring.reduce((c, [a, b], i) => { const [d, e] = ring[(i + 1) % ring.length]; return (b > y) !== (e > y) && x < (d - a) * (y - b) / (e - b) + a ? !c : c; }, false);
    fx.root.traverse(o => { if (o.visible) for (const q of o.userData.feet || []) if (!walks.some(w => on(w, q))) astray.push(`support at ${q.map(Math.round)}`); });
    const reach = [0], runs = [], railed = [], inv = fx.root.matrixWorld.clone().invert(); fx.root.traverse(o => { const e = o.userData.lift?.e; if (e && o.visible && e.u > piece[0] && e.u < piece[2] && e.v > piece[1] && e.v < piece[3]) runs.push(e.stops || []); if (o.userData.mounted && o.userData.base !== undefined && o.visible) { o.geometry.computeBoundingBox(); railed.push(o.geometry.boundingBox.clone().applyMatrix4(inv.clone().multiply(o.matrixWorld))); } });
    for (let more = true; more;) { more = false; for (const r of runs) if (r.some(z => reach.some(x => Math.abs(x - z) < 1)) && !r.every(z => reach.includes(z))) { reach.push(...r); more = true; } } // floor by floor from the street
    const flights = fx.nav.rooms.filter(r => ways.includes(r.id) && r.kind === 'stair' && !r.turn).map(r => ({ id: r.id, rail: railed.some(b => { const [u, v] = [(r.rect[0] + r.rect[2]) / 2, (r.rect[1] + r.rect[3]) / 2]; return b.min.x < u && b.max.x > u && b.min.z < -v && b.max.z > -v; }) }));
    const c = document.querySelector('#stage canvas'), n = 400, k = document.createElement('canvas'); k.width = k.height = n; const g = k.getContext('2d', { willReadFrequently: true }); let d; for (let i = 0; i < 20; i++) { await new Promise(requestAnimationFrame); g.drawImage(c, 0, 0, n, n); d = g.getImageData(0, 0, n, n).data; if (d.some((x, j) => j % 4 < 3 && x < 100 && d[j - j % 4 + 3] > 128)) break; await new Promise(done => setTimeout(done, 500)); } // it can be a moment before the station is drawn
    const row = Array(n).fill(0), col = Array(n).fill(0); // paper's own dots are paler than ink
    for (let i = 0; i < n * n; i++) if (d[i * 4 + 3] > 128 && Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) < 192) { row[Math.floor(i / n)]++; col[i % n]++; }
    // how many separate shapes the drawing makes, specks aside: all the paper cannot reach from the frame's edge
    const seen = new Uint8Array(n * n), flood = (from, ok) => { const q = from.filter(i => !seen[i] && ok(i)); for (const i of q) seen[i] = 1; for (let j = 0; j < q.length; j++) { const x = q[j] % n; for (const [m, on] of [[q[j] - 1, x > 0], [q[j] + 1, x < n - 1], [q[j] - n, q[j] >= n], [q[j] + n, q[j] < n * n - n]]) if (on && !seen[m] && ok(m)) { seen[m] = 1; q.push(m); } } return q; };
    const line = i => d[i * 4 + 3] > 128 && Math.max(Math.abs(d[i * 4] - 237), Math.abs(d[i * 4 + 1] - 237), Math.abs(d[i * 4 + 2] - 235)) > 10; // a white wall too: the paper and its dots are within 8
    flood(Array.from({ length: n }, (_, i) => [i, n * n - 1 - i, i * n, i * n + n - 1]).flat(), i => !line(i)); const shapes = []; for (let i = 0; i < n * n; i++) { const q = flood([i], () => true); if (q.length > 30) shapes.push(q); }
    // one within 16 dots of the biggest is part of it: a rider on a floor as pale as the paper
    shapes.sort((a, b) => b.length - a.length); const main = (shapes[0] || []).filter((_, i) => i % 5 === 0), apart = shapes.filter((q, k) => !k || !q.some((a, i) => i % 5 === 0 && main.some(b => Math.abs(a % n - b % n) < 16 && Math.abs(a - b) < 16 * n))).map(q => [q.length, (q[0] % n) / n, Math.floor(q[0] / n) / n]);
    const span = a => [a.findIndex(x => x > 1) / n, (a.findLastIndex(x => x > 1) + 1) / n], [x0, x1] = span(col), [y0, y1] = span(row);
    const pits = []; fx.root.traverse(o => { if (o.visible && o.userData.pits) pits.push(...o.userData.pits); });
    const near = [[eye.x, 0], [-eye.z, 1]].map(([d, k]) => d > 0 ? k + 2 : k), bare = fx.nav.rooms.filter(r => r.fare?.length && !r.poly && !r.ramp && !clear.includes(r.id) && [0, 1].every(k => r.rect[k] < piece[k + 2] - 1 && r.rect[k + 2] > piece[k] + 1)).flatMap(r => near.filter(i => !fx.root.userData.faces.has(`${r.id} ${i}`)).map(i => `${r.id} ${i}`));
    const walls = []; fx.root.traverse(o => { if (!o.userData.wall || !o.isMesh || !o.visible) return; o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox.clone().applyMatrix4(inv.clone().multiply(o.matrixWorld)); walls.push([b.min.x, -b.max.z, b.max.x, -b.min.z, b.min.y, b.max.y]); });
    const halls = fx.nav.rooms.filter(r => !r.ramp && !r.poly && /mezzanine|platform/.test(r.kind) && !clear.includes(r.id)), open = fx.nav.rooms.filter(r => r.ramp && !r.turn && Math.max(r.ramp.z0, r.ramp.z1) === 0 && ways.length && !ways.includes(r.id)).filter(r => { const k = r.ramp.axis === 'u' ? 0 : 1, z = Math.min(r.ramp.z0, r.ramp.z1), mid = (r.rect[1 - k] + r.rect[3 - k]) / 2;
      return halls.some(h => Math.abs(h.z - z) < 1 && mid > h.rect[1 - k] && mid < h.rect[3 - k] && [[r.rect[k], h.rect[k + 2]], [r.rect[k + 2], h.rect[k]]].some(([a, b]) => Math.abs(a - b) < 1 && b > piece[k] && b < piece[k + 2] && mid > piece[1 - k] && mid < piece[3 - k] && !walls.some(w => w[k] < b + 1.5 && w[k + 2] > b - 1.5 && w[1 - k] < mid && w[3 - k] > mid && w[4] < z + 3 && w[5] > z + 1))); }).map(r => r.id);
    const loose = []; fx.root.traverse(o => { const f = o.userData.face; if (f && f[2] - f[1] < 0.1) loose.push(f[0]); });
    return { loose, cut: ways.length ? fx.cutZ ?? null : null, bare, open, astray, people, pits, cars, lifts, reach, flights, shapes: apart, ink: [x0, y0, x1, y1], left: fx.nav.rooms.filter(r => r.ramp && clear.includes(r.id)).map(({ id, rect, ramp }) => ({ id, rect, ramp })), rooms: fx.nav.rooms.filter(r => !clear.includes(r.id) && !(ways.length && r.ramp && Math.max(r.ramp.z0, r.ramp.z1) === 0 && !ways.includes(r.id))).map(({ id, kind, z, rect, edge, fare, ramp }) => ({ id, kind, z, rect, edge, fare, ramp })) }; }, [piece, turn, clear, ways]);
  const types = read(`public/data/complexes/${id}.json`).types.fare_control, sliced = seen.rooms.flatMap(r => (r.fare || []).filter(f => { const k = f.axis === 'u' ? 0 : 1; return f.at > piece[1 - k] && f.at < piece[3 - k] && types?.turnstile && types.emergency_gate && cabinets(f, types).some(([a, b]) => [piece[k], piece[k + 2]].some(x => x > a && x < b)); }).map(() => r.id));
  const faults = pictureFaults({ ...seen, sliced, piece }); if (faults.length) throw new Error(`${id}: ${faults.map(f => f.join(': ')).join('; ')} (drawn over ${seen.ink.map(x => x.toFixed(2))} of the frame)`); console.log(`${id}: ${seen.people.length} people, all sound; fills ${seen.ink.map(x => x.toFixed(2))}, ${seen.lifts.length} elevators to the street`);
};
const todo = pictures.filter(({ id }) => (only ? only.includes(id) : CHECK || process.argv.includes('--all') || !fs.existsSync(`${OUT}${id}.webp`)));
fs.mkdirSync(`${OUT}small`, { recursive: true });
const b = await chromium.launch(GL);
{
  for (let x; (x = todo.shift());) { const p = await sheet(b, BASE, 400, BOLD, 400, BOLD); try { // a fresh page each: a picture leaves its station changed. Composed small and drawn big only at the end: the same picture, without big frames nobody keeps (they stall the browser)
    await closeUp(p, x.id, x); await p.setViewportSize({ width: SIZE, height: SIZE }); await p.evaluate(async () => { for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame); }); if (x.piece) await sound(p, x); if (CHECK) continue; fs.writeFileSync(`${OUT}${x.id}.webp`, await webp(p, 0.9, SIZE)); fs.writeFileSync(`${OUT}small/${x.id}.webp`, await webp(p, 0.85, SMALL)); console.log(x.id); } catch (e) { console.error(e.message); process.exitCode = 1; } finally { await p.context().close(); } }
}
await b.close();
