// Overlap check: no fitting is drawn through another. Lists, per room, every pair of typed fittings (and each column
// of a column row) whose plan footprints intersect, and every fitting standing in a stair opening. Exits 1 if any.
// Usage: npm run build && npx vite preview --port 4173 & node tools/overlaps.mjs
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright'); // the preinstalled one; not a project dependency

const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await (await b.newContext({ viewport: { width: 800, height: 600 } })).newPage();
await p.addInitScript(() => { localStorage.setItem('nyt-intro', '1'); localStorage.setItem('nyt-onboarded-2', '1'); });
await p.goto((process.env.URL || 'http://localhost:4173/?debug') + '#fulton'); await p.waitForFunction(() => window.__nyt?.fx, null, { timeout: 60000 });
const found = await p.evaluate(() => {
  const fx = __nyt.fx, out = [], M = new fx.root.matrix.constructor(), P = fx.overview.target.clone();
  const hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  for (const r of fx.nav.rooms) {
    const part = fx.parts?.rooms?.get?.(r.id); if (!part) continue;
    const items = [];
    part.group.traverse(o => {
      const info = o.userData.info; if (!o.isMesh || o.isLineSegments2 || !info?.facts || o.userData.wall || info.t.startsWith('Street stair') || info.t.startsWith('Internal stair')) return;
      if (o.isInstancedMesh) {
        o.geometry.computeBoundingBox(); const g = o.geometry.boundingBox;
        for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); P.setFromMatrixPosition(M); items.push([info.t, [P.x + g.min.x, -P.z - g.max.z, P.x + g.max.x, -P.z - g.min.z]]); }
      } else { o.geometry.computeBoundingBox(); o.updateMatrix(); const g = o.geometry.boundingBox.clone().applyMatrix4(o.matrix); items.push([info.t, [g.min.x, -g.max.z, g.max.x, -g.min.z]]); }
    });
    // edge strips run under everything along the edge by design
    const solid = items.filter(([t]) => !/warning strip/.test(t));
    for (let i = 0; i < solid.length; i++) {
      for (let j = i + 1; j < solid.length; j++) if (hit(solid[i][1], solid[j][1])) out.push(`${r.id}: ${solid[i][0]} × ${solid[j][0]}`);
      for (const h of r.holes) if (hit(solid[i][1], h)) out.push(`${r.id}: ${solid[i][0]} in a stair opening`);
    }
  }
  return out;
});
await b.close();
console.log(found.length ? found.join('\n') : 'no overlaps');
process.exit(found.length ? 1 : 0);
