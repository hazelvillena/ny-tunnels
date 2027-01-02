// What the picture tools share: the app with nothing round the drawing, a view of one station, and the picture itself.
export const GL = { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] };

// the app open on `p`, with nothing round the drawing and its pen `bold` times as wide
async function ready(p, bold) {
  await p.waitForFunction(() => window.__nyt && !document.getElementById('loading'), null, { timeout: 60000 });
  await p.addStyleTag({ content: 'body > *:not(#stage), #stage > *:not(canvas) { visibility: hidden !important }' });
  if (bold !== 1) await p.evaluate(k => __nyt.bold(k), bold);
}
const bolds = new WeakMap();

// one page serves every station: only the first load costs. `bold`: how many times larger the page is than the picture shown
export async function sheet(b, base, size, dpr = 1, h = size, bold = 1) {
  const p = await (await b.newContext({ viewport: { width: size, height: h }, deviceScaleFactor: dpr })).newPage();
  await p.route('**', r => (r.request().url().startsWith(new URL(base).origin) ? r.continue() : r.abort()));
  await p.addInitScript(() => { for (const k of ['nyt-intro', 'nyt-welcome']) localStorage.setItem(k, '1'); });
  bolds.set(p, bold); await p.goto(base); await ready(p, bold);
  return p;
}

