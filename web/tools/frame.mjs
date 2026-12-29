// What the picture tools share: the app with nothing round the drawing, a view of one station, and the picture itself.
export const GL = { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] };

// one page serves every station: only the first load costs
export async function sheet(b, base, size, dpr = 1, h = size) {
  const p = await (await b.newContext({ viewport: { width: size, height: h }, deviceScaleFactor: dpr })).newPage();
  await p.route('**', r => (r.request().url().startsWith(new URL(base).origin) ? r.continue() : r.abort()));
  await p.addInitScript(() => { for (const k of ['nyt-intro', 'nyt-welcome']) localStorage.setItem(k, '1'); });
  await p.goto(base); await p.waitForFunction(() => window.__nyt && !document.getElementById('loading'), null, { timeout: 60000 });
  await p.addStyleTag({ content: 'body > *:not(#stage), #stage > *:not(canvas) { visibility: hidden !important }' });
  return p;
}

// `ft` of a station from edge to edge, trains in: round the spot on a platform with the most people (`at` platform),
// over its fare control (`at` hall), from outside with nothing cut away (`at` outside), or where the way in comes down to
// a platform, floors and all (`at` landing)
export async function closeUp(p, id, { ft, at = 'platform' }, again = 2) {
  await p.evaluate(id => __nyt.open(id, { quiet: true, there: true }), id);
  const there = await p.evaluate(async ({ ft, at }) => {
    const { fx, rig } = __nyt, on = fx.nav.rooms.filter(r => r.kind === 'platform' && !r.mate), people = [];
    fx.root.traverse(o => { if (o.userData.person && o.userData.person !== 'you' && o.userData.room) people.push(o); });
    const near = q => people.filter(o => o.position.distanceTo(q.position) < 40).length;
    const best = people.filter(o => on.some(r => r.id === o.userData.room)).sort((a, c) => near(c) - near(a))[0], hall = at === 'hall' && fx.nav.rooms.find(r => r.fare?.length);
    const r = hall || on.find(x => x.id === best?.userData.room) || on[0];
    const mid = q => [(q.rect[0] + q.rect[2]) / 2, (q.rect[1] + q.rect[3]) / 2], span = q => Math.max(q.rect[2] - q.rect[0], q.rect[3] - q.rect[1]);
    const t = fx.overview.target.clone().set((r.rect[0] + r.rect[2]) / 2, r.z + 4, -(r.rect[1] + r.rect[3]) / 2);
    if (at === 'landing') { // the stair or escalator nearest the middle of the longest platform
      const long = [...on].sort((a, c) => span(c) - span(a))[0], [u, v] = mid(long), away = q => { const [a, c] = mid(q); return Math.hypot(a - u, c - v); };
      const way = fx.nav.rooms.filter(q => q.ramp && Math.min(Math.abs(q.ramp.z0 - long.z), Math.abs(q.ramp.z1 - long.z)) < 3).sort((a, c) => away(a) - away(c))[0], [a, c] = way && away(way) < span(long) ? mid(way) : [u, v];
      t.set(a, long.z / (long.z > 0 ? 2 : 1.6), -c);
    }
    // never off the end of a platform: a short one is seen at its middle
    const inside = (p, a, b) => (b - a < 2 * ft ? (a + b) / 2 : Math.min(b - ft, Math.max(a + ft, p)));
    if (best && !hall && at !== 'landing') { if (r.rect[2] - r.rect[0] > r.rect[3] - r.rect[1]) t.x = inside(best.position.x, r.rect[0], r.rect[2]); else t.z = inside(best.position.z, -r.rect[3], -r.rect[1]); }
    for (const x of fx.parts.trains) x.train.wear(x.train.routes[0]), Object.assign(x.train, { phase: 'dwell', low: x.train.stop, timer: 1e9 });
    fx.root.traverse(o => { if (o.isCSS2DObject) o.visible = false; });
    if (at === 'outside') { fx.setLevel(null); t.y = r.z / 2; } else if (at === 'landing') fx.setLevel(null); else fx.setCut(!hall && fx.openFor(r) < r.z + 11 ? fx.openFor(r) : r.z + (r.z > 0 ? 9 : 13)); // under a floor close above; else under the canopy of an elevated platform, or over the walls
    rig.view(fx.root.localToWorld(t), fx.overview.dir, ft, false);
    for (let i = 0; i < 80 && !fx.root.visible; i++) await new Promise(done => setTimeout(done, 100));
    await new Promise(done => setTimeout(done, 900)); for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
    return fx.root.visible;
  }, { ft, at });
  // while a page is still opening, its map can take the screen back: ask again, and never take the map for the station
  if (!there) { if (!again) throw new Error('never came on screen'); await closeUp(p, id, { ft, at }, again - 1); }
}

// read off the canvas itself: a browser's screenshot waits for a drawing that never stops moving
export async function webp(p, quality, size, h = size) {
  const url = await p.evaluate(([q, size, h]) => {
    const c = document.querySelector('#stage canvas'), k = document.createElement('canvas'); k.width = size || c.width; k.height = h || c.height;
    const g = k.getContext('2d'); g.imageSmoothingQuality = 'high'; g.fillStyle = getComputedStyle(document.body).backgroundColor; g.fillRect(0, 0, k.width, k.height); g.drawImage(c, 0, 0, k.width, k.height);
    return k.toDataURL('image/webp', q);
  }, [quality, size, h]);
  return Buffer.from(url.split(',')[1], 'base64');
}
