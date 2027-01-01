// People moving through a station, on a phone by touch and on a desktop by mouse and keys, each with journeys of its own
// (journeys.md). After every move: do the levels column, its tab, the name and the drawing tell the same story? The pictures
// of each journey go to the judges. Usage: npm run build && npx vite preview --port 4173 &
//   node evals/journeys.mjs [--on phone|desk] [--complex fulton,smith-9-sts-fg] [--only levels,knife] [--jobs 3] [--sheets dir] [--json file]
//   --plant <name>: break the app on purpose (PLANTS), to test the checks and the judges
import { createRequire } from 'module';
import fs from 'fs';
import { GL } from '../tools/frame.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; }, list = k => arg(k)?.split(',');
const BASE = process.env.URL || 'http://localhost:4173/?debug&pace', SHEETS = arg('--sheets'), PLANT = arg('--plant');
const CX = list('--complex') || ['grand-central-42-st-456', 'smith-9-sts-fg', '77-st-r']; // many levels in a transfer, a viaduct, one plain stop
const DEVICES = { phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, desk: { viewport: { width: 1280, height: 860 } } };
const TOUCH = 44, FREE = 0.7, INSIDE = 200, REACH = 0.4, CLOSE = 9; // px: a finger's target; the least share of a phone left to the drawing; the most ft across it that still looks like being inside; how far up a thumb gets, from the top; ft: floors closer than this have no height between them to cut at, so the higher may stay beside the lower, not over it

