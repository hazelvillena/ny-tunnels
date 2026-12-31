// The poster: one station taken apart by hand, as src/poster/<station>.json arranges it. Each floor is drawn alone, on
// clear paper, and the sheet lays them over one another from the lowest up: a lifted floor then throws no shadow on the
// ones it was lifted from, and a guide can pass behind the floor it rises to.
// Usage: npm run build && npx vite preview --port 4173 &
//   node tools/poster.mjs --out dir     every arrangement;  --arrangement tower,crossing  these;  --w 1200  sheet width, px
//   --grey  the composition alone;  --set '[{…}]'  arrangements to try, not in the file
import { createRequire } from 'module';
import fs from 'fs';
import { GL, sheet, closeUp } from './frame.mjs';
import { guidesOf } from '../src/poster/layout.js';
const { chromium } = createRequire(import.meta.url)('playwright');

const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const BASE = process.env.URL || 'http://localhost:4173/?debug', OUT = arg('--out') || '/tmp/poster', only = arg('--arrangement')?.split(','), grey = process.argv.includes('--grey');
const W = Number(arg('--w')) || 1200, H = W * 1.5, DPR = Number(arg('--dpr')) || 1; // a 2:3 sheet; the pen keeps its px, so a wider sheet draws finer
const read = f => JSON.parse(fs.readFileSync(new URL(f, import.meta.url))), poster = read('../src/poster/grand-central.json'), spec = read(`../public/data/complexes/${poster.station}.json`);
const todo = (JSON.parse(arg('--set') || 'null') || poster.arrangements).filter(a => !only || only.includes(a.id)), PAGES = Number(arg('--pages')) || 2;
fs.mkdirSync(OUT, { recursive: true });

const b = await chromium.launch(GL);
await Promise.all(Array.from({ length: Math.min(PAGES, todo.length) }, async () => {
  const p = await sheet(b, BASE, W, DPR, H);
  p.on('pageerror', e => console.log(e.message));
  await closeUp(p, poster.station, { ft: 600, at: 'outside' });
  const sorted = await p.evaluate(({ floors }) => {
    const { fx } = __nyt, root = fx.root, stations = new Set(), lost = [], all = [];
    root.traverse(o => { if (o.userData.station) stations.add(o.userData.station); });
    const foot = r => (r.ramp ? Math.min(r.ramp.z0, r.ramp.z1) : r.z);
    const put = (part, z) => {
      const t = part.id.startsWith('track-') ? floors.find(f => f.tracks && part.id.startsWith(f.tracks)) : floors.find(f => z >= f.from && z < f.to);
      if (!t && part.id.startsWith('track-')) { Object.defineProperty(part.group, 'visible', { get: () => false, set() {} }); return; }
      if (!t) { lost.push([part.id, z]); return; }
      const holder = new root.constructor(); part.group.parent.add(holder); holder.add(part.group); // a train places itself on every frame: lift what it stands in
      const x = { part, holder, floor: t.id, on: true }; all.push(x);
      Object.defineProperty(part.group, 'visible', { get: () => x.on, set() {} }); // the app shows and hides by its own rules; here the sheet decides
    };
    for (const { nav, cx } of stations) {
      for (const [id, part] of cx.parts.rooms) if (nav.byId.get(id).kind !== 'street') put(part, foot(nav.byId.get(id)));
      for (const [, part] of cx.parts.shells) put(part, Math.min(...part.rooms.map(q => foot(nav.byId.get(q)))));
      for (const part of cx.parts.trains) put(part, part.train.t.rail + 4); // a train and its tunnels go with the platform beside them
      for (const part of cx.parts.tunnels) put(part, part.z + 4);
    }
    for (const o of __nyt.scene.children) if (o !== root && !o.isLight && !o.isCamera) Object.defineProperty(o, 'visible', { get: () => false, set() {} }); // the map is another drawing
    window.__all = all;
    return { lost, parts: all.map(x => [x.floor, x.part.id]) };
  }, poster);
  if (sorted.lost.length) console.log('on no floor:', JSON.stringify(sorted.lost));
  fs.writeFileSync(`${OUT}/parts.json`, JSON.stringify(sorted.parts));
  for (let a; (a = todo.shift());) {
    const url = await p.evaluate(async ({ a, floors, guides, grey }) => {
      const { fx, rig, camera } = __nyt, root = fx.root, rest = ms => new Promise(r => setTimeout(r, ms)), v3 = fx.overview.target.clone();
      const out = id => (a.out || []).some(o => (o.id.endsWith('*') ? id.startsWith(o.id.slice(0, -1)) : o.id === id));
      for (const x of __all) x.holder.position.y = a.lift[x.floor];
      root.updateMatrixWorld(true);
      const az = a.az * Math.PI / 180, el = a.el * Math.PI / 180, dir = v3.clone().set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).applyQuaternion(root.quaternion);
      rig.view(root.localToWorld(v3.clone().set(a.at[0], a.at[2], -a.at[1])), dir, a.ft, false); await rest(600);
      const src = document.querySelector('#stage canvas'), { width: w, height: h } = src;
      const shot = async ids => { for (const x of __all) x.on = ids(x); await rest(700); for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
        const k = document.createElement('canvas'); k.width = w; k.height = h; const g = k.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0); return g.getImageData(0, 0, w, h); };
      const paper = await shot(() => false);
      const S = document.createElement('canvas'); S.width = w; S.height = h; const g = S.getContext('2d'); g.fillStyle = '#efeeea'; g.fillRect(0, 0, w, h);
      camera.updateMatrixWorld();
      const at = (u, v, z) => { const q = root.localToWorld(v3.clone().set(u, z, -v)).project(camera); return [(q.x + 1) / 2 * w, (1 - q.y) / 2 * h]; };
      const k = w / 1000, dash = list => { g.strokeStyle = '#e0362c'; g.lineWidth = 1.1 * k; g.setLineDash([5 * k, 4 * k]); for (const q of list) { g.beginPath(); g.moveTo(...at(q.u, q.v, q.z0)); g.lineTo(...at(q.u, q.v, q.z1)); g.stroke(); } };
      for (const f of [...floors].reverse()) {
        if (__all.some(x => x.floor === f.id)) {
          const d = await shot(x => x.floor === f.id && !out(x.part.id)), P = paper.data, D = d.data;
          for (let i = 0; i < D.length; i += 4) if (Math.abs(D[i] - P[i]) + Math.abs(D[i + 1] - P[i + 1]) + Math.abs(D[i + 2] - P[i + 2]) < 6) D[i + 3] = 0;
          const t = document.createElement('canvas'); t.width = w; t.height = h; t.getContext('2d').putImageData(d, 0, 0);
          g.filter = grey ? 'grayscale(1)' : 'none'; g.drawImage(t, 0, 0); g.filter = 'none';
        }
        dash(guides.filter(q => q.from === f.id)); // over the floor it leaves, under the one it reaches
      }
      return S.toDataURL('image/png');
    }, { a, floors: poster.floors, guides: guidesOf(spec, poster, a), grey });
    fs.writeFileSync(`${OUT}/${a.id}.png`, Buffer.from(url.split(',')[1], 'base64')); console.log(a.id);
  }
}));
await b.close();
