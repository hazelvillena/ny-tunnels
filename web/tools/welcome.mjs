// The welcome card's three drawings (index.html #welcome): the app's own stations and trains, each cut out of its paper so it stands
// on the card, drawn with the pen of the size it is shown at. Which station and how close: library/illustrations.json `welcome`.
// Usage: npm run build && npx vite preview --port 4173 &   node tools/welcome.mjs [bubble|knife|train]
import { createRequire } from 'module';
import fs from 'fs';
import { GL, sheet, closeUp } from './frame.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const OUT = process.env.OUT || 'public/img/welcome/', BASE = process.env.URL || 'http://localhost:4173/?debug&plate', SIZE = 480, BOLD = 1.7; // px kept, near three times what it is shown at; the pen's width there
const { pictures, welcome } = JSON.parse(fs.readFileSync('../library/illustrations.json')), only = process.argv[2];
fs.mkdirSync(OUT, { recursive: true });

const b = await chromium.launch(GL);
await Promise.all(Object.entries(welcome).filter(([k]) => !only || k === only).map(async ([name, w]) => {
  const p = await sheet(b, BASE, 240, 2, 240, BOLD), x = { ...pictures.find(q => q.id === w.id), ...w.as };
  await closeUp(p, x.id, x);
  await p.setViewportSize({ width: SIZE, height: SIZE }); // composed small and quick, drawn large only now
  const url = await p.evaluate(async ([w, piece, size]) => {
    const { fx, rig, camera, halftone } = __nyt, V = camera.position.clone(), frames = async n => { for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame); };
    const dir = camera.getWorldDirection(V.clone()).negate();
    const at = V.clone(), boxes = []; fx.root.traverse(o => { if (o.isMesh && !o.isInstancedMesh && o.geometry?.type === 'BoxGeometry' && !Array.isArray(o.material)) boxes.push(o); });
    if (w.train) { // the train alone: nothing else of the station
      const { train, group } = fx.parts.trains.find(t => t.train.t.id === w.train), up = new Set(), axis = train.t.axis === 'v'; for (let o = group; o; o = o.parent) up.add(o);
      fx.root.traverse(o => { if (o !== fx.root && !up.has(o) && up.has(o.parent) && o.parent !== group) o.userData.off = true, o.visible = false; });
      const nose = train.low + train.cars.filter(c => !c.mesh.userData.off)[0].a + w.back, side = train.t.at; at.set(axis ? side : nose, train.t.rail + 6, -(axis ? nose : side));
    } else at.set(w.look[0], w.look[2], -w.look[1]);
    if (w.blade) { // the red knife: a sheet through the ground at the depth it cuts to, a little larger than the street it lifts off, edged in ink
      const { z, out } = w.blade, like = boxes.find(o => o.material.type === 'MeshBasicMaterial' && o.material.side === 0), inv = fx.root.matrixWorld.clone().invert(), street = [];
      fx.root.traverse(o => { if (o.userData.piece && o.isMesh && o.visible) { o.geometry.computeBoundingBox(); street.push(o.geometry.boundingBox.clone().applyMatrix4(inv.clone().multiply(o.matrixWorld))); } });
      const box = street.reduce((q, r) => q.union(r)), lo = [Math.max(box.min.x, piece[0]), Math.max(-box.max.z, piece[1])], hi = [Math.min(box.max.x, piece[2]), Math.min(-box.min.z, piece[3])], css = k => getComputedStyle(document.documentElement).getPropertyValue(k).trim();
      for (const [color, side, more] of [['--accent', 0, 0], ['--ink', 1, w.blade.ink]]) { // the second a shade larger, its far faces only: an outline
        const m = like.material.clone(); m.color.set(css(color)); Object.assign(m, { map: null, side, clippingPlanes: [], customProgramCacheKey: () => 'knife', onBeforeCompile: q => { q.fragmentShader = q.fragmentShader.replace('#include <clipping_planes_fragment>', ''); } }); // it reaches past where the piece is cut out
        const s = new like.constructor(new like.geometry.constructor(hi[0] - lo[0] + 2 * (out + more), 0.8 + 2 * more, hi[1] - lo[1] + 2 * (out + more)), m); s.position.set((lo[0] + hi[0]) / 2, z, -(lo[1] + hi[1]) / 2); if (!side) s.layers.enable(1); fx.root.add(s);
      }
    }
    rig.view(fx.root.localToWorld(at), dir, w.ft, false); await frames(6);
    // drawn on black paper and on white: where the two differ, the paper shows through
    halftone.mat.uniforms.strength.value = 0; const c = document.querySelector('#stage canvas'), W = c.width, H = c.height;
    const on = async v => { halftone.mat.uniforms.paper.value.setRGB(v, v, v); await frames(3); const k = document.createElement('canvas'); k.width = W; k.height = H; const g = k.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0); return g.getImageData(0, 0, W, H); };
    const k0 = await on(0), k1 = await on(1), d = k0.data, e = k1.data;
    for (let i = 0; i < d.length; i += 4) { const a = 255 - Math.max(0, Math.min(e[i] - d[i], e[i + 1] - d[i + 1], e[i + 2] - d[i + 2])); for (let j = 0; j < 3; j++) d[i + j] = a ? Math.min(255, d[i + j] * 255 / a) : 0; d[i + 3] = a; }
    const cut = document.createElement('canvas'); cut.width = W; cut.height = H; cut.getContext('2d').putImageData(k0, 0, 0);
    const out = document.createElement('canvas'); out.width = out.height = size; const g = out.getContext('2d'); g.imageSmoothingQuality = 'high'; g.lineJoin = 'round';
    if (w.lens) { // a bubble as the map has it (ui/pins.js), with the street standing out of its top
      const css = k => getComputedStyle(document.documentElement).getPropertyValue(k).trim(), [x, y, r] = w.lens.map(k => k * size), dot = [x, size * 0.95], s = Math.asin(r / (dot[1] - y)), q = k => [x + k * r * Math.cos(s), y + r * Math.sin(s)], ring = () => { g.beginPath(); g.arc(x, y, r, 0, 7); };
      g.strokeStyle = css('--ink'); g.lineWidth = size / 110; g.fillStyle = css('--rule'); g.beginPath(); g.moveTo(...q(-1)); g.lineTo(...dot); g.lineTo(...q(1)); g.fill(); g.stroke();
      g.fillStyle = css('--surface-2'); g.beginPath(); g.arc(...dot, size / 40, 0, 7); g.fill(); g.stroke(); g.fillStyle = css('--bg'); ring(); g.fill();
      g.save(); ring(); g.clip(); g.drawImage(cut, 0, 0, size, size); g.restore(); g.lineWidth = size / 75; ring(); g.stroke();
      g.beginPath(); g.rect(0, 0, size, y - r * 0.74); g.clip();
    }
    g.drawImage(cut, 0, 0, size, size);
    return out.toDataURL('image/webp', 0.92);
  }, [w, x.piece, SIZE]);
  fs.writeFileSync(`${OUT}${name}.webp`, Buffer.from(url.split(',')[1], 'base64')); console.log(name);
}));
await b.close();
