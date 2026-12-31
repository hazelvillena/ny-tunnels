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
// a platform, floors and all (`at` landing). A composed picture says where itself: `look` [u, v, z] ft in the station's own frame,
// from which side (`turn`, degrees round from the usual one), `cut` ft (null: nothing), how low the eye is (`low`, 1 the usual), which tracks are between trains and which rooms are left out (`clear`),
// and whether stairs that climb towards the eye go all the way up too (`whole`)
export async function closeUp(p, id, { ft, at = 'platform', look, turn = 0, low = 1, cut, clear = [], whole = false }, again = 2) {
  await p.evaluate(id => __nyt.open(id, { quiet: true, there: true }), id);
  const there = await p.evaluate(async ({ ft, at, look, turn, low, cut, clear, whole }) => {
    const { fx, rig } = __nyt, on = fx.nav.rooms.filter(r => r.kind === 'platform' && !r.mate), people = [];
    fx.root.traverse(o => { if (o.userData.spot && !o.userData.spot.aboard && fx.nav.byId.has(o.userData.spot.room)) people.push(o); });
    const near = q => people.filter(o => o.position.distanceTo(q.position) < 40).length;
    // out from under the halls: over a platform's busiest spot there may be nothing to see but another floor
    const roofed = o => { const { u, v, room } = o.userData.spot, z = fx.nav.byId.get(room).z; return +fx.nav.rooms.some(q => !q.ramp && q.kind !== 'street' && q.z > z + 4 && u > q.rect[0] - ft && u < q.rect[2] + ft && v > q.rect[1] - ft && v < q.rect[3] + ft); };
    const rear = o => { const [a, b, c, d] = fx.nav.byId.get(o.userData.spot.room).rect; return a + c - b - d; }; // the platform farthest from the eye, with its own wall behind it
    const best = people.filter(o => on.some(r => r.id === o.userData.spot.room)).sort((a, c) => roofed(a) - roofed(c) || rear(a) - rear(c) || near(c) - near(a))[0], hall = at === 'hall' && fx.nav.rooms.find(r => r.fare?.length);
    const r = hall || on.find(x => x.id === best?.userData.spot.room) || on[0];
    const mid = q => [(q.rect[0] + q.rect[2]) / 2, (q.rect[1] + q.rect[3]) / 2], span = q => Math.max(q.rect[2] - q.rect[0], q.rect[3] - q.rect[1]);
    const t = fx.overview.target.clone().set((r.rect[0] + r.rect[2]) / 2, r.z + 4, -(r.rect[1] + r.rect[3]) / 2);
    if (hall && Math.min(r.rect[2] - r.rect[0], r.rect[3] - r.rect[1]) > ft / 2) { // a great hall is mostly floor: look at its turnstiles
      const f = r.fare[0], [u, v] = f.line ? [(f.line[0] + f.line[2]) / 2, (f.line[1] + f.line[3]) / 2] : f.axis === 'u' ? [mid(r)[0], f.at] : [f.at, mid(r)[1]]; t.x = u; t.z = -v;
    }
    if (at === 'landing') { // the stair or escalator nearest the middle of the longest platform
      const long = [...on].sort((a, c) => span(c) - span(a))[0], [u, v] = mid(long), away = q => { const [a, c] = mid(q); return Math.hypot(a - u, c - v); };
      const way = fx.nav.rooms.filter(q => q.ramp && Math.min(Math.abs(q.ramp.z0 - long.z), Math.abs(q.ramp.z1 - long.z)) < 3).sort((a, c) => away(a) - away(c))[0], [a, c] = way && away(way) < span(long) ? mid(way) : [u, v];
      t.set(a, long.z / (long.z > 0 ? 2 : 1.6), -c);
    }
    // never off the end of a platform: a short one is seen at its middle
    const inside = (p, a, b) => (b - a < 2 * ft ? (a + b) / 2 : Math.min(b - ft, Math.max(a + ft, p)));
    if (best && !hall && at !== 'landing') { if (r.rect[2] - r.rect[0] > r.rect[3] - r.rect[1]) t.x = inside(best.position.x, r.rect[0], r.rect[2]); else t.z = inside(best.position.z, -r.rect[3], -r.rect[1]); }
    for (const x of fx.parts.trains) x.train.wear(x.train.routes[0]), Object.assign(x.train, { phase: 'dwell', low: x.train.stop, timer: 1e9 }); for (const x of fx.parts.trains) if (clear.includes(x.train.t.id)) x.group.removeFromParent(); // `clear`: tracks between trains
    fx.root.traverse(o => { if (o.isCSS2DObject || o === fx.parts.lid.group) o.visible = false; }); // a picture of the station: no labels, no street over it, and nobody's own figure
    fx.root.traverse(o => { if (/onductor/.test(o.userData.info?.t || '') && o.userData.part?.id !== 'you') o.userData.off = true, o.visible = false; }); // the conductor's board hangs from a ceiling no picture shows
    const stubs = new Map(), bare = []; if (cut === 'street') { // a flight that climbs towards the eye would stand in front of what it leads to: only its first steps are drawn, cut at the sill like the walls on that side
      const eye = fx.overview.dir.clone().applyAxisAngle(fx.overview.dir.clone().set(0, 1, 0), turn * Math.PI / 180).applyQuaternion(fx.root.quaternion.clone().invert()); // in the station's own frame
      for (const r of fx.nav.rooms) if (r.ramp && Math.max(r.ramp.z0, r.ramp.z1) === 0) { const s = r.ramp.z1 > r.ramp.z0 ? 1 : -1, way = eye.clone().set(r.ramp.axis === 'u' ? s : 0, 0, r.ramp.axis === 'u' ? 0 : -s).applyAxisAngle(eye.clone().set(0, 1, 0), (r.turn || 0) * Math.PI / 180); if (whole || eye.dot(way) <= 0) { if (!r.turn) bare.push({ rect: r.rect, z: Math.min(r.ramp.z0, r.ramp.z1), c: r.ramp.axis === 'u' ? 1 : 0 }); } else fx.root.traverse(o => { if (o.userData.part?.id === r.id) { o.userData.near = true; if (!o.userData.piece) for (const x of [o, ...o.children]) if (x.isMesh) stubs.set(x, Math.min(r.ramp.z0, r.ramp.z1) + 3.5); } }); }
      for (const r of fx.nav.rooms) if (r.fare?.length && !r.poly) for (const c of [0, 1]) bare.push({ id: r.id, rect: r.rect, z: r.z, c });
      const to = [eye.x, -eye.z]; for (const b of bare) Object.assign(b, { to: Math.sign(to[b.c]), past: to[1 - b.c] / eye.y }); // `past`: which way along itself a wall hides what is behind it
      fx.root.traverse(o => { if (o.userData.near && o.userData.staged) { o.userData.staged = false; o.visible = false; } });
      cut = 1; fx.root.traverse(o => { if (o.userData.piece && !o.userData.near) { o.userData.off = false; o.visible = true; } }); // the others go all the way up, each to its own piece of sidewalk
    }
    fx.root.traverse(o => { if (o.userData.staged) { o.visible = true; o.userData.stride = 1 + Math.round(Math.abs(o.position.x)) % 2 * 2; } }); // people caught mid-trip
    const rings = []; fx.root.traverse(o => { if (o.geometry?.type === 'RingGeometry') rings.push(o); }); // markers under whoever is walking
    for (const o of rings) (o.parent.children.every(x => x.isMesh && !x.isSprite) ? o.parent : o).removeFromParent();
    fx.root.children.find(o => o.children.some(c => c.userData.person === 'you' || c.children.some(x => x.userData.person === 'you')))?.removeFromParent();
    if (at === 'outside') { fx.setLevel(null); t.y = r.z / 2; } else if (at === 'landing') fx.setLevel(null); else fx.setCut(!hall && fx.openFor(r) < r.z + 11 ? fx.openFor(r) : r.z + (r.z > 0 ? 9 : 13)); // under a floor close above; else under the canopy of an elevated platform, or over the walls
    const dir = fx.overview.dir.clone().applyAxisAngle(fx.overview.dir.clone().set(0, 1, 0), turn * Math.PI / 180); dir.y *= low;
    if (look) { t.set(look[0], look[2], -look[1]); if (cut === null) fx.setLevel(null); else fx.setCut(cut ?? look[2] + 9); }
    // a station's wall that stands before a way down or the turnstiles is cut at the sill along them: out of what lies in that box, nothing is drawn
    if (bare.length) {
      // so is a stub of a hall's own wall, too short to be more than a post before the foot of the stair
      fx.root.traverse(o => { const w = o.userData.wall; if (w && bare.some(b => b.id === o.userData.part?.id) && Math.max(o.geometry.parameters.width, o.geometry.parameters.depth) < 6) o.userData.wall = { ...w, n: [dir.x, -dir.z] }; });
      const own = []; fx.root.traverse(o => { if (o.isMesh && o.userData.station) own.push(o); });
      for (const s of own[0]?.userData.station.spec.shells || []) {
        const spans = []; for (const { rect, z, c, to, past } of bare) for (const edge of [s.rect[c], s.rect[c + 2]]) {
          const q = rect.slice(), k = 1 - c + (past > 0 ? 2 : 0); q[k] = s.rect[k]; // from there on to the wall's end, on the side it hides: one low wall, no stub
          const gap = (edge - q[to > 0 ? c + 2 : c]) * to, a = 1 - c; if (gap < -0.5 || gap > 10 || q[a + 2] < s.rect[a] || q[a] > s.rect[a + 2]) continue;
          const by = spans.find(x => x.c === c && x.edge === edge && x.z === z && q[a] < x.b + 12 && q[a + 2] > x.a - 12);
          if (by) Object.assign(by, { a: Math.min(by.a, q[a]), b: Math.max(by.b, q[a + 2]) }); else spans.push({ c, edge, z, a: q[a], b: q[a + 2] });
        }
        const off = x => { const w = look ? look[1 - x.c] : 0; return Math.max(x.a - w, w - x.b, 0); }, x = spans.sort((p, q) => off(p) - off(q))[0]; if (!x) continue; // one box to a wall: the one in the picture
        const walls = []; fx.root.traverse(o => { if (o.userData.wall && o.userData.part?.id === s.id && o.scale.y === 1) walls.push(o); });
        const run = w => { const { width, depth } = w.geometry.parameters, m = x.c ? w.position.x : -w.position.z, h = (x.c ? width : depth) / 2; return [m - h, m + h]; }, on = walls.filter(w => Math.abs((x.c ? -w.position.z : w.position.x) - x.edge) < 2);
        for (const w of on) if (w.userData.wall.bare) { const [a, b] = run(w); if (Math.abs(a - x.b) < 15) x.b = b; if (Math.abs(b - x.a) < 15) x.a = a; } // where little but bare tunnel is left beyond, it stays low to the end
        // it stops flush with the end wall of a hall that stands against it, so the two make one corner; past a stair, 2 ft on
        const halls = fx.nav.rooms.filter(r => r.fare?.length && !r.poly), [from, to] = [0, 1].map(i => { const e = i ? x.b : x.a, out = 2 * i - 1; return e + out * (halls.some(r => Math.abs(r.rect[1 - x.c + 2 * i] - e) < 0.1) ? -0.06 : 2); });
        // the cut has a face of its own, along its top and up the end of what still stands
        const top = x.z + 3.5, cut = [];
        for (const w of on) {
          const [a, b] = run(w), lo = Math.max(a, from), hi = Math.min(b, to), H = w.userData.wall.H, y0 = w.position.y, thick = x.c ? w.geometry.parameters.depth : w.geometry.parameters.width; if (hi - lo < 0.1 || y0 + H < top) continue;
          const face = (p0, p1, y1, y2) => { const m = w.material[2].clone(), l = p1 - p0; m.clippingPlanes = []; const f = new w.constructor(new w.geometry.constructor(x.c ? l : thick, y2 - y1, x.c ? thick : l), m), c = (p0 + p1) / 2; f.position.set(x.c ? c : w.position.x, (y1 + y2) / 2, x.c ? w.position.z : -c); cut.push([w.parent, f]); };
          face(lo, hi, top - 0.02, top + 0.03); if (hi < b - 0.1) face(hi - 0.02, hi, top, y0 + H); if (lo > a + 0.1) face(lo, lo + 0.02, top, y0 + H);
        }
        const P = own[0].material.clippingPlanes?.[0] || [].concat(own.find(o => [].concat(o.material)[0].clippingPlanes?.length).material)[0].clippingPlanes[0], side = (i, at, n) => { const p = P.clone(); p.normal.set(i === 0 ? n : 0, i === 2 ? n : 0, i === 1 ? -n : 0); p.constant = -n * at; return p.applyMatrix4(fx.root.matrixWorld); };
        const box = [side(2, x.z + 3.5, -1), side(x.c, x.edge - 2, -1), side(x.c, x.edge + 2, 1), side(1 - x.c, from, -1), side(1 - x.c, to, 1)];
        for (const o of own) if (o.userData.part?.id === s.id) for (const x of [o, ...o.children]) if (x.isMesh) for (const m of [x.material].flat()) { m.clippingPlanes = box; m.clipIntersection = true; m.needsUpdate = true; }
        for (const [at, f] of cut) at.add(f);
      }
    }
    for (const o of [...stubs.keys()]) if (o.userData.stub) { // a flight cut short is drawn as its first steps alone
      o.parent.add(o.userData.stub(3.5)); for (const [x] of stubs) if (x.userData.part?.id === o.userData.part.id) { stubs.delete(x); x.removeFromParent(); }
    }
    for (const [o, z] of stubs) for (const m of [o.material].flat()) if (m.clippingPlanes?.length) { const p = m.clippingPlanes[0].clone(); p.normal.set(0, -1, 0); p.constant = z; m.clippingPlanes = [...m.clippingPlanes, p]; }
    // nobody is sliced by a piece of sidewalk that floats before them
    const eye = dir.clone().normalize().applyQuaternion(fx.root.quaternion.clone().invert()), slabs = []; fx.root.traverse(o => { if (o.userData.piece && o.isMesh && o.visible && o.geometry && !o.isLineSegments2) { o.updateMatrix(); o.geometry.computeBoundingBox(); slabs.push(o.geometry.boundingBox.clone().applyMatrix4(o.matrix)); } });
    const behind = p => slabs.some(b => { let a = 0.5, z = 1e9; for (const k of ['x', 'y', 'z']) { const [m, n] = [(b.min[k] - p[k]) / eye[k], (b.max[k] - p[k]) / eye[k]]; a = Math.max(a, Math.min(m, n)); z = Math.min(z, Math.max(m, n)); } return a < z; });
    fx.root.traverse(o => { if (clear.includes(o.userData.part?.id) || clear.includes(o.userData.spot?.room)) o.userData.off = true, o.visible = false; }); // `clear`: a room the frame would slice is left out whole
    if (slabs.length) for (const o of people) if ([0.5, 3, 6].some(h => behind(o.position.clone().setY(o.position.y + h)))) { o.userData.off = true; o.visible = false; }
    // nor by the edge of the picture: whoever stands across it is left out
    const up = eye.clone().set(0, 1, 0), across = up.clone().cross(eye).normalize(), rise = eye.clone().cross(across), half = ft / 2;
    for (const o of people) { const d = o.position.clone().sub(t), x = d.dot(across), y = d.dot(rise), h = 6 * rise.y; if (Math.abs(Math.abs(x) - half) < 1.6 || y < -half && y + h > -half || y < half && y + h > half) o.userData.off = true, o.visible = false; }
    rig.view(fx.root.localToWorld(t), dir.normalize(), ft, false);
    for (let i = 0; i < 80 && !fx.root.visible; i++) await new Promise(done => setTimeout(done, 100));
    await new Promise(done => setTimeout(done, 900)); for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
    return fx.root.visible;
  }, { ft, at, look, turn, low, cut, clear, whole });
  // while a page is still opening, its map can take the screen back: ask again, and never take the map for the station
  if (!there) { if (!again) throw new Error('never came on screen'); await closeUp(p, id, { ft, at, look, turn, low, cut, clear, whole }, again - 1); }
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