// ---------- what is on screen, read from the picture's own geometry and not from the app's idea of it ----------
const look = () => {
  const { fx, camera, ray } = __nyt, q = s => document.querySelector(s), shown = e => !!e && e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const rows = [...document.querySelectorAll('#cut .stops [data-level]')], small = shown(q('#cut .mini')), flag = shown(q('#cut .flag')) || !small ? q('#cut .flag') : q('#cut .now'), // a phone's column rests as one small control
     box = e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); };
  const solid = fx.pickables().filter(o => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return ([].concat(o.material)[0]?.opacity ?? 1) > 0.5; });
  const kept = h => [].concat(h.object.material)[0].clippingPlanes?.every(p => p.distanceToPoint(h.point) >= -0.1) ?? true, v = fx.overview.target.clone();
  fx.root.updateMatrixWorld(true); camera.updateMatrixWorld();
  const levels = fx.levels.map(l => {
    const n = { z: l.z, street: !!l.street, name: l.name, all: 0, free: 0, seen: 0, over: 0, box: [9, 9, -9, -9], still: {} }; // floor points: all, clear of the controls, showing, under something higher
    const most = Math.max(2, Math.floor(30 / l.rooms.length)); // points along each room
    for (const r of l.rooms.slice(0, 15)) for (let a = 0.5; a < most; a++) for (const b of [0.8, 2.2]) {
      const [A, B, C, D] = r.rect, long = C - A > D - B, u = A + (C - A) * (long ? a / most : b / 3), w = B + (D - B) * (long ? b / 3 : a / most);
      fx.root.localToWorld(v.set(u, l.z, -w)); v.project(camera); n.all++; n.box = [Math.min(n.box[0], v.x), Math.min(n.box[1], v.y), Math.max(n.box[2], v.x), Math.max(n.box[3], v.y)]; if (Math.abs(v.x) > 1 || Math.abs(v.y) > 1) continue;
      const at = document.elementFromPoint((v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight); if (!at?.closest('#stage, #labels') && at !== document.body) continue;
      n.free++; ray.setFromCamera({ x: v.x, y: v.y }, camera); const h = ray.intersectObjects(solid, false).find(kept); if (!h) continue;
      const y = fx.root.worldToLocal(h.point.clone()).y; if (y > l.z + 9) n.over++; else if (y > l.z - 3) { n.seen++; n.still[r.name] = Math.round(y); }
    }
    return n;
  });
  // of a grid of points on the part of the screen that is free, how many show the level the column marks
  const now = fx.levels[rows.findIndex(b => b.getAttribute('aria-pressed') === 'true')]; let on = 0;
  if (now && !now.street) for (let a = 0; a < 7; a++) for (let b = 0; b < 12; b++) { const x = (a + 0.5) / 7, y = (b + 0.5) / 12; if (!document.elementFromPoint(x * innerWidth, y * innerHeight)?.closest('#stage, #labels')) continue; ray.setFromCamera({ x: 2 * x - 1, y: 1 - 2 * y }, camera); const h = ray.intersectObjects(solid, false).find(kept), z = h && fx.root.worldToLocal(h.point.clone()).y; if (h && z > now.z - 6 && z < now.z + 9) on++; }
  const boxes = [...document.querySelectorAll('button, #slice, input')].filter(e => shown(e) && !e.closest('#labels, #stage, dialog:not([open])')).map(e => ({ id: e.id || e.getAttribute('aria-label') || e.textContent.trim().slice(0, 16), r: box(e) }));
  let free = 0; for (let x = 0; x < 20; x++) for (let y = 0; y < 40; y++) free += !!document.elementFromPoint((x + 0.5) / 20 * innerWidth, (y + 0.5) / 40 * innerHeight)?.closest('#stage, #labels');
  return {
    levels, on, view: fx.view, mode: document.body.className.match(/mode-(\w+)/)[1], button: q('#views [aria-pressed=true]')?.dataset.view,
    row: rows.findIndex(b => b.getAttribute('aria-pressed') === 'true'), column: shown(q('#cut')), flag: shown(flag) ? flag.innerText.replace(/\s+/g, ' ').trim() : '', flagBox: shown(flag) ? box(flag) : null,
    name: shown(q('#where')) ? q('#where').innerText.replace(/\s+/g, ' ').trim() : '', cut: fx.cutZ, you: fx.view === 'walk' ? fx.playerZ() : null, boxes, free: free / 800, W: innerWidth, H: innerHeight, phone: innerWidth <= 700 || innerHeight <= 500,
    span: __nyt.rig.span(), dead: small && !q('#cut.open') ? [] : rows.map((b, i) => { const [x0, y0, x1, y1] = box(b); let own = 0; for (let k = 0; k < 11; k++) own += b.contains(document.elementFromPoint((x0 + x1) / 2, y0 + (k + 0.5) / 11 * (y1 - y0))); return { i, own: own / 11 }; }),
    sec: { ...fx.sec }, slant: (() => { const d = __nyt.rig.dir().applyQuaternion(fx.root.quaternion.clone().invert()); return Math.acos(Math.min(1, fx.sec.axis === 'v' ? d.z : d.x)) * 180 / Math.PI; })(), line: q('#secbar [aria-pressed=true]')?.textContent || '', any: fx.anyOnScreen(), tag: [...document.querySelectorAll('.lab.here')].find(shown)?.textContent || '',
    missing: [...document.querySelectorAll('#hub:not([hidden]) button[aria-pressed=false]')].map(b => b.textContent).filter(n => ![...document.querySelectorAll('#cut .stops .other b')].some(e => n.includes(e.textContent))), card: shown(q('#detail')),
    ticks: [...document.querySelectorAll('#labels .tick, #stage .tick')].filter(shown).map(e => { const [a, t, c, d] = box(e), on = document.elementFromPoint((a + c) / 2, (t + d) / 2)?.closest('#cut, #hud, #top, #tools, #secbar, #views, #slice, #navc'); return { text: e.textContent.trim(), under: on?.id || '' }; }),
    meets: fx.levels.flatMap(l => l.rooms).filter(r => r.kind === 'platform' && (k => r.rect[k] < fx.sec.at && r.rect[k + 2] > fx.sec.at)(fx.sec.axis === 'v' ? 1 : 0)).length,
  };
};