// `ft` of a station from edge to edge, trains in: round the spot on a platform with the most people (`at` platform),
// over its fare control (`at` hall), from outside with nothing cut away (`at` outside), or where the way in comes down to
// a platform, floors and all (`at` landing). A composed picture says where itself: `look` [u, v, z] ft in the station's own frame,
// from which side (`turn`, degrees round from the usual one), `cut` ft (null: nothing), how low the eye is (`low`, 1 the usual), which tracks are between trains and which rooms are left out (`clear`),
// and whether stairs that climb towards the eye go all the way up too (`whole`)
const EYE = { 0: [1, -1], 90: [1, 1], 180: [-1, 1], 270: [-1, -1] }; // which way the eye stands, [u, v], at each turn
// Where in its row a wide gate stands is estimated. A picture whose cut would leave it out, or a shaft hide it, shows it last before the cut, else first in the row
// where the cabinets of a row stand along it ([from, to]), as kit/fittings.js `fareArray` sets them: a gate has a post each side
export function cabinets(f, { turnstile: { dims: T }, emergency_gate: { dims: G } }) {
  const out = []; let x = f.from; if (f.line) return out;
  for (const [id, n] of f.devices) { if (id === 'emergency_gate') { x += G.w + 0.6; continue; } if (id !== 'turnstile') return out; for (let i = 0; i <= n; i++) out.push([x + i * T.pitch, x + i * T.pitch + T.w]); x += n * T.pitch + T.w; }
  return out;
}
// a row the cut goes through slides along, a foot at most, until the cut passes between two cabinets
const slid = (f, types, piece) => { const k = f.axis === 'u' ? 0 : 1; if (f.at < piece[1 - k] || f.at > piece[3 - k]) return f; for (const [a, b] of cabinets(f, types)) for (const [at, to] of [[piece[k + 2], -1], [piece[k], 1]]) if (a < at + 0.1 && b > at - 0.1) { const d = to < 0 ? at - 0.1 - b : at + 0.1 - a; return Math.abs(d) <= 1 ? { ...f, from: f.from + d } : f; } return f; };
export function wideGate(rooms, equipment, { turnstile, emergency_gate }, piece, eye) {
  const T = turnstile.dims, G = emergency_gate.dims.w + 0.6, seen = (r, f, at) => { const k = f.axis === 'u' ? 0 : 1, p = k ? [f.at, at] : [at, f.at];
    return at - G / 2 > piece[k] && at + G / 2 < piece[k + 2] && !equipment.some(e => e.kind === 'elevator' && e.stops.some(z => Math.abs(z - r.z) < 1) && ((x, y) => { const near = x * eye[0] + y * eye[1]; return near > 0 && near < 24 && Math.abs(x * eye[1] - y * eye[0]) < 7; })(e.u - p[0], e.v - p[1])); };
  return rooms.map(r => (r.fare ? { ...r, fare: r.fare.map(f => slid((f => { const k = f.axis === 'u' ? 0 : 1, [t, g] = f.devices, n = t?.[1], row = m => f.from + (m ? m * T.pitch + T.w : 0) + G / 2;
    if (f.line || t?.[0] !== 'turnstile' || g?.[0] !== 'emergency_gate' || f.at < piece[1 - k] || f.at > piece[3 - k] || seen(r, f, row(n))) return f;
    const m = [Math.floor((piece[k + 2] - 0.5 - G - T.w - f.from) / T.pitch), 0].find(m => m >= 0 && m < n && seen(r, f, row(m))); return m === undefined ? f : { ...f, devices: [['turnstile', m], g, ['turnstile', n - m]].filter(d => d[1]) }; })(f), { turnstile, emergency_gate }, piece)) } : r));
}
export async function closeUp(p, id, { ft, at = 'platform', look, turn = 0, low = 1, cut, clear = [], whole = false, piece = null, out = [], street = null, ways = null }, again = 2) {
  // the builder is told which ways in a composed picture shows (station/build.js `picture`); the stub of a passage to another line's station, which the picture does not show, is left out and the wall runs on
  const tell = async r => { const q = await r.fetch(), c = await q.json(); await r.fulfill({ response: q, json: { ...c, rooms: wideGate(c.rooms.filter(x => !/-to-/.test(x.id) || x.kind !== 'passage'), c.equipment || [], c.types.fare_control, piece, EYE[turn]), picture: { ways, piece, eye: EYE[turn] } } }); }, at4 = new RegExp(`/complexes/${id}\\.json`); if (ways) await p.route(at4, tell);
  await p.evaluate(id => __nyt.open(id, { quiet: true, there: true }), id); if (ways) await p.unroute(at4, tell);
  const there = await p.evaluate(async ({ ft, at, look, turn, low, cut, clear, whole, piece, out, street, ways }) => {
    { let top = __nyt.fx.root; while (top.parent) top = top.parent; top.userData.join = false; } // a picture cuts and lowers pieces one by one: none drawn as joined (render/still.js)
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
    for (const x of fx.parts.trains) x.train.wear(x.train.routes[0]), Object.assign(x.train, { phase: 'dwell', low: x.train.stop, timer: 1e9 }); for (const x of fx.parts.trains) if (clear.includes(x.train.t.id)) { x.group.removeFromParent(); x.train.phase = 'gone'; } // `clear`: tracks between trains
    fx.root.traverse(o => { if (o.isCSS2DObject || o === fx.parts.lid.group) o.visible = false; }); // a picture of the station: no labels, no street over it, and nobody's own figure
    fx.root.traverse(o => { if (/onductor/.test(o.userData.info?.t || '') && o.userData.part?.id !== 'you') o.userData.off = true, o.visible = false; }); // the conductor's board hangs from a ceiling no picture shows
    const stubs = new Map(), bare = []; if (cut === 'street') { // a flight that climbs towards the eye would stand in front of what it leads to: only its first steps are drawn, cut at the sill like the walls on that side
      const eye = fx.overview.dir.clone().applyAxisAngle(fx.overview.dir.clone().set(0, 1, 0), turn * Math.PI / 180).applyQuaternion(fx.root.quaternion.clone().invert()); // in the station's own frame
      for (const r of fx.nav.rooms) if (r.ramp && Math.max(r.ramp.z0, r.ramp.z1) === 0) { const s = r.ramp.z1 > r.ramp.z0 ? 1 : -1, way = eye.clone().set(r.ramp.axis === 'u' ? s : 0, 0, r.ramp.axis === 'u' ? 0 : -s).applyAxisAngle(eye.clone().set(0, 1, 0), (r.turn || 0) * Math.PI / 180); if (whole || eye.dot(way) <= 0) { if (!r.turn) bare.push({ rect: r.rect, z: Math.min(r.ramp.z0, r.ramp.z1), c: r.ramp.axis === 'u' ? 1 : 0 }); } else fx.root.traverse(o => { if (o.userData.part?.id === r.id) { o.userData.near = true; if (!o.userData.piece) for (const x of [o, ...o.children]) if (x.isMesh) stubs.set(x, Math.min(r.ramp.z0, r.ramp.z1) + 3.5); } }); }
      for (const r of fx.nav.rooms) if (r.fare?.length && !r.poly) for (const c of [0, 1]) bare.push({ id: r.id, rect: r.rect, z: r.z, c });
      const to = [eye.x, -eye.z]; for (const b of bare) Object.assign(b, { to: Math.sign(to[b.c]), past: to[1 - b.c] / eye.y }); // `past`: which way along itself a wall hides what is behind it
      fx.root.traverse(o => { if (o.userData.near && o.userData.staged) { o.userData.staged = false; o.visible = false; } });
      cut = fx.top; fx.root.traverse(o => { if (o.userData.piece && !o.userData.near) { o.userData.off = false; o.visible = true; } }); // the others go all the way up, each to its own piece of sidewalk
      // a building's walls toward the eye are cut low; the ones behind stand, like a hall's
      fx.root.traverse(o => { const w = o.userData.lobby; if (w && w.n[0] * eye.x - w.n[1] * eye.z > 0 !== !!w.near) o.userData.off = true, o.visible = false; });
    }
    fx.root.traverse(o => { if (o.userData.staged) { o.visible = true; o.userData.stride = 1 + Math.round(Math.abs(o.position.x)) % 2 * 2; } }); // people caught mid-trip
    const others = []; fx.root.traverse(o => { if (o.userData.spot === undefined && o.parent === fx.root && o.children.some(c => c.userData.part?.id === 'ghosts')) others.push(o); }); for (const o of others) o.removeFromParent(); // the app's other explorers are not the station's riders: they walk anywhere, through a doorway too
    const rings = []; fx.root.traverse(o => { if (o.geometry?.type === 'RingGeometry') rings.push(o); }); // markers under whoever is walking
    for (const o of rings) (o.parent.children.every(x => x.isMesh && !x.isSprite) ? o.parent : o).removeFromParent();
    fx.root.children.find(o => o.children.some(c => c.userData.person === 'you' || c.children.some(x => x.userData.person === 'you')))?.removeFromParent();
    if (at === 'outside') { fx.setLevel(null); t.y = r.z / 2; } else if (at === 'landing') { if (r.z > 0) fx.setCut(Math.max(...on.map(q => q.z)) + 10); else fx.setLevel(null); for (const q of [fx.parts.lid, fx.parts.entrances]) q?.group.removeFromParent(); } else fx.setCut(!hall && fx.openFor(r) < r.z + 11 ? fx.openFor(r) : r.z + (r.z > 0 ? 9 : 13)); // under a floor close above; else under the canopy of an elevated platform, or over the walls
    const dir = fx.overview.dir.clone().applyAxisAngle(fx.overview.dir.clone().set(0, 1, 0), turn * Math.PI / 180); dir.y *= low;
    if (look) { t.set(look[0], look[2], -look[1]); if (cut === null) fx.setLevel(null); else fx.setCut(cut ?? look[2] + 9); }
    // a station's wall that stands before a way down or the turnstiles is cut at the sill along them: out of what lies in that box, nothing is drawn
    // so is a platform's end wall where a hall hides all but a few feet of it: a post that holds up nothing
    { const e = dir.clone().applyQuaternion(fx.root.quaternion.clone().invert()), shells = new Set(fx.nav.rooms.map(r => r.id)); fx.root.traverse(o => { const w = o.userData.wall; if (w && o.geometry.parameters?.width && !shells.has(o.userData.part?.id) && Math.max(o.geometry.parameters.width, o.geometry.parameters.depth) < 9) o.userData.wall = { ...w, n: [e.x, -e.z] }; }); }
    if (bare.length) {
      // so is a stub of a hall's own wall, too short to be more than a post before the foot of the stair
      // (nor the piece beside a way in that hides its foot from the eye)
      const e = dir.clone().applyQuaternion(fx.root.quaternion.clone().invert()), hides = (o, w) => fx.nav.rooms.some(r => { if (!r.ramp || r.turn || Math.max(r.ramp.z0, r.ramp.z1) !== 0) return false; const k = r.ramp.axis === 'u' ? 0 : 1, uv = [o.position.x, -o.position.z], to = [e.x, -e.z][1 - k];
        return w.n[k] && [k, k + 2].some(i => Math.abs(r.rect[i] - uv[k]) < 1) && (uv[1 - k] - (r.rect[1 - k] + r.rect[3 - k]) / 2) * to > 0; });
      fx.root.traverse(o => { const w = o.userData.wall; if (w && bare.some(b => b.id === o.userData.part?.id) && Math.max(o.geometry.parameters.width, o.geometry.parameters.depth) < (hides(o, w) ? 12 : 6.5)) {
        const n = [e.x, -e.z]; o.userData.wall = { ...w, n }; const { width, depth } = o.geometry.parameters; // and what hangs on it goes with it
        const k = w.n[0] ? 1 : 0, at = k ? -o.position.z : o.position.x, half = (k ? depth : width) / 2, on = p => Math.abs(p[k] - at) < half && Math.abs(p[1 - k] - (k ? o.position.x : -o.position.z)) < 2;
        fx.root.traverse(q => {
          const m = q.userData.wallN, hung = q.userData.hung; if (!hung || m[0] !== w.n[0] || m[1] !== w.n[1] || q.userData.part?.id !== o.userData.part.id || !hung.some(on)) return;
          if (hung.every(on)) { q.userData.wallN = n; return; }
          // one mesh holds every picture on that side: those on the low piece are cut out of it
          for (const x of [q, ...q.children]) if (x.isMesh) { const was = [x.material].flat(), now = was.map(a => { const c = a.clone(); c.clippingPlanes = [[at - half, -1], [at + half, 1]].map(([d, s]) => { const pl = was[0].clippingPlanes[0].clone(); pl.normal.set(k ? 0 : s, 0, k ? -s : 0); pl.constant = -s * d; return pl.applyMatrix4(fx.root.matrixWorld); }); c.clipIntersection = true; return c; }); x.material = Array.isArray(x.material) ? now : now[0]; }
        });
      } });
      const toEye = dir.clone().normalize().applyQuaternion(fx.root.quaternion.clone().invert()), own = []; fx.root.traverse(o => { if (o.isMesh && o.userData.station) own.push(o); });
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
        if (piece) { const k = 1 - x.c; if (piece[k + 2] - x.b < 45) x.b = Math.max(x.b, Math.min(s.rect[k + 2], piece[k + 2] + 5)); if (x.a - piece[k] < 45) x.a = Math.min(x.a, Math.max(s.rect[k], piece[k] - 5)); } // nor does it stand up again for the last few feet of a picture
        const halls = fx.nav.rooms.filter(r => r.fare?.length && !r.poly), [from, to] = [0, 1].map(i => { const e = i ? x.b : x.a, out = 2 * i - 1; return e + out * (halls.some(r => Math.abs(r.rect[1 - x.c + 2 * i] - e) < 0.1) ? -0.06 : 2); }).map((e, i) => { const w = on.find(w => !w.userData.wall.bare && w.userData.wall.bay && run(w)[0] < e && run(w)[1] > e), [o, bay] = w?.userData.wall.bay || []; return !w || piece && (i ? e > piece[3 - x.c] : e < piece[1 - x.c]) || halls.some(r => Math.abs(r.rect[1 - x.c + 2 * i] - (i ? x.b : x.a)) < 0.1) ? e : Math.abs((((e - o) / bay) % 1 + 1) % 1 - 0.5) * bay > 6 ? e : o + bay * (i ? Math.floor((e - o) / bay) : Math.ceil((e - o) / bay)); }); // or short of a name it would slice
        // the cut has a face of its own, along its top and up the end of what still stands
        const top = x.z + 3.5, cut = [];
        for (const w of on) {
          const [a, b] = run(w), lo = Math.max(a, from), hi = Math.min(b, to), H = w.userData.wall.H, y0 = w.position.y, thick = x.c ? w.geometry.parameters.depth : w.geometry.parameters.width; if (hi - lo < 0.1 || y0 + H < top || w.userData.wall.n[0] * toEye.x - w.userData.wall.n[1] * toEye.z > 0) continue; // one that stands towards the eye is lowered whole (complex.js walls)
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
      const first = o.userData.stub(3.5); first.layers.enable(1); o.parent.add(first); // inked like the rest (layer 1)
      for (const [x] of stubs) if (x.userData.part?.id === o.userData.part.id) { stubs.delete(x); x.removeFromParent(); }
    }
    for (const [o, z] of stubs) for (const m of [o.material].flat()) if (m.clippingPlanes?.length) { const p = m.clippingPlanes[0].clone(); p.normal.set(0, -1, 0); p.constant = z; m.clippingPlanes = [...m.clippingPlanes, p]; }
    // the last foot or two of a slanted wall that the near cut leaves is a post with no wall: left out; the short one it was joined to would stand as a blade before the stairs: lowered like those toward the eye
    if (piece) { const e = dir.clone().applyQuaternion(fx.root.quaternion.clone().invert()), near = [0, 1].map(k => [e.x, -e.z][k] > 0 ? k + 2 : k), polys = new Set(fx.nav.rooms.filter(r => r.poly).map(r => r.id));
      fx.root.updateMatrixWorld(true); const inv = fx.root.matrixWorld.clone().invert();
      const walls = []; fx.root.traverse(o => { if (!o.userData.wall || !polys.has(o.userData.part?.id) || !o.geometry) return; o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox.clone().applyMatrix4(inv.clone().multiply(o.matrixWorld)), q = [b.min.x, -b.max.z, b.max.x, -b.min.z], s = [0, 1, 2, 3].map(i => Math[i < 2 ? 'max' : 'min'](q[i], piece[i])); if (s[0] < s[2] && s[1] < s[3]) walls.push({ o, q, long: Math.max(s[2] - s[0], s[3] - s[1]) }); });
      const posts = walls.filter(({ q, long }) => long < 5 && near.some(i => (i < 2 ? q[i] < piece[i] : q[i] > piece[i]))); for (const { o } of posts) o.userData.off = true, o.visible = false;
      const like = walls.find(x => x.o.scale.y < 1), set = new Set(posts), by = (p, w) => p !== w && [0, 1].every(k => p.q[k] < w.q[k + 2] + 5 && p.q[k + 2] > w.q[k] - 5), lower = w => { const k = w.o.userData.wall; w.o.userData.wall = { ...k, n: [e.x, -e.z] }; w.o.scale.y = Math.min(1, 3.5 / k.H); if (like) w.o.material[2].color.copy(like.o.material[2].color); set.add(w); };
      for (const w of walls) { const { n } = w.o.userData.wall; if (n[0] * e.x - n[1] * e.z > 0) set.add(w); } // and so is any short one next to a low one: a jagged edge stands low all along
      for (let more = true; more;) { more = false; for (const w of walls) if (!set.has(w) && Math.max(w.q[2] - w.q[0], w.q[3] - w.q[1]) < 25 && [...set].some(p => by(p, w))) { lower(w); more = true; } } }
    // nobody is sliced by a piece of sidewalk that floats before them
    const eye = dir.clone().normalize().applyQuaternion(fx.root.quaternion.clone().invert()), slabs = []; fx.root.traverse(o => { if (o.userData.piece && o.isMesh && !o.isSprite && o.visible && o.geometry && !o.isLineSegments2) slabs.push(o); });
    fx.root.updateMatrixWorld(true); const sight = __nyt.ray, toEye3 = eye.clone().transformDirection(fx.root.matrixWorld), behind = p => { sight.set(fx.root.localToWorld(p.clone()).addScaledVector(toEye3, 0.5), toEye3); return sight.intersectObjects(slabs, false).length > 0; };
    fx.root.traverse(o => { if (clear.includes(o.userData.part?.id) || clear.includes(o.userData.spot?.room)) o.userData.off = true, o.visible = false; }); // `clear`: a room the frame would slice is left out whole
    // and the wall it came through is closed: the piece beside the way in runs on across it
    for (const r of fx.nav.rooms) if (r.ramp && clear.includes(r.id)) {
      const k = r.ramp.axis === 'u' ? 0 : 1, low = Math.min(r.ramp.z0, r.ramp.z1), q = fx.nav.rooms.find(q => !q.ramp && q.fare?.length && !q.poly && Math.abs(q.z - low) < 1 && r.rect[1 - k] < q.rect[3 - k] && r.rect[3 - k] > q.rect[1 - k] && [r.rect[k] - q.rect[k + 2], r.rect[k + 2] - q.rect[k]].some(d => Math.abs(d) < 0.6)); if (!q || clear.includes(q.id)) continue;
      const far = Math.abs(r.rect[k] - q.rect[k + 2]) < 0.6, at = q.rect[far ? k + 2 : k] + (far ? 0.6 : -0.6), pos = o => (k ? -o.position.z : o.position.x), beside = []; fx.root.traverse(o => { const w = o.userData.wall; if (w && o.userData.part?.id === q.id && w.n[k] && Math.abs(pos(o) - at) < 0.3) beside.push(o); });
      const size = o => (k ? o.geometry.parameters.width : o.geometry.parameters.depth) / 2, mid = o => (k ? o.position.x : -o.position.z), e0 = q.rect[1 - k], e1 = q.rect[3 - k], corner = o => mid(o) - size(o) < e0 + 0.1 || mid(o) + size(o) > e1 - 0.1;
      const [one, two] = [...beside].sort((x, y) => mid(x) - mid(y)); // a piece each side of the way in: the first, with its mitred corner, is drawn out over the second
      if (beside.length === 2 && mid(one) + size(one) < r.rect[1 - k] + 0.7 && mid(two) - size(two) > r.rect[3 - k] - 0.7) {
        const P = one.geometry.attributes.position, ax = k ? 'X' : 'Z', by = (mid(two) + size(two) - mid(one) - size(one)) * (k ? 1 : -1), end = size(one) * (k ? 1 : -1);
        for (let i = 0; i < P.count; i++) { const x = P[`get${ax}`](i); if (Math.sign(x) === Math.sign(end)) P[`set${ax}`](i, x + by); } P.needsUpdate = true; two.removeFromParent(); continue;
      }
      const w = beside.sort((x, y) => corner(x) - corner(y) || size(y) - size(x))[0]; if (!w) continue; const { width, height, depth } = w.geometry.parameters, a0 = mid(w) - size(w), b0 = mid(w) + size(w), a = Math.min(a0, Math.max(e0, r.rect[1 - k])), b = Math.max(b0, Math.min(e1, r.rect[3 - k])), c = (a + b) / 2, g = new w.geometry.constructor(k ? b - a : width, height, k ? depth : b - a);
      g.translate(0, height / 2, 0); w.geometry = g; if (k) w.position.x = c; else w.position.z = -c;
      for (const o of beside) if (o !== w && mid(o) > a - 0.1 && mid(o) < b + 0.1) o.removeFromParent(); // the short pieces between ways in that it now covers
      // where the way in took the corner, the other wall turns it
      for (const [end, was, now] of [[e0, a0, a], [e1, b0, b]]) if (Math.abs(now - end) < 0.1 && Math.abs(was - end) > 0.1) fx.root.traverse(o => {
        const x = o.userData.wall; if (!x || o.userData.part?.id !== q.id || !x.n[1 - k] || Math.abs((k ? o.position.x : -o.position.z) - end) > 0.7) return;
        const m = pos(o), L = k ? o.geometry.parameters.depth : o.geometry.parameters.width; if (Math.abs(m + (far ? L : -L) / 2 - (at - (far ? 0.6 : -0.6))) > 0.1) return;
        const s = (L + 1.2) / L, n = m + (far ? 0.6 : -0.6); if (k) { o.scale.z = s; o.position.z = -n; } else { o.scale.x = s; o.position.x = n; }
      });
    }
    const up = eye.clone().set(0, 1, 0), across = up.clone().cross(eye).normalize(), rise = eye.clone().cross(across);
    if (slabs.length) for (const o of people) if ([0.5, 3, 6].some(h => behind(o.position.clone().setY(o.position.y + h)))) { o.userData.off = true; o.visible = false; }
    // nor by the edge of the picture: whoever stands across it is left out, and so is any sign, poster, bin or bench
    const half = ft / 2;
    for (const o of people) { const d = o.position.clone().sub(t), x = d.dot(across), y = d.dot(rise), h = 6 * rise.y; if (Math.abs(Math.abs(x) - half) < 1.6 || y < -half && y + h > -half || y < half && y + h > half) o.userData.off = true, o.visible = false; }
    // `piece`: [u0, v0, u1, v1] ft of the station, lifted out whole: cut clean through on every side, its solids white inside
    __nyt.renderer.clippingPlanes = [];
    if (piece) {
      // everyone waiting is on the platform yet: the train has only now come in
      for (const r of fx.riders) r.step = () => {};
      for (const { train: tr } of fx.parts.trains) { tr.phase = 'held'; tr.low = tr.stop; for (const c of tr.cars) for (const o of Object.values(c.open)) o.userData.off = true, o.visible = false; } // every train stands at its stop: one left to run would pull out while the picture is drawn
      // and those of the whole platform gather where the picture is, one to every 4 ft while there is room, each behind the yellow edge, clear of what stands there and 5.5 ft from the next
      const hit2 = (q, o) => o.position.x > q[0] && o.position.x < q[2] && -o.position.z > q[1] && -o.position.z < q[3];
      const [pu0, pv0, pu1, pv1] = piece, hit = ([a, b, c, d], u, v, m) => u > a - m && u < c + m && v > b - m && v < d + m;
      // on one floor nobody is there twice, nobody is stopped in the mouth of a turnstile, and whoever is on the way walks
      const met = {}, seen = { on: (id, l) => (met[id] ||= new Set()).has(l), add: (id, l) => (met[id] ||= new Set()).add(l), any: l => Object.values(met).some(s => s.has(l)) }, inHall = o => fx.nav.byId.get(o.userData.spot.room)?.fare;
      // whoever is on a flight counts on both floors it joins
      for (const o of people) { const q = fx.nav.byId.get(o.userData.spot.room); if (q?.ramp && o.visible && hit2(piece, o)) for (const r of fx.nav.rooms) if (!r.ramp && [q.ramp.z0, q.ramp.z1].some(z => Math.abs(z - r.z) < 1)) seen.add(r.id, o.children[0].userData.look.id); }
      // and the wide gate's own way, 14 ft before and behind it, is left to whoever needs it
      const wideway = (r, u, v) => r.fare.some(f => { if (f.line) return false; let at = f.from; const [x, y] = f.axis === 'u' ? [u, v] : [v, u]; return f.devices.some(([id, n]) => { const a = at; at += n * 3; return !/turnstile/.test(id) && Math.abs(y - f.at) < 14 && x > a - 6 && x < at + 6; }); });
      for (const o of people.filter(inHall)) if (hit2(piece, o) && !o.children[0].userData.look.seated && wideway(fx.nav.byId.get(o.userData.spot.room), o.position.x, -o.position.z)) o.userData.off = true, o.visible = false;
      for (const o of people.filter(inHall).sort((a, b) => !!b.userData.paying - !!a.userData.paying)) { const l = o.children[0].userData.look; if (o.userData.staged && !o.userData.paying || seen.on(o.userData.spot.room, l.id)) o.userData.off = true, o.visible = false; else if (hit2(piece, o)) { seen.add(o.userData.spot.room, l.id); if (!l.stays && !l.seated) o.userData.stride = 1 + Math.round(Math.abs(o.position.x)) % 2 * 2; } }
      // a train `out`: [track, where its near end is], pulling out of the picture; none of it past the end wall
      for (const [id, end] of out) for (const x of fx.parts.trains.filter(x => x.train.t.id === id)) { const tr = x.train, k = tr.t.axis === 'v' ? 1 : 0, sh = fx.spec.shells.find(s => s.line === tr.t.line), to = [eye.x, -eye.z][k] > 0; tr.phase = 'held'; if (end === 'in') { const s = to ? 1 : -1, l = Math.min(...tr.cars.map(c => c.b - c.a)), at = piece[to ? k + 2 : k] - s * (4 + l); tr.low = to ? at : at - tr.L; continue; } // coming in from the front: one car of it, its nose clear of the hall behind
        tr.low = to ? end - tr.L : end; { const wall = to ? sh.rect[k] + 2 : sh.rect[k + 2] - 2, last = to ? tr.cars.reduce((a, c) => (c.a > a.a ? c : a)) : tr.cars.reduce((a, c) => (c.b < a.b ? c : a)), in4 = to ? piece[k] < wall : piece[k + 2] > wall, d = to ? wall - tr.low - last.a : wall - tr.low - last.b; if (in4 && (to ? d > 0 : d < 0)) tr.low += d; } // at least a whole car of it shows
        for (const c of tr.cars) if (to ? tr.low + c.a < sh.rect[k] - 1 : tr.low + c.b > sh.rect[k + 2] + 1) c.mesh.userData.off = c.far.userData.off = true; }
      const elsewhere = () => people.filter(o => { const q = fx.nav.byId.get(o.userData.spot.room); return !q.ramp && !o.userData.outside && !o.userData.placed && !o.userData.staged && !hit2(piece, o); }); // riders of the parts left out
      // nor of a train's next car, where the cut is at the joint
      // and none is cut open toward the eye: one the cut would slice draws up until a car ends 4 ft inside it
      for (const x of fx.parts.trains) { const tr = x.train, k = tr.t.axis === 'v' ? 1 : 0, far = [eye.x, -eye.z][k] > 0, edge = far ? piece[k + 2] : piece[k], s = far ? 1 : -1; if (tr.phase === 'gone') continue;
        const c = tr.cars.find(c => tr.low + c.a < edge && tr.low + c.b > edge); if (c && (edge - tr.low - (far ? c.a : c.b)) * s > 5) { const ends = tr.cars.map(c => tr.low + (far ? c.b : c.a)), at = edge - 4 * s; tr.low += at - ends.reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a)); tr.phase = 'held'; }
        // and at the back a car that ends by the cut ends on its rails, its coupler with it
        { const sh = fx.spec.shells.find(s => s.line === tr.t.line)?.rect || piece, back = far ? Math.max(piece[k], sh[k]) : Math.min(piece[k + 2], sh[k + 2]), tail = tr.cars.map(c => tr.low + (far ? c.a : c.b)).sort((a, b) => Math.abs(a - back) - Math.abs(b - back))[0], d = back + 4 * s - tail; if (Math.abs(d) < 14 && !tr.cars.some(c => tr.low + d + c.a < edge && tr.low + d + c.b > edge && (edge - tr.low - d - (far ? c.a : c.b)) * s > 14)) tr.low += d; } // unless that would cut one open at the front
        for (const c of tr.cars) if (far ? tr.low + c.a > edge - 14 : tr.low + c.b < edge + 14) c.mesh.userData.off = c.far.userData.off = true;
        for (const c of tr.cars) if (far ? tr.low + c.b < piece[k] + 14 : tr.low + c.a > piece[k + 2] - 14) c.mesh.userData.off = c.far.userData.off = true; tr.wear = () => {}; } // nor a slice of one at the back. Dressed again now, as when the line's colours come in late, it would get its cut cars back
      // two who stand apart on the floor may still cover each other in the picture
      const covers = (r, u, v, at) => { const q = (x, y) => { const d = eye.clone().set(x, r.z, -y); return [d.dot(across), d.dot(rise)]; }, [a, b] = q(u, v); return at.some(([x, y]) => { const [c, d] = q(x, y); return Math.abs(a - c) < 3 && Math.abs(b - d) < 6.5; }); };
      const under = (poly, u, v) => poly.reduce((n, [a, b], i) => { const [c, d] = poly[(i + 1) % poly.length]; return n ^ (b > v !== d > v && u < a + (v - b) / (d - b) * (c - a)); }, 0); // a hall with slanted walls covers its outline, not its box
      const doors = r => { const got = []; fx.root.traverse(o => { const l = o.userData.lift; if (!l?.e || !(l.e.stops || []).some(z => Math.abs(z - r.z) < 1)) return; const u = o.position.x + l.e.u, v = l.e.v - o.position.z, w = l.side[1] === '1' ? 1 : -1, [a, c] = [0, w * 17].sort((x, y) => x - y); got.push(l.side[0] === 'u' ? [u + a, v - 5, u + c, v + 5] : [u - 5, v + a, u + 5, v + c]); }); return got; };
      const hallway = fx.nav.rooms.some(r => r.fare?.length && !r.poly && hit(piece, (r.rect[0] + r.rect[2]) / 2, (r.rect[1] + r.rect[3]) / 2, 20)); // with a wide gate in the picture, a wheelchair goes by it
      let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
      for (const r of fx.nav.rooms.filter(r => r.kind === 'platform' && hit(r.rect, (Math.max(pu0, r.rect[0]) + Math.min(pu1, r.rect[2])) / 2, (Math.max(pv0, r.rect[1]) + Math.min(pv1, r.rect[3])) / 2, 0))) {
        const b = [Math.max(pu0, r.rect[0]), Math.max(pv0, r.rect[1]), Math.min(pu1, r.rect[2]), Math.min(pv1, r.rect[3])], at = [], in4 = b.map((x, i) => x + (i < 2 ? 1 : -1) * (r.edge?.includes('uv'[i % 2] + (i > 1 ? 1 : 0)) ? 4 : 2)), n = Math.max(b[2] - b[0], b[3] - b[1]) / 4, keep = [...fx.keeps.get(r.id) || [], ...r.holes || [], ...fx.nav.rooms.filter(q => q.ramp).flatMap(q => [q.ramp.z0, q.ramp.z1].flatMap((z, i) => { if (Math.abs(z - r.z) > 1) return []; const k = q.ramp.axis === 'u' ? 0 : 1, f = [...q.rect]; f[k] = i ? q.rect[k + 2] : q.rect[k] - 12; f[k + 2] = i ? q.rect[k + 2] + 12 : q.rect[k]; f[1 - k] -= 7; f[3 - k] += 7; if (i) f[k] -= 5; else f[k + 2] += 5; return [f]; }))].filter(k => k[2] - k[0] > 0.01);
        if (in4[2] - in4[0] < 1 || in4[3] - in4[1] < 1) continue; // a strip of the next platform holds nobody
        keep.push(...doors(r)); // nor before an elevator
        for (const q of fx.nav.rooms) if (!q.ramp && Math.abs(q.z - r.z) < 1) for (const f of q.fare || []) if (!f.line) { const w = f.devices.reduce((n, [, k]) => n + k * 3, 0), k = [f.from - 1, f.at - 16, f.from + w + 1, f.at + 16]; keep.push(f.axis === 'u' ? k : [k[1], k[0], k[3], k[2]]); } // nor in the way of whoever comes through the gates
        for (const o of [...people.filter(o => o.userData.spot.room === r.id), ...elsewhere().filter(o => o.userData.spot.room !== r.id)].filter(o => !o.userData.staged && !o.userData.spot.run && !o.children[0].userData.look.stays && !(hallway && o.children[0].userData.look.seated))) { o.userData.spot.aboard = false; o.visible = false; const who = o.children[0].userData.look.id; if (seen.on(r.id, who)) { if (!o.userData.placed) o.userData.off = true; continue; } const spot = () => { let u = in4[0] + rnd() * (in4[2] - in4[0]), v = in4[1] + rnd() * (in4[3] - in4[1]), two = at.length && rnd() < 0.45; // two by two, now and then
            if (two) { const [x, y] = at[Math.floor(rnd() * at.length)], s = rnd() < 0.5 ? -3.4 : 3.4; u = x + across.x * s; v = y - across.z * s; if (!hit(in4, u, v, 0) || at.filter(([c, d]) => Math.hypot(c - u, d - v) < 8).length > 1) return null; }
            return (fx.nav.rooms.some(q => !q.ramp && q.kind !== 'street' && q.z > r.z + 4 && hit(q.rect, u, v, 2) && (!q.poly || under(q.poly, u, v))) || keep.some(q => hit(q, u, v, 1.5)) || at.some(([x, y]) => Math.hypot(x - u, y - v) < (two ? 3.3 : 5.5)) || covers(r, u, v, at)) ? null : [u, v]; };
          o.userData.again = () => { const q = spot(); if (q) { at.splice(at.findIndex(([x, y]) => x === o.position.x && y === -o.position.z), 1, q); o.position.set(q[0], r.z, -q[1]); } return q; }; // somewhere else, when it turns out something hides them there
          for (let k = 0; k < 200 && at.length < n && !o.visible; k++) { const q = spot(); if (!q) continue; const [u, v] = q; at.push(q); o.position.set(u, r.z, -v); o.visible = true; o.userData.off = false; o.userData.placed = true; seen.add(r.id, who); } if (!o.visible) o.userData.off = true; }
      }
      // nobody is put where a floor above hides them from the eye
      const roofed = (r, u, v) => fx.nav.rooms.some(q => { if (q.ramp || q.poly || q.kind === 'street' || q.z < r.z + 4 || clear.includes(q.id)) return false; return [0, 3.5, 7].some(d => [1, 5].some(h => { const t = (q.z - d - r.z - h) / eye.y, x = u + eye.x * t, y = v - eye.z * t; return t > 0 && hit(q.rect, x, y, 0) && hit(piece, x, y, 0); })); }); // (a platform is 7 ft deep with its track bed)
      // and in the hall people are on their way: from the street to the gates, from the gates to a platform, or back
      const bare = (r, m, walls) => (u, v) => u > Math.max(pu0, r.rect[0]) + 2 && u < Math.min(pu1, r.rect[2]) - 2 && v > Math.max(pv0, r.rect[1]) + 2 && v < Math.min(pv1, r.rect[3]) - 2 && !walls.some(q => hit(q, u, v, m));
      for (const r of fx.nav.rooms.filter(r => r.fare?.length && !r.poly && hit(r.rect, (Math.max(pu0, r.rect[0]) + Math.min(pu1, r.rect[2])) / 2, (Math.max(pv0, r.rect[1]) + Math.min(pv1, r.rect[3])) / 2, 0))) {
        const walls = [...(fx.keeps.get(r.id) || []).filter(k => !k.floor && k[2] - k[0] > 0.01), ...doors(r)], ok = bare(r, 1.5, walls), rows = r.fare.filter(f => !f.line), toward = f => f.at * (f.axis === 'u' ? -eye.z : eye.x), f = rows.filter(f => { const k = f.axis === 'u' ? 1 : 0; return f.at > piece[k] && f.at < piece[k + 2]; }).sort((a, b) => toward(b) - toward(a))[0] || rows[0]; if (!f) continue; // the row nearest the eye: one behind it may be hidden
        const gate = k => (f.axis === 'u' ? [f.from + k, f.at] : [f.at, f.from + k]), wide = f.devices.reduce((n, [id, k]) => n + (id === 'turnstile' ? k * 3 : 0), 0), c = f.axis === 'u' ? 1 : 0;
        const foot = q => { const k = q.ramp.axis === 'u' ? 0 : 1, e = Math.abs(q.ramp.z0 - r.z) < 1 ? q.rect[k] : q.rect[k + 2], m = (q.rect[1 - k] + q.rect[3 - k]) / 2; return k ? [m, e] : [e, m]; };
        const ends = fx.nav.rooms.filter(q => q.ramp && !clear.includes(q.id) && [q.ramp.z0, q.ramp.z1].some(z => Math.abs(z - r.z) < 1) && hit([r.rect[0], r.rect[1], r.rect[2], r.rect[3]], ...foot(q), 1) && hit(piece, ...foot(q), 8)).map(foot); // (one that starts just past the cut is still where they come from)
        const spare = [...people.filter(o => inHall(o) && !o.userData.staged), ...elsewhere()].filter(o => !o.children[0].userData.look.stays), at = people.filter(o => o.visible && o.userData.spot.room === r.id && hit2(piece, o)).map(o => [o.position.x, -o.position.z]);
        // whoever uses a wheelchair goes by the wide gate
        { let g = f.from; for (const [id, k] of f.devices) { if (!/turnstile/.test(id)) { g += k * 1.5; break; } g += k * 3; }
          const o = spare.find(o => o.children[0].userData.look.seated && !seen.on(r.id, o.children[0].userData.look.id)), q = [9, -9].map(d => (c ? [g, f.at + d] : [f.at + d, g])).find(([u, v]) => ok(u, v) && !covers(r, u, v, at));
          if (o && q) { const d = c ? [0, f.at - q[1]] : [f.at - q[0], 0]; seen.add(r.id, o.children[0].userData.look.id); at.push(q); o.position.set(q[0], r.z, -q[1]); o.rotation.y = Math.atan2(d[0], -d[1]); Object.assign(o.userData, { placed: true, off: false }); o.visible = true; } }
        for (let k = 0, n = 0; k < 1200 && n < (Math.min(pu1, r.rect[2]) - Math.max(pu0, r.rect[0])) * (Math.min(pv1, r.rect[3]) - Math.max(pv0, r.rect[1])) / 100 && ends.length; k++) {
          const a = ends[Math.floor(rnd() * ends.length)], b = gate(1.5 + Math.floor(rnd() * wide / 3) * 3), s = 0.12 + rnd() * 0.7, u = a[0] + (b[0] - a[0]) * s + (rnd() - 0.5) * 20, v = a[1] + (b[1] - a[1]) * s + (rnd() - 0.5) * 20; // round what stands between
          if (!ok(u, v) || roofed(r, u, v) || wideway(r, u, v) || Math.abs([u, v][c] - f.at) < 7 || ends.some(e => Math.hypot(u - e[0], v - e[1]) < 11) || at.some(([x, y]) => Math.hypot(x - u, y - v) < 6) || covers(r, u, v, at)) continue;
          const free = o => !seen.on(r.id, o.children[0].userData.look.id) && !o.userData.placed, o = spare.find(o => free(o) && !seen.any(o.children[0].userData.look.id)) || spare.find(free); if (!o) break; // someone new to the whole picture first
          const back = rnd() < 0.4 ? -1 : 1; seen.add(r.id, o.children[0].userData.look.id); n++; at.push([u, v]); o.position.set(u, r.z, -v); o.rotation.y = Math.atan2(back * (b[0] - a[0]), -back * (b[1] - a[1])); Object.assign(o.userData, { placed: true, off: false, stride: 1 + n % 2 * 2 }); o.visible = true;
        }
      }
      // a great hall, or one with no gates of its own: its riders stand about, one to every 220 sq ft the picture shows
      for (const r of fx.nav.rooms.filter(r => r.kind === 'mezzanine' && (r.poly || !r.fare?.length) && !clear.includes(r.id))) {
        const b = [Math.max(pu0, r.rect[0]), Math.max(pv0, r.rect[1]), Math.min(pu1, r.rect[2]), Math.min(pv1, r.rect[3])], on = (u, v) => !r.poly || r.poly.reduce((n, [x, y], i, l) => { const [c, d] = l[(i + 1) % l.length]; return (y > v) !== (d > v) && u < (c - x) * (v - y) / (d - y) + x ? !n : n; }, false); if (b[2] < b[0] || b[3] < b[1]) continue;
        const walls = [...fx.keeps.get(r.id) || [], ...r.holes || [], ...doors(r), ...fx.nav.rooms.filter(q => q.ramp && Math.max(q.ramp.z0, q.ramp.z1) > r.z - 1 && Math.min(q.ramp.z0, q.ramp.z1) < r.z + 7).map(q => q.rect)], ok = bare(r, 3, walls), at = people.filter(o => o.visible && o.userData.spot.room === r.id && hit2(piece, o)).map(o => [o.position.x, -o.position.z]), lines = (r.fare || []).filter(f => f.line).map(f => f.line);
        if (!r.fare) for (const o of people) if (o.visible && o.userData.spot.room === r.id && hit2(piece, o) && !o.userData.placed) { const l = o.children[0].userData.look.id; if (seen.on(r.id, l)) o.userData.off = true, o.visible = false; else seen.add(r.id, l); }
        const nearGate = (u, v) => lines.some(([x, y, c, d]) => { const l = Math.hypot(c - x, d - y), t = Math.max(0, Math.min(1, ((u - x) * (c - x) + (v - y) * (d - y)) / (l * l))); return Math.hypot(u - x - t * (c - x), v - y - t * (d - y)) < 6; });
        for (let k = 0, n = at.length; k < 3000 && n < (b[2] - b[0]) * (b[3] - b[1]) / 220; k++) { const u = b[0] + rnd() * (b[2] - b[0]), v = b[1] + rnd() * (b[3] - b[1]); if (!on(u, v) || [[3, 0], [-3, 0], [0, 3], [0, -3]].some(([x, y]) => !on(u + x, v + y)) || !ok(u, v) || nearGate(u, v) || at.some(([x, y]) => Math.hypot(x - u, y - v) < 6) || covers(r, u, v, at)) continue;
          const o = elsewhere().find(o => !o.children[0].userData.look.stays && !seen.any(o.children[0].userData.look.id)) || elsewhere().find(o => !o.children[0].userData.look.stays && !seen.on(r.id, o.children[0].userData.look.id)); if (!o) break;
          seen.add(r.id, o.children[0].userData.look.id); at.push([u, v]); o.position.set(u, r.z, -v); o.rotation.y = rnd() * 6.28; Object.assign(o.userData, { placed: true, off: false, stride: 1 + n % 2 * 2 }); o.visible = true; n++; }
      }
      // the tops of things keep quiet: an elevator's roof is pale, and a column cut short shows its cut
      let tint; fx.root.traverse(o => { tint ||= [o.material].flat()[0]?.color; });
      const tops = (o, color) => { const { normal: n, color: c, position: p } = o.geometry.attributes; o.geometry.computeBoundingBox(); const high = o.geometry.boundingBox.max.y - 0.7, to = tint.clone().set(color); if (c) { for (let i = 0; i < c.count; i++) if (n.getY(i) > 0.9 && p.getY(i) > high) c.setXYZ(i, to.r, to.g, to.b); c.needsUpdate = true; } };
      fx.root.traverse(o => { if (!o.isMesh || !o.geometry.attributes.normal) return; if (o.userData.lift || o.parent.userData.lift || /^Street landing/.test(o.userData.info?.t || '')) tops(o, '#c9cfd6'); else if (o.isInstancedMesh && /column/i.test(o.userData.info?.t || '')) tops(o, '#fbfaf7'); });
      // the street's name, lettered on its own roadway: [name, which lane line it takes the place of]
      if (street) fx.root.traverse(o => { const q = o.userData.road; if (!q || !o.visible || street.done) return; street.done = true;
        let map, plane; fx.root.traverse(x => { if (x.isMesh && x.geometry.type === 'PlaneGeometry' && x.material.map) { map ||= x.material; plane ||= x.geometry.constructor; } });
        const k = document.createElement('canvas'), g = k.getContext('2d'); k.width = 18 * 48; k.height = 4.6 * 48; g.fillStyle = q.color; g.fillRect(0, 0, k.width, k.height); g.fillStyle = '#f6f3ec'; g.font = `800 ${4.6 * 48}px Archivo, Helvetica, Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(street[0], k.width / 2, k.height * 0.54);
        const m = map.clone(); m.map = map.map.clone(); m.map.image = k; m.map.needsUpdate = true; const s = new o.constructor(new plane(18, 4.6), m), at = q.from + 6 + 12 * street[1];
        { const P = o.geometry.attributes.position; for (let i = 0; i < P.count; i++) if (Math.abs((q.k ? -P.getZ(i) : P.getX(i)) - at) < 9.1) P.setY(i, q.z - 1); P.needsUpdate = true; } // the lines it replaces
        // flat on the road, its letters' tops away from the sidewalk
        s.rotation.set(-Math.PI / 2, 0, q.k ? (q.out > 0 ? -Math.PI / 2 : Math.PI / 2) : (q.out > 0 ? 0 : Math.PI)); s.position.set(q.k ? q.m : at, q.z, -(q.k ? at : q.m)); s.layers.set(0); // paint, not a thing: no outline
        fx.root.add(s); });
      // the light falls from the street: each floor under another sits a little deeper in it
      { const floors = [...new Set(fx.nav.rooms.filter(r => !r.ramp && !r.poly && r.kind !== 'street').map(r => r.z))].sort((a, b) => b - a), made = new Map();
        fx.root.updateMatrixWorld(true); fx.root.traverse(o => { if (!o.isMesh || o.isLineSegments2 || o.userData.poche || !o.geometry.attributes.position || people.some(p => p === o.parent)) return; o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox, top = fx.root.worldToLocal(o.localToWorld(b.max.clone())).y, n = floors.findIndex((z, i) => i && top < floors[i - 1] - 0.5 && top > z - 20); if (n < 1) return;
          const dim = m => { if (!m?.color) return m; const key = m.uuid + n; if (!made.has(key)) { const c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; c.clippingPlanes = m.clippingPlanes; c.color.r *= 0.88; c.color.g *= 0.9; c.color.b *= 0.95; made.set(key, c); } return made.get(key); };
          o.material = Array.isArray(o.material) ? o.material.map(dim) : dim(o.material); }); }
      // the railing that shuts a fare line is drawn as dark as its gates' outline, or they seem to stand loose
      fx.root.traverse(o => { if (!/^Fare.*railing$/.test(o.userData.info?.t || '')) return; o.traverse(m => { if (!m.material?.color || m.userData.inked) return; m.userData.inked = true; const c = m.material = m.material.clone(); c.color.multiplyScalar(0.3); if (c.linewidth) c.linewidth *= 1.5; }); });
      // what the cut would slice of the small things goes whole: a poster, a booth; and so does a foot of railing left between a gate and a wall
      { const inv = fx.root.matrixWorld.clone().invert(), fam = new Set(['sign', 'amenity', 'wall_art', 'kiosk', 'bench', 'bin'].flatMap(f => Object.values(fx.spec.types[f] || {}).map(x => x.name)));
        const box = o => { const b = [1e9, 1e9, -1e9, -1e9]; o.traverse(m => { if (!m.isMesh || m.isInstancedMesh || !m.geometry.attributes.position) return; m.geometry.computeBoundingBox(); const q = m.geometry.boundingBox.clone().applyMatrix4(inv.clone().multiply(m.matrixWorld)); b[0] = Math.min(b[0], q.min.x); b[1] = Math.min(b[1], -q.max.z); b[2] = Math.max(b[2], q.max.x); b[3] = Math.max(b[3], -q.min.z); }); return b; };
        const cutAt = b => [0, 1, 2, 3].find(i => piece[i] > b[i % 2] + 0.1 && piece[i] < b[i % 2 + 2] - 0.1), hide = o => { o.userData.off = true; o.visible = false; }, tops = [];
        fx.root.updateMatrixWorld(true); fx.root.traverse(o => { const name = o.userData.info?.t; if ((fam.has(name) || /^Fare.*railing$/.test(name)) && o.parent.userData.info?.t !== name) tops.push(o); });
        for (const o of tops) { const b = box(o), own = o.children.filter(c => c.userData.info?.t === o.userData.info.t); if (!fam.has(o.userData.info.t)) { if (Math.max(b[2] - b[0], b[3] - b[1]) < 1.6) hide(o); continue; }
          const i = cutAt(b); if (i === undefined) continue; if (!own.length) { hide(o); continue; }
          // the frames of one wall are one mesh: it ends before the picture the cut goes through
          for (const c of own) { const q = box(c), e = cutAt(q); if (e === undefined) continue; hide(c); c.userData.cutOut = true; const k = e % 2, s = e < 2 ? 1 : -1, at = (e < 2 ? q[k + 2] : q[k]) + s * 0.6;
            o.material = [o.material].flat().map(m => { const n = m.clone(); n.onBeforeCompile = m.onBeforeCompile; n.customProgramCacheKey = m.customProgramCacheKey; const pl = [own[0].material].flat()[0].clippingPlanes?.[0]?.clone() || m.clippingPlanes?.[0]?.clone(); if (!pl) return m; pl.normal.set(k ? 0 : s, 0, k ? -s : 0); pl.constant = -s * at; n.clippingPlanes = [...m.clippingPlanes || [], pl.applyMatrix4(fx.root.matrixWorld)]; n.clipIntersection = false; return n; }); if (o.material.length === 1) o.material = o.material[0]; } } }
      // where a hall's floor runs on into a platform's there is no line between them, over or under the slab
      for (const o of (() => { const l = []; fx.root.traverse(o => { if (o.isLineSegments2 && o.geometry.attributes.instanceStart) l.push(o); }); return l; })()) { const r = fx.nav.byId.get(o.userData.part?.id || o.parent?.userData.part?.id); if (!r || r.ramp || r.poly) continue;
        const A = o.geometry.attributes.instanceStart, B = o.geometry.attributes.instanceEnd; for (const q of fx.nav.rooms) if (q !== r && !q.ramp && !q.poly && q.kind !== 'street' && Math.abs(q.z - r.z) < 0.1) for (const k of [0, 1]) for (const [x, y] of [[r.rect[k], q.rect[k + 2]], [r.rect[k + 2], q.rect[k]]]) { if (Math.abs(x - y) > 0.2) continue; const lo = Math.max(r.rect[1 - k], q.rect[1 - k]), hi = Math.min(r.rect[3 - k], q.rect[3 - k]); if (hi - lo < 1) continue;
          const uv = (P, i) => [P.getX(i) + o.position.x, -P.getZ(i) - o.position.z, P.getY(i) + o.position.y]; for (let i = 0; i < A.count; i++) { const a = uv(A, i), b = uv(B, i); if (Math.abs(a[k] - x) > 0.3 || Math.abs(b[k] - x) > 0.3 || [a, b].some(p => p[2] > r.z + 0.3 || p[2] < r.z - 1.8)) continue; const [m, n] = [a[1 - k], b[1 - k]].sort((c, d) => c - d); if (n < lo || m > hi) continue; B.setXYZ(i, A.getX(i), A.getY(i), A.getZ(i)); A.data.needsUpdate = true; } } }
      // nor the pen's own, between two things: to the picture they are one floor (render/outline.js `sid`)
      __nyt.scene.userData.join = false; let sid = 64000;
      for (const r of fx.nav.rooms) if (r.fare?.length && !r.ramp && !r.poly) { const q = fx.nav.rooms.find(q => q.kind === 'platform' && !q.poly && Math.abs(q.z - r.z) < 0.1 && [0, 1].some(k => [q.rect[k] - r.rect[k + 2], r.rect[k] - q.rect[k + 2]].some(d => Math.abs(d) < 0.2) && q.rect[1 - k] < r.rect[3 - k] && q.rect[3 - k] > r.rect[1 - k])); if (!q) continue;
        sid++; fx.root.traverse(o => { if (!o.isMesh || o.isInstancedMesh || ![r.id, q.id].includes(o.userData.part?.id)) return; o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox, w = o.userData.part.id === r.id ? r : q; if (Math.abs(b.max.y + o.position.y - w.z) < 0.05 && Math.abs(b.max.x - b.min.x - w.rect[2] + w.rect[0]) < 0.5 && Math.abs(b.max.z - b.min.z - w.rect[3] + w.rect[1]) < 0.5) o.userData.sid = sid; }); }
      // a machine that stands behind the booth shows as a scrap of its top: left out
      { const inv = fx.root.matrixWorld.clone().invert(), names = f => new Set(Object.values(fx.spec.types.amenity || {}).filter(x => f.test(x.id)).map(x => x.name)), [B, M] = [names(/booth/), names(/vending/)], got = [[], []];
        const seen = o => { const r = [1e9, 1e9, -1e9, -1e9]; let far = -1e9; o.traverse(m => { if (!m.isMesh || !m.geometry.attributes.position) return; m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox; for (let i = 0; i < 8; i++) { const p = eye.clone().set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(inv.clone().multiply(m.matrixWorld)), x = p.dot(across), y = p.dot(rise); r[0] = Math.min(r[0], x); r[1] = Math.min(r[1], y); r[2] = Math.max(r[2], x); r[3] = Math.max(r[3], y); far = Math.max(far, p.dot(eye)); } }); return { o, r, far }; };
        fx.root.traverse(o => { const n = o.userData.info?.t, i = B.has(n) ? 0 : M.has(n) ? 1 : -1; if (i >= 0 && o.parent.userData.info?.t !== n && o.visible) got[i].push(seen(o)); });
        for (const m of got[1]) if (got[0].some(b => { const w = Math.min(b.r[2], m.r[2]) - Math.max(b.r[0], m.r[0]), h = Math.min(b.r[3], m.r[3]) - Math.max(b.r[1], m.r[1]); return b.far > m.far && w > 0 && h > 0 && w * h > 0.5 * (m.r[2] - m.r[0]) * (m.r[3] - m.r[1]); })) m.o.userData.off = true, m.o.visible = false; }
      // a rider in a wheelchair shows only on a floor the picture's own elevators reach from the street
      { const stops = [0], runs = []; fx.root.traverse(o => { const l = o.userData.lift; if (l?.e && o.visible && l.e.u > piece[0] && l.e.u < piece[2] && l.e.v > piece[1] && l.e.v < piece[3]) runs.push(l.e.stops || []); });
        for (let more = true; more;) { more = false; for (const r of runs) if (r.some(z => stops.some(x => Math.abs(x - z) < 1)) && !r.every(z => stops.includes(z))) { stops.push(...r); more = true; } }
        for (const o of people) if (o.children[0].userData.look.seated && !stops.some(z => Math.abs(z - o.position.y) < 1)) o.userData.off = true, o.visible = false; }
      // the ground between two tunnels is a great blank in a picture: left out, and each tunnel ends at its own wall
      fx.root.traverse(o => { if (o.userData.between) o.userData.off = true, o.visible = false; });
      // what hangs from a ceiling the picture leaves out hangs from nothing
      fx.root.traverse(o => { if (/^Hanging|overhead/i.test(o.userData.info?.t || '')) o.userData.off = true, o.visible = false; });
      // a floor the cut goes through shows it: a platform solid to the floor of the box, a hall's slab
      const wallGeo = []; fx.root.traverse(o => { if (o.userData.wall && o.isMesh) wallGeo.push(o); });
      const faces = fx.root.userData.faces = new Set(); // `id side` of each floor edge that has its face, for evals/picture.js
      if (wallGeo[0]) for (const r of [...fx.nav.rooms.filter(r => !r.ramp && r.kind !== 'street' && !clear.includes(r.id)), ...fx.spec.shells.map(s => ({ rect: s.rect, z: s.floor }))]) { const s = r.kind === 'platform' ? fx.spec.shells.find(s => s.line === r.line && r.z > s.floor && r.z < s.ceil) : { floor: r.z - 1.5 }; if (!s) continue;
        for (const [k, at] of [[0, pu0], [1, pv0], [0, pu1], [1, pv1]]) {
          const past = r.fare?.length ? 1.22 : 0; if (at <= r.rect[k] - past || at >= r.rect[k + 2] + past) continue; // its rim too: a cut just inside an edge takes the edge's own face
          const a0 = Math.max(r.rect[1 - k] - past, piece[1 - k]), c0 = Math.min(r.rect[3 - k] + past, piece[3 - k]), way = at === piece[k] ? 1 : -1; if (c0 - a0 < 0.5) continue; faces.add(`${r.id} ${way > 0 ? k : k + 2}`);
          // a floor of another shape shows only where the cut crosses it
          const runs = []; if (!r.poly) runs.push([a0, c0]); else for (let q = a0; q < c0; q++) { const [u, v] = k ? [q + 0.5, at] : [at, q + 0.5], on = r.poly.reduce((n, [x, y], i, l) => { const [c, d] = l[(i + 1) % l.length]; return (y > v) !== (d > v) && u < (c - x) * (v - y) / (d - y) + x ? !n : n; }, false); if (on) { if (runs.at(-1)?.[1] === q) runs.at(-1)[1] = q + 1; else runs.push([q, q + 1]); } }
          for (const [a, c] of runs) {
          const h = r.z - s.floor, G = wallGeo[0].geometry.constructor, twin = wallGeo[0].children.find(x => x.userData.poche), m = twin.material.clone(); m.side = 0; m.clippingPlanes = []; const x = new wallGeo[0].constructor(k ? new G(c - a, h, 0.2) : new G(0.2, h, c - a), m);
          x.position.set(k ? (a + c) / 2 : at + way * 0.15, s.floor + h / 2 - 0.02, k ? -(at + way * 0.15) : -(a + c) / 2); x.layers.enable(1); fx.root.add(x); }
        } }
      // and a hall's floor shows that slab along its edges toward the eye, where its low walls stand
      if (wallGeo[0]) for (const r of fx.nav.rooms.filter(r => !r.ramp && !r.poly && r.fare?.length && !clear.includes(r.id))) for (const k of [0, 1]) { const to = [eye.x, -eye.z][k] > 0, at = r.rect[to ? k + 2 : k] + (to ? 1.22 : -1.22); if (at < piece[k] || at > piece[k + 2] || r.rect[3 - k] < piece[1 - k] || r.rect[1 - k] > piece[3 - k]) continue; faces.add(`${r.id} ${to ? k + 2 : k}`); if (fx.nav.rooms.some(q => q !== r && !q.ramp && !q.poly && q.kind !== 'street' && Math.abs(q.z - r.z) < 0.1 && Math.abs(q.rect[to ? k : k + 2] - r.rect[to ? k + 2 : k]) < 0.2 && q.rect[1 - k] < r.rect[3 - k] && q.rect[3 - k] > r.rect[1 - k])) continue; // not where it runs on into a platform
        const a = Math.max(r.rect[1 - k] - 1.2, piece[1 - k]), c = Math.min(r.rect[3 - k] + 1.2, piece[3 - k]), G = wallGeo[0].geometry.constructor, m = wallGeo[0].children.find(x => x.userData.poche).material.clone(); m.side = 0; m.clippingPlanes = [];
        const x = new wallGeo[0].constructor(k ? new G(c - a, 1.5, 0.1) : new G(0.1, 1.5, c - a), m); x.position.set(k ? (a + c) / 2 : at, r.z - 0.75, k ? -at : -(a + c) / 2); x.userData.face = [r.id, a, c]; x.layers.enable(1); fx.root.add(x); }
      // its tracks end 2 ft inside the station's box: no scraps of rail past the end wall
      fx.root.traverse(o => { if (!o.isMesh || o.userData.poche || o.isLineSegments2 || !/third rail/.test(o.userData.info?.t)) return; if (o.isInstancedMesh) { const v = fx.spec.tracks[0].axis === 'v', [lo, hi] = fx.spec.tracks[0].range; if (lo > piece[v ? 1 : 0]) o.position[v ? 'z' : 'x'] += v ? -2 : 2; else if (hi < piece[v ? 3 : 2]) o.position[v ? 'z' : 'x'] += v ? 2 : -2; return; } o.geometry.computeBoundingBox(); const { min, max } = o.geometry.boundingBox, a = max.z - min.z > max.x - min.x ? 'z' : 'x', lo = min[a], hi = max[a], [n, f] = a === 'z' ? [hi < -piece[1], lo > -piece[3]] : [hi < piece[2], lo > piece[0]], k = (hi - lo - 2 * (n + f)) / (hi - lo); if ((n || f) && hi - lo > 100 && !o.isInstancedMesh) { o.scale[a] = k; o.position[a] += (n ? hi - 2 : hi) - hi * k; } });
      let P; fx.root.traverse(o => { P ||= [o.material].flat()[0]?.clippingPlanes?.[0]; });
      __nyt.renderer.clippingPlanes = piece.map((x, i) => { const p = P.clone(), s = i < 2 ? 1 : -1; p.normal.set(i % 2 ? 0 : s, 0, i % 2 ? -s : 0); p.constant = -s * x; return p.applyMatrix4(fx.root.matrixWorld); });
      // the street is the one thing the cut does not take: its sidewalk, curb and trees run past it. A fifth plane, under the ground, tells every program compiled from here on where the street begins
      if (ways) { const gone = new Set(fx.nav.rooms.filter(r => r.ramp && Math.max(r.ramp.z0, r.ramp.z1) === 0 && !ways.includes(r.id)).map(r => r.id)), hide = o => { o.userData.off = true; o.visible = false; }; // nor the ways in it leaves out, nor an elevator's house past the cut
        fx.root.traverse(o => { if (gone.has(o.userData.part?.id) || gone.has(o.userData.spot?.room)) hide(o); else if (/^Street landing/.test(o.userData.info?.t || '')) { const e = o.userData.at; if (e && !(e[0] > piece[0] && e[0] < piece[2] && e[1] > piece[1] && e[1] < piece[3])) hide(o); } }); }
      { const p = P.clone(); p.normal.set(0, 1, 0); p.constant = 2.6; __nyt.renderer.clippingPlanes = [...__nyt.renderer.clippingPlanes, p.applyMatrix4(fx.root.matrixWorld)]; const gl = Object.getPrototypeOf(__nyt.renderer.getContext()), was = gl.shaderSource;
        gl.shaderSource = function (sh, src) { return was.call(this, sh, src.replace(/plane = clippingPlanes\[ (\d+) \];\s*if \( dot\( vClipPosition, plane\.xyz \) > plane\.w \) discard;/g, (all, i) => (+i < 4 ? `plane = clippingPlanes[ ${i} ]; if ( dot( vClipPosition, plane.xyz ) > plane.w && dot( vClipPosition, clippingPlanes[ 4 ].xyz ) > clippingPlanes[ 4 ].w ) discard;` : +i === 4 ? '' : all))); }; }
      // what else stands that high, a shaft or a shallow hall's wall, is still cut: it takes the four planes for its own
      { const four = __nyt.renderer.clippingPlanes.slice(0, 4), back = fx.root.matrixWorld.clone().invert(), street = o => { for (let x = o; x; x = x.parent) if (x.userData.piece || x.userData.railing === 0 || x.userData.outside) return true; }, made = new Map();
        fx.root.updateMatrixWorld(true); fx.root.traverse(o => { if (!o.isMesh || !o.geometry || street(o)) return; (o.isInstancedMesh ? o : o.geometry).computeBoundingBox(); const b = (o.isInstancedMesh ? o : o.geometry).boundingBox.clone().applyMatrix4(back.clone().multiply(o.matrixWorld)); if (b.max.y < -2.6 || b.min.x > piece[0] && b.max.x < piece[2] && -b.max.z > piece[1] && -b.min.z < piece[3]) return;
          o.material = [o.material].flat().map(m => { if (m.clipIntersection && m.clippingPlanes?.length) return m; if (!made.has(m)) { const c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; if (m.uniforms) c.uniforms = m.uniforms; c.clippingPlanes = [...m.clippingPlanes || [], ...four]; made.set(m, c); } return made.get(m); }); if (o.material.length === 1) o.material = o.material[0]; }); }
      // at the back, rails stop 3.5 ft short of the cut: a rail's end stands higher than its bed, and would show past it
      { const k = fx.spec.tracks[0].axis === 'v' ? 2 : 0, far = [eye.x, 0, eye.z][k] > 0, at = k ? (far ? -piece[3] + 3.5 : -piece[1] - 3.5) : far ? piece[0] + 3.5 : piece[2] - 3.5, root = fx.root.matrixWorld.clone().invert(), M = root.clone();
        fx.root.updateMatrixWorld(true); fx.root.traverse(o => { if (!/third rail/.test(o.userData.info?.t) || !o.geometry) return; for (const x of [o, ...o.children]) { const A = x.geometry?.attributes; if (!A) continue; M.multiplyMatrices(root, x.matrixWorld); const e = (at - M.elements[12 + k]) / M.elements[k * 5], past = z => (far ? z < e : z > e);
          if (x.isInstancedMesh) { const m = x.instanceMatrix; for (let i = 0; i < m.count; i++) if (past(m.array[i * 16 + 12 + k])) for (let j = 0; j < 12; j++) m.array[i * 16 + j] = 0; m.needsUpdate = true; continue; }
          for (const q of A.instanceStart ? [A.instanceStart, A.instanceEnd] : [A.position]) for (let i = 0; i < q.count; i++) { const g = ['getX', , 'getZ'][k], s = ['setX', , 'setZ'][k]; if (past(q[g](i))) { q[s](i, e); (q.data || q).needsUpdate = true; } } } }); }
      for (const o of people) { if (o.userData.outside) continue; const [u, v] = [o.position.x, -o.position.z]; if (u < piece[0] + 1.5 || u > piece[2] - 1.5 || v < piece[1] + 1.5 || v > piece[3] - 1.5) o.userData.off = true, o.visible = false; }
    }
    let spec; fx.root.traverse(o => { spec ||= o.userData.station?.spec; }); fx.root.updateMatrixWorld(true);
    const small = new Set(['sign', 'amenity', 'wall_art', 'kiosk', 'bench', 'bin'].flatMap(f => Object.values(spec?.types[f] || {}).map(x => x.name))), sliced = [];
    const maps = [], hung = []; fx.root.traverse(o => { // what hangs in a frame goes with it, never alone
      if (!small.has(o.userData.info?.t) || o.parent.userData.hung) return; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      o.traverse(m => { if (!m.isMesh || m.isInstancedMesh || !m.geometry.attributes.position) return; m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox;
        for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) { const d = fx.root.worldToLocal(eye.clone().set(x, y, z).applyMatrix4(m.matrixWorld)).sub(t), a = d.dot(across), c = d.dot(rise); x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, c); y1 = Math.max(y1, c); } });
      const inside = x0 >= -half && x1 <= half && y0 >= -half && y1 <= half, outside = x1 < -half || x0 > half || y1 < -half || y0 > half; if (!inside && !outside && x1 - x0 < half) sliced.push(o); else if (inside) (/^Map/.test(o.userData.info.t) ? maps : /^Hanging/.test(o.userData.info.t) ? hung : []).push([o, x0, y0, x1, y1]);
    });
    for (const [o, a, b, c, d] of hung) if (maps.some(([, p, q, r, s]) => a < r && c > p && b < s && d > q)) sliced.push(o); // nor does a sign hang across a map
    for (const o of sliced) o.userData.off = true, o.visible = false;
    fx.root.traverse(o => { if (o.visible && o.userData.wallN && o.children.some(c => !c.visible && !c.userData.cutOut)) throw new Error(`${o.userData.info?.t}: a frame with nothing in it`); });
    __nyt.shot = [fx.root.localToWorld(t.clone()), dir.normalize()]; rig.view(...__nyt.shot, ft, false);
    for (let i = 0; i < 80 && !fx.root.visible; i++) await new Promise(done => setTimeout(done, 100));
    await new Promise(done => setTimeout(done, 900));
    if (piece) { const walls = []; fx.root.traverse(o => { if (o.userData.wall && o.isMesh && o.visible && o.scale.y < 1) walls.push(o); });
      for (const o of walls) { o.updateMatrix(); const b = o.geometry.boundingBox || (o.geometry.computeBoundingBox(), o.geometry.boundingBox), q = b.clone().applyMatrix4(o.matrix), G = o.geometry.constructor, twin = o.children.find(x => x.userData.poche); if (!twin) continue;
        const e = [q.min.x, -q.max.z, q.max.x, -q.min.z]; if (Math.min(e[2] - e[0], e[3] - e[1]) > 3) continue; /* a slanted wall's box says nothing of where it is cut */ for (const [k, at, w] of [[0, piece[0], 1], [1, piece[1], 1], [0, piece[2], -1], [1, piece[3], -1]]) if (at > e[k] + 0.1 && at < e[k + 2] - 0.1) {
          const h = q.max.y - q.min.y, m = twin.material.clone(); m.side = 0; m.clippingPlanes = []; const c = (e[1 - k] + e[3 - k]) / 2, l = e[3 - k] - e[1 - k], x = new o.constructor(k ? new G(l, h, 0.1) : new G(0.1, h, l), m); x.position.set(k ? c : at + w * 0.08, q.min.y + h / 2, k ? -(at + w * 0.08) : -c); x.layers.enable(1); fx.root.add(x);
        } } } for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
    // nobody is shown as a sliver: not in the very lane of a turnstile, or with most of the body behind something solid
    const gates = fx.nav.rooms.flatMap(r => (r.fare || []).filter(f => !f.line).map(f => ({ z: r.z, k: f.axis === 'u' ? 1 : 0, at: f.at })));
    const solid = [], walk = o => { if (!o.visible || people.includes(o) || o.userData.wall) return; if (o.isMesh && !o.isLineSegments2 && (o.material?.opacity ?? 1) > 0.5) solid.push(o); o.children.forEach(walk); }; fx.root.updateMatrixWorld(true); fx.root.children.forEach(walk); // once the trains stand at their stops
    const hit2 = (u, v) => u > piece[0] && v > piece[1] && u < piece[2] && v < piece[3]; // what the cut takes away hides nobody
    const { ray } = __nyt, look3 = eye.clone().transformDirection(fx.root.matrixWorld), toward = look3.clone().negate(), seen3 = (o, off) => [1.2, 2.8, 4.6].filter(h => { ray.set(fx.root.localToWorld(o.position.clone().setY(o.position.y + h).addScaledVector(across, off)).addScaledVector(look3, 300), toward); return ray.intersectObjects(solid, false).some(x => { if (x.distance > 299.5) return false; const q = piece && fx.root.worldToLocal(x.point.clone()); return !piece || hit2(q.x, -q.z); }); }).length, mostly = o => Math.max(...(piece && !o.userData.paying ? [-1, 0, 1] : [0]).map(d => seen3(o, d))) > (piece && o.userData.paying ? 2 : piece && !fx.nav.byId.get(o.userData.spot.room)?.ramp ? 0 : 1);
    // whoever waits on the platform stands where all of them shows, or not at all
    const whole3 = o => [-1, 0, 1].every(d => !seen3(o, d)); for (const o of people) if (piece && o.visible && o.userData.again && !whole3(o)) { let k = 0; while (k++ < 60 && !(o.userData.again() && whole3(o))); if (k > 60) o.userData.off = true, o.visible = false; }
    for (const o of people) { const u = o.position.x, v = -o.position.z, y = o.position.y; if (gates.some(g => Math.abs(g.z - y) < 1 && Math.abs([u, v][g.k] - g.at) < 2.5) || Math.max(...[across, rise].map(k => Math.abs(o.position.clone().sub(t).dot(k)))) < ft / 2 + 6 && mostly(o)) o.userData.off = true, o.visible = false; }
    for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
    return fx.root.visible;
  }, { ft, at, look, turn, low, cut, clear, whole, piece, out, street, ways });
  // while a page is still opening, its map can take the screen back: ask again, and never take the map for the station. A composed piece is asked for on a fresh page: composed twice, it would hold two sets of people
  if (!there) { if (!again) throw new Error('never came on screen'); if (piece) { await p.reload(); await ready(p, bolds.get(p) || 1); } await closeUp(p, id, { ft, at, look, turn, low, cut, clear, whole, piece, out, street, ways }, again - 1); }
}

// where a frame `w` x `h` cells holds the most of a drawing seen twice as wide (`ink` [rows][cols], 0 or 1), with what it was
// aimed at (the middle) still well inside: [cols, rows] to move by. Runs inside the page too, so it stands on its own
export function fullest(ink) {
  const H = ink.length, W = ink[0].length, h = H >> 1, w = W >> 1, KEEP = 0.45, PULL = 0.3; // the aim stays within KEEP of a frame from its middle, and draws the frame back to it
  const sum = [new Array(W + 1).fill(0)]; for (let y = 0; y < H; y++) { const row = [0]; for (let x = 0; x < W; x++) row.push(row[x] + ink[y][x] + sum[y][x + 1] - sum[y][x]); sum.push(row); }
  let best = [-Infinity, 0, 0];
  for (let dy = -Math.floor(h * KEEP); dy <= h * KEEP; dy++) for (let dx = -Math.floor(w * KEEP); dx <= w * KEEP; dx++) {
    const x = (W - w >> 1) + dx, y = (H - h >> 1) + dy, full = (sum[y + h][x + w] - sum[y][x + w] - sum[y + h][x] + sum[y][x]) / (w * h), score = full - PULL * ((dx / w) ** 2 + (dy / h) ** 2);
    if (score > best[0] + 1e-9) best = [score, dx, dy];
  }
  return best.slice(1);
}
// the station just drawn, moved so that it fills its frame of `ft`
export async function fill(p, ft) {
  await p.evaluate(async ([ft, fullest]) => {
    const { rig, shot: [t, dir] } = __nyt, two = async () => { for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame); }, W = 160;
    rig.view(t, dir, ft * 2, false); await two();
    const c = document.querySelector('#stage canvas'), k = document.createElement('canvas'), H = Math.round(W * c.height / c.width), g = k.getContext('2d'); k.width = W; k.height = H;
    g.fillStyle = getComputedStyle(document.body).backgroundColor; g.fillRect(0, 0, W, H); const paper = [...g.getImageData(0, 0, 1, 1).data]; g.drawImage(c, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H).data, ink = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => +[0, 1, 2].some(i => Math.abs(d[(y * W + x) * 4 + i] - paper[i]) > 14)));
    const [dx, dy] = (0, eval)(`(${fullest})`)(ink), px = ft * 2 / H, right = dir.clone().set(0, 1, 0).cross(dir).normalize(), up = dir.clone().cross(right).normalize();
    __nyt.shot = [t.clone().addScaledVector(right, dx * px).addScaledVector(up, -dy * px), dir]; rig.view(...__nyt.shot, ft, false); await two();
  }, [ft, fullest.toString()]);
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