// ---------- the checks: each returns what is wrong, or nothing. `ask`: what the move should lead to ----------
const feet = s => { const m = s.match(/(\d+) ft\s*(below|above|down|up)?/); return m ? Number(m[1]) * (/below|down/.test(m[2]) ? -1 : 1) : 0; };
const nameOf = l => (l.street ? 'the street' : `${l.name} (${Math.round(l.z)} ft)`);
export const CHECKS = {
  'the section is looked at square on': s => s.view === 'section' && s.slant > 0.5 && `the camera is ${Math.round(s.slant)}° off square to the cut`,
  'the level asked for is the one marked': (s, ask) => ask.level !== undefined && s.column && s.row !== ask.level && `asked for ${nameOf(s.levels[ask.level])}, the column marks ${s.row < 0 ? 'none' : nameOf(s.levels[s.row])}`,
  'the drawing asked for is the one shown': (s, ask) => ask.view && (s.view !== ask.view || s.button !== ask.view) && `asked for ${ask.view}, shows ${s.view} with ${s.button} pressed`,
  'the tab reads the level marked': s => s.column && s.row >= 0 && s.flagBox && Math.abs(Math.abs(feet(s.flag)) - Math.abs(s.you ?? s.levels[s.row].z)) > 1 && `the tab says "${s.flag}" at ${s.you === null ? nameOf(s.levels[s.row]) : `${Math.round(s.you)} ft`}`,
  'the name says where you are': (s, ask) => s.mode === 'station' && !ask.sheet && (!s.name ? 'the name is blank' : s.column && s.row > 0 && !s.levels[s.row].street && !ask.moving && /Whole complex/.test(s.name) && `the name says "Whole complex", the column ${nameOf(s.levels[s.row])}`),
  'the level marked is on screen': (s, ask) => { const l = s.levels[ask.level ?? s.row]; return ['axon', 'plan'].includes(s.view) && l && l.all && !ask.close && !ask.sheet && (s.phone ? !ask.moving && s.on < 5 : l.seen < Math.max(2, 0.2 * l.all)) && `of ${nameOf(l)}, ${l.seen} of ${l.all} floor points show (${l.all - l.free} off screen or under a control, ${l.over} under something higher)`; },
  'a level you press fills the screen': (s, ask) => { const l = s.levels[ask.level]; if (s.phone && ask.press) return s.view === 'axon' && l.all && s.span > INSIDE && `${nameOf(l)} is seen from far off: ${Math.round(s.span)} ft across the screen`; if (!ask.press || !l?.all || !['axon', 'plan'].includes(s.view)) return false; const wide = Math.max(l.box[2] - l.box[0], l.box[3] - l.box[1]) / 2; return wide < 0.6 && `${nameOf(l)} takes ${Math.round(wide * 100)}% of the screen's width or height`; },
  'the section shows what its cut meets': s => s.view === 'section' && s.meets > 0 && !s.any && `the cut meets ${s.meets} platform${s.meets > 1 ? 's' : ''} and the drawing shows bare ground`,
  'the depth ruler can be read': s => { const bad = s.view === 'section' ? s.ticks.filter(t => t.under && !(s.phone && /slice|views|secbar/.test(t.under)) && Math.abs(feet(t.text)) <= Math.max(...s.levels.map(l => Math.abs(l.z))) + 5) : []; return bad.length && `${bad.map(t => `${t.text} is under #${t.under}`).join(', ')}`; },
  'a press on a thing opens its card': (s, ask) => ask.card && !s.card && 'nothing opened',
  'nothing above the cut hides it': s => { const l = s.levels[s.row]; return ['axon', 'plan'].includes(s.view) && s.cut !== null && l && l.over > l.seen && `${l.over} floor points of ${nameOf(l)} are under something higher, ${l.seen} show`; },
  'no higher level is still drawn': s => ['axon', 'plan'].includes(s.view) && s.cut !== null && s.row > 0 && s.levels.slice(0, s.row).filter(l => l.z > s.cut + 1 && (l.z > s.levels[s.row].z + CLOSE || s.levels[s.row].over) && l.seen > 0.3 * l.free && l.seen > 2).map(l => `${nameOf(l)} is still drawn solid above ${nameOf(s.levels[s.row])}: ${Object.entries(l.still).slice(0, 4).map(([n, y]) => `${n} at ${y} ft`).join(', ')} (cut at ${Math.round(s.cut)} ft)`)[0],
  'something is drawn': s => s.mode === 'station' && s.view !== 'section' && !s.any && 'no floor of the station is on screen',
  'the cut is where its button says': (s, ask) => ask.line && s.line !== ask.line && `asked for ${ask.line}, ${s.line || 'none'} is pressed`,
};
export const PHONE_CHECKS = {
  'a phone’s section is always on a level': s => s.view === 'section' && s.W < 600 && !s.tag && 'nothing in the cut is marked',
  'the section marks the level you are on': s => s.view === 'section' && s.row >= 0 && !s.levels[s.row].street && (!s.tag ? `${nameOf(s.levels[s.row])} is not marked in the cut` : !s.tag.startsWith(s.levels[s.row].name) && `the control has ${nameOf(s.levels[s.row])}, the cut marks ${s.tag}`),
  'the list has the platforms of every station joined to this one': s => s.missing.length && `not in the list: ${s.missing.join(', ')}`,
  'you change to a platform, not to a view from afar': (s, ask) => ask.change && (s.span > INSIDE || !s.levels[s.row]?.all) && `arrived ${Math.round(s.span)} ft across the screen, ${s.row < 0 ? 'no level' : nameOf(s.levels[s.row])} marked`,
  'a finger can hit it': s => { const bad = s.boxes.filter(({ r }) => r[3] - r[1] < TOUCH - 1 || r[2] - r[0] < TOUCH - 1); return bad.length && `under ${TOUCH} px: ${bad.map(b => `${b.id} ${b.r[2] - b.r[0]}×${b.r[3] - b.r[1]}`).join(', ')}`; },
  'every level can be pressed all over': (s, ask) => { const bad = s.column && s.row >= 0 && !ask.sheet && !ask.moving ? s.dead.filter(d => d.i !== s.row && d.own < 0.7) : []; return bad.length && `${bad.map(d => `${nameOf(s.levels[d.i])} answers on ${Math.round(d.own * 100)}% of its row`).join(', ')}: the knife's grip lies over the rest`; },
  'a thumb can reach it': (s, ask) => { const bad = ask.sheet ? [] : s.boxes.filter(b => /^(Axon|Section|Plan|Walk|slice|Level above|Level below)$/.test(b.id) && b.r[3] < REACH * s.H); return bad.length && `too high for a thumb: ${bad.map(b => b.id).join(', ')}`; },
  'the drawing keeps the screen': (s, ask) => !ask.sheet && s.free < FREE && `controls take ${Math.round((1 - s.free) * 100)}% of the screen`,
  'the finger does not hide the reading': (s, ask, at) => ask.moving && s.flagBox && at && at[0] > s.flagBox[0] - 8 && at[0] < s.flagBox[2] + 8 && at[1] > s.flagBox[1] - 22 && at[1] < s.flagBox[3] + 22 && 'the finger lies on the tab that says how deep you are',
};

// ---------- faults planted on purpose ----------
export const PLANTS = {
  tab: () => { for (const e of document.querySelectorAll('#cut .flag strong, #cut .now strong')) e.textContent = e.textContent.replace(/\d+/, n => Number(n) + 14); },
  uncut: () => __nyt.fx.root.traverse(o => { for (const m of [o.material].flat()) if (m) m.clippingPlanes = []; }),
  astray: () => { const { rig, fx } = __nyt; if (fx.view !== 'walk') { const t = rig.target(); t.x += rig.span() * 3; rig.view(t, rig.dir(), rig.span(), false); } },
  stale: 'picture', // the drawing stays as it was one move ago while the controls go on: for the judges
  cramped: () => { document.head.append(Object.assign(document.createElement('style'), { textContent: '#views button,#cut .stops button{min-height:0!important;height:22px!important;font-size:9px!important}#views{width:180px!important;right:auto!important}' })); },
};

// ---------- hands ----------
async function hands(p, phone) {
  const cdp = phone && await p.context().newCDPSession(p), pause = ms => p.waitForTimeout(ms); let at = null, keep = [];
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const mid = sel => p.evaluate(sel => { const e = document.querySelector(sel); if (!e || !e.closest('#cut .stack') && !e.checkVisibility({ visibilityProperty: true })) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel).then(xy => { if (!xy) throw new Error(`${sel} is not there to press`); return xy; });
  const h = {
    phone, p, at: () => at,
    async press(sel) { const xy = typeof sel === 'string' ? await mid(sel) : sel; at = xy; if (phone) await Promise.all([touch('touchStart', [xy]), touch('touchEnd', [])]); else await p.mouse.click(...xy); }, // sent together: a page drawn in software is too slow to time a tap
    async down(xy) { at = xy; if (phone) await touch('touchStart', [xy]); else { await p.mouse.move(...xy); await p.mouse.down(); } },
    async to(xy) { const from = at; for (let i = 1; i <= 8; i++) { at = [0, 1].map(k => from[k] + (xy[k] - from[k]) * i / 8); if (phone) await touch('touchMove', [at]); else await p.mouse.move(...at); await pause(30); } },
    async up() { if (phone) await touch('touchEnd', []); else await p.mouse.up(); },
    // two fingers round a point: `k` times as far apart at the end, turned by `deg`
    async two([x, y], k, deg = 0) { const r = k > 1 ? 40 : 110, pt = f => { const a = deg * f * Math.PI / 180 - 0.6, d = r * (1 + (k - 1) * f); return [[x + d * Math.cos(a), y + d * Math.sin(a)], [x - d * Math.cos(a), y - d * Math.sin(a)]]; }; at = [x, y]; await touch('touchStart', pt(0)); for (let i = 1; i <= 12; i++) { await touch('touchMove', pt(i / 12)); await pause(25); } await touch('touchEnd', []); },
    key: k => { at = null; return p.keyboard.press(k); }, wheel: async (xy, d) => { at = xy; await p.mouse.move(...xy); for (let i = 0; i < 6; i++) { await p.mouse.wheel(0, d / 6); await pause(40); } },
    mid, pause,
    row: i => mid(`#cut .stops button[data-level="${i}"]`), level: async i => { if (phone && !await p.evaluate(() => document.querySelector('#cut').matches('.open'))) { await h.press('#cut .now'); await p.waitForFunction(() => { const s = document.querySelector('#cut .stack'); return s.checkVisibility({ visibilityProperty: true }) && !s.getAnimations().length; }); } await h.press(await mid(`#cut .stops button[data-level="${i}"] span`)); }, grip: () => (phone ? mid('#cut .now') : h.knife()), knife: () => p.evaluate(() => { const r = document.querySelector('#cut .knife').getBoundingClientRect(); return [r.left + r.width / 2, r.top + 1]; }),
    // the camera and the column at rest. Its flights are hurried (they end in the same place): a page drawn in software takes a minute over one
    rest: () => p.evaluate(async () => { const { rig, camera } = __nyt; if (!rig.hurried) { rig.hurried = rig.update; rig.update = dt => rig.hurried(dt * 8); } for (let n = 0, was = null, same = 0; n < 200 && same < 8; n++) { await new Promise(r => setTimeout(r, 100)); const k = `${rig.flying}|${[...camera.matrixWorld.elements, camera.zoom].map(x => x.toFixed(2))}|${document.querySelector('#cut .knife').style.top}`; same = !rig.flying && k === was ? same + 1 : 0; was = k; } }),
  };
  return h;
}

// ---------- the journeys. Each step: [what the person does, how, what it should lead to] ----------
const depth = z => `${Math.abs(z)} ft ${z < 0 ? 'below' : 'above'} the street`;
const few = (xs, k) => (xs.length <= k ? xs : Array.from({ length: k }, (_, i) => xs[Math.round(i * (xs.length - 1) / (k - 1))]));
const floors = c => c.z.map((_, i) => i).filter(i => i !== c.street), VIEWS = ['plan', 'section', 'walk', 'axon'];
const deep = c => floors(c)[Math.floor(floors(c).length / 2)]; // a level part way down
const opened = h => h.p.waitForFunction(() => { const s = document.querySelector('#cut .stack'); return s.checkVisibility({ visibilityProperty: true }) && !s.getAnimations().length; });
const slideTo = (h, c, i) => async () => { // on a phone the column opens under the thumb, and the row it lies on is the level; on a desk the knife is dragged from where it lies
  await h.down(await h.grip()); const [x, y] = h.at();
  if (h.phone) { await h.to([x, y - 8]); await opened(h); await h.to([x, (await h.row(i))[1]]); return; }
  const d = await h.p.evaluate(i => { const y = e => parseFloat(e.style.top); return y(document.querySelectorAll('#cut .stops [data-level]')[i]) + 3 - y(document.querySelector('#cut .knife')); }, i), way = Math.sign(d) || 1;
  await h.to([x, y + way * 6]); await h.to([x, y + way * 6 + d]);
};
const whole = (h, c) => ['Press Street, to see the whole station', () => h.level(c.street), { level: c.street }];
const four = (h, c) => [ // one level, in each of the four drawings
  whole(h, c),
  ['Press a level part way down', () => h.level(deep(c)), { level: deep(c), view: 'axon', press: true }],
  ...VIEWS.map(v => [`Change the drawing to ${v[0].toUpperCase()}${v.slice(1)}, to see the same level`, () => h.press(`#views [data-view=${v}]`), { view: v, level: deep(c) }]),
];
// at the camera's own speed (`rest` hurries it) and with the cut still sinking, as on arrival: a hand on the drawing while it is on its way
const halfway = h => ['Press Section, and move the drawing before it gets there', async () => {
  await h.p.evaluate(() => { const { rig, fx } = __nyt; if (rig.hurried) { rig.update = rig.hurried; rig.hurried = null; } fx.resetCut(); });
  const { width, height } = h.p.viewportSize(), [x, y] = [width * 0.5, height * 0.45];
  const was = await h.p.evaluate(() => __nyt.rig.dir().toArray());
  await h.press('#views [data-view=section]'); await h.p.waitForFunction(was => __nyt.rig.dir().toArray().reduce((n, v, i) => n + v * was[i], 0) < 0.998, was); await h.down([x, y]); await h.to([x + 30, y + 10]); await h.up();
}, { view: 'section' }];
export const JOURNEYS = {
  phone: {
    knife: (h, c) => [ // the thumb stays down: what does it read as it goes?
      ['Arrive at the station', null, {}],
      ...few(floors(c), 2).flatMap(i => [
        [`Slide a thumb on the level control, toward the level at ${depth(c.z[i])}. The thumb is still down`, slideTo(h, c, i), { moving: true, level: i }],
        ['Lift the thumb', () => h.up(), { level: i }]]),
      ['Press Street in the list of levels', () => h.level(c.street), { level: c.street }],
    ],
    levels: (h, c) => [...four(h, c), ['Press the level control, to see them all', () => h.press('#cut .now'), { sheet: true }]],
    steps: (h, c) => [
      whole(h, c),
      ...few(floors(c), 3).map((_, k) => [`Press the down arrow, ${['once', 'again', 'and again'][k]}`, () => h.press('#cut .mini [data-d="1"]'), { level: Math.min(c.n - 1, c.street + k + 1), press: true }]).filter((_, k) => c.street + k + 1 < c.n),
    ],
    change: (h, c) => (c.others.length ? [
      whole(h, c),
      ['Press the platform of a station joined to this one, in the list', async () => { const was = await h.p.evaluate(() => location.hash); await h.press('#cut .now'); await opened(h); await h.press(await h.mid(`#cut .stops [data-i="${c.others.at(-1)}"]`)); await h.p.waitForFunction(w => location.hash !== w, was, { timeout: 60000 }); await h.pause(1500); }, { change: true }],
    ] : []),
    pinch: (h, c) => [
      whole(h, c),
      ['Press the lowest level', () => h.level(floors(c).at(-1)), { level: floors(c).at(-1), press: true }],
      ['Spread two fingers to look closer', () => h.two([160, 400], 2.2), { level: floors(c).at(-1), close: true }],
      ['Turn it with two fingers', () => h.two([160, 400], 1.01, 60), { level: floors(c).at(-1), close: true }],
      ['Pinch back out', () => h.two([160, 400], 0.45), { level: floors(c).at(-1), close: true }],
    ],
    section: h => [
      halfway(h),
      ['Press Axon', () => h.press('#views [data-view=axon]'), { view: 'axon' }],
      ['Press Section', () => h.press('#views [data-view=section]'), { view: 'section' }],
      ['Slide the red line along the bar at the bottom, a thumb still down', async () => { const [x, y] = await h.mid('#slice'); await h.down([x, y]); await h.to([x + 90, y]); }, { view: 'section' }],
      ['Lift the thumb', () => h.up(), { view: 'section' }],
      ['Press Turn, to cut the other way', () => h.press('#secbar [data-turn]'), { view: 'section' }],
      ['Press Axon, to go back to the whole', () => h.press('#views [data-view=axon]'), { view: 'axon' }],
    ],
    read: (h, c) => [
      whole(h, c),
      ['Press a level', () => h.level(deep(c)), { level: deep(c), press: true }],
      ['Spread two fingers, twice, to come close enough to tap', async () => { await h.two([195, 420], 2.6); await h.rest(); await h.two([195, 420], 2.6); }, { close: true }],
      ['Tap something on that level', async () => h.press(await spot(h, deep(c))), { sheet: true, card: true }],
      ['Close its card', () => h.press('#detail .x'), { level: deep(c) }],
      ['Press the station’s name', () => h.press('#where'), { sheet: true }],
      ['Close it', () => h.press('#place .x'), { level: deep(c) }],
    ],
    turned: (h, c) => [
      whole(h, c),
      ['Press a level', () => h.level(deep(c)), { level: deep(c), press: true }],
      ['Turn the phone on its side', () => h.p.setViewportSize({ width: 844, height: 390 }), { level: deep(c) }],
      ['Turn it upright again', () => h.p.setViewportSize({ width: 390, height: 844 }), { level: deep(c) }],
    ],
  },
  desk: {
    levels: four,
    knife: (h, c) => [
      ['Arrive at the station', null, {}],
      ...few(floors(c), 2).flatMap(i => [
        [`Drag the red knife toward the level at ${depth(c.z[i])}. The button is still held`, slideTo(h, c, i), { moving: true }],
        ['Let go', () => h.up(), { level: i }]]),
    ],
    keys: (h, c) => [
      ...few(floors(c), 3).map((_, k) => [`Page Down, ${['once', 'again', 'and again'][k]}`, () => h.key('PageDown'), { level: Math.min(c.n - 1, k + 1) }]),
      ['Page Up', () => h.key('PageUp'), { level: Math.min(c.n - 1, few(floors(c), 3).length) - 1 }],
    ],
    section: (h, c) => [
      halfway(h),
      ['Press Axon', () => h.press('#views [data-view=axon]'), { view: 'axon' }],
      ['Press Section', () => h.press('#views [data-view=section]'), { view: 'section' }],
      ...c.lines.slice(-1).map(l => [`Press the cut line "${l}"`, () => h.press(`#secbar button:nth-last-child(1 of [data-axis])`), { view: 'section', line: l }]),
      ['Press a level in the column', () => h.level(deep(c)), { view: 'section', level: deep(c) }],
      ['Press Axon, to see that level from above', () => h.press('#views [data-view=axon]'), { view: 'axon' }],
    ],
    lost: (h, c) => [
      whole(h, c),
      ['Press the middle of a level’s row, on the edge of its small plan', async () => h.press(await h.row(deep(c))), { level: deep(c) }],
      ['Press the level’s lines', () => h.level(deep(c)), { level: deep(c), press: true }],
      ['Scroll in on it', () => h.wheel([720, 430], -600), { level: deep(c), close: true }],
      ['Turn it with the button', () => h.press('#n-rr'), { level: deep(c), close: true }],
      ['Press Fit, to see all of it', () => h.press('#n-fit'), { level: c.street }],
      ['Press City, then the browser’s Back', async () => { await h.press('#bar [data-mode=map]'); await h.pause(2500); await h.p.goBack(); await h.p.waitForFunction(() => document.body.classList.contains('mode-station'), null, { timeout: 15000 }); await h.pause(1500); }, { view: 'axon', close: true }],
    ],
  },
};
// a place on a level's platform with nothing over it, on screen
const spot = async (h, i) => {
  const xy = await h.p.evaluate(i => { const { fx, camera, ray } = __nyt, l = fx.levels[i], v = fx.overview.target.clone(); for (const r of l.rooms) for (let a = 1; a < 12; a++) { const [A, B, C, D] = r.rect; fx.root.localToWorld(v.set(A + (C - A) * (C - A > D - B ? a / 12 : 0.5), l.z, -(B + (D - B) * (C - A > D - B ? 0.5 : a / 12)))); v.project(camera); const x = (v.x + 1) / 2 * innerWidth, y = (1 - v.y) / 2 * innerHeight; ray.setFromCamera({ x: v.x, y: v.y }, camera); if (Math.abs(v.x) < 0.8 && Math.abs(v.y) < 0.8 && document.elementFromPoint(x, y)?.tagName === 'CANVAS' && fx.floorAt(ray)) return [x, y]; } return null; }, i);
  if (!xy) throw new Error('nothing of that level can be pressed'); return xy;
};

// ---------- the pictures of one journey, side by side, for the judges ----------
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
async function sheets(b, dir, name, frames, phone) {
  const per = 4, w = phone ? 390 : 780, p = await b.newPage({ viewport: { width: (w + 16) * (phone ? 4 : 2) + 16, height: 400 } });
  for (let k = 0; k * per < frames.length; k++) {
    const some = frames.slice(k * per, (k + 1) * per);
    await p.setContent(`<body style="margin:8px;background:#fff;font:600 17px sans-serif;display:flex;flex-wrap:wrap">${some.map((f, i) => `<figure style="margin:8px;width:${w}px"><figcaption style="height:66px">${k * per + i + 1}. ${esc(f.what)}</figcaption><div style="position:relative;border:1px solid #999"><img style="width:100%;display:block" src="data:image/png;base64,${f.png.toString('base64')}">${f.at ? `<i style="position:absolute;left:${f.at[0] / f.W * 100}%;top:${f.at[1] / f.H * 100}%;width:30px;height:30px;margin:-17px;border:3px solid #c0c;border-radius:50%"></i>` : ''}</div></figure>`).join('')}`);
    await p.screenshot({ path: `${dir}/${name}-${k + 1}.png`, fullPage: true });
  }
  await p.close();
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (PLANT && !PLANTS[PLANT]) throw new Error(`--plant one of ${Object.keys(PLANTS)}`);
  if (SHEETS) fs.mkdirSync(SHEETS, { recursive: true });
  const b = await chromium.launch(GL), bad = []; let steps = 0;
  const todo = []; for (const [device, opt] of Object.entries(DEVICES).filter(([d]) => !arg('--on') || arg('--on') === d)) for (const cx of CX) for (const [name, make] of Object.entries(JOURNEYS[device]).filter(([n]) => !arg('--only') || list('--only').includes(n))) todo.push([device, opt, cx, name, make]);
  await Promise.all(Array.from({ length: Number(arg('--jobs')) || 3 }, async () => { for (let next; (next = todo.shift());) {
    const [device, opt, cx, name, make] = next, phone = device === 'phone', ctx = await b.newContext(opt), p = await ctx.newPage(), frames = [], where = `${device} ${cx} ${name}`; let what = 'arriving', stuck = null;
    const tell = (check, why) => { bad.push({ device, cx, journey: name, step: what, check, why }); console.log(`  ${where}: ${what}\n      ${check}: ${why}`); };
    p.on('pageerror', e => tell('no script errors', e.message));
    try {
      await p.route('**', r => (/^https:\/\/fonts\./.test(r.request().url()) || r.request().url().startsWith(new URL(BASE).origin) ? r.continue() : r.abort()));
      await p.addInitScript(() => { for (const k of ['nyt-intro', 'nyt-welcome', 'nyt-onboarded-2']) localStorage.setItem(k, '1'); });
      await p.goto(`${BASE}#${cx}`); await p.waitForFunction(() => window.__nyt?.fx?.root.visible && document.querySelector('#cut .stops [data-level]'), null, { timeout: 60000 });
      const h = await hands(p, phone); await h.rest(); await p.evaluate(() => document.fonts.ready);
      const c = await p.evaluate(() => { const l = __nyt.fx.levels, [a, b] = document.querySelectorAll('#cut .stops [data-level]'); return { others: [...document.querySelectorAll('#cut .stops .other')].map(b => b.dataset.i), n: l.length, street: l.findIndex(x => x.street), z: l.map(x => Math.round(x.z)), gap: b ? b.getBoundingClientRect().top - a.getBoundingClientRect().top : 44, lines: [...document.querySelectorAll('#secbar button[data-axis]')].map(x => x.textContent) }; });
      for (const [i, [say, run, ask]] of make(h, c).entries()) {
        what = say; const before = PLANT === 'stale' && await p.evaluate(() => new Promise(done => requestAnimationFrame(() => { const s = document.querySelector('#stage canvas'), k = Object.assign(document.createElement('canvas'), { width: s.width, height: s.height }); k.getContext('2d').drawImage(s, 0, 0); done(k.toDataURL()); })));
        await run?.(); await h.rest(); steps++;
        if (i && PLANT) { if (PLANT !== 'stale') { await p.evaluate(PLANTS[PLANT]); await p.waitForTimeout(300); } else stuck = before; }
        const s = await p.evaluate(look);
        for (const [check, test] of Object.entries({ ...CHECKS, ...(phone && PHONE_CHECKS) })) { const why = test(s, ask, h.at()); if (why) tell(check, why === true ? '' : why); }
        if (SHEETS) { if (stuck) await p.evaluate(src => new Promise(ok => { const m = document.querySelector('#stale') || Object.assign(document.createElement('img'), { id: 'stale' }); m.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;background:#eee'; m.onload = ok; m.src = src; document.querySelector('#stage canvas').after(m); }), stuck);
          frames.push({ what: say, png: await p.screenshot({ timeout: 60000 }), at: run ? h.at() : null, W: s.W, H: s.H }); if (stuck) await p.evaluate(() => document.querySelector('#stale').remove()); }
      }
    } catch (e) { tell('the journey can be finished', e.message.split('\n')[0]); }
    if (SHEETS && frames.length) await sheets(b, SHEETS, `${device}-${cx}-${name}`, frames, phone);
    console.log(`${where.padEnd(40)} ${bad.filter(x => x.device === device && x.cx === cx && x.journey === name).length || 'ok'}`); await ctx.close();
  } }));
  await b.close(); console.log(`\n${steps} moves, ${bad.length} faults`);
  if (arg('--json')) fs.writeFileSync(arg('--json'), JSON.stringify(bad, null, 1));
  process.exit(bad.length ? 1 : 0);
}
