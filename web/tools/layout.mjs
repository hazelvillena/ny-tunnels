// Screen layout check: in every sheet, drawing and viewport, no two controls or panels overlap, none leaves the screen and
// what hangs from a control is as wide as it.
// Usage: npm run build && npx vite preview --port 4173 &  node tools/layout.mjs [--complex fulton,times-sq-42-st-ace] [--only phone,slim] [--states map,plan] [--shots dir]
// On a phone every control is also at least 40 px tall. Exits 1 and lists each collision. Each state runs with the provenance layer off and on (its legend is the tallest panel).
import { createRequire } from 'module';
import fs from 'fs';
const { chromium } = createRequire(import.meta.url)('playwright'); // the preinstalled one; not a project dependency

const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const BASE = process.env.URL || 'http://localhost:4173/?debug', SHOTS = arg('--shots'), ONLY = arg('--only')?.split(','), SOME = arg('--states')?.split(',');
const VIEWPORTS = {
  desk: { width: 1280, height: 860 }, laptop: { width: 1024, height: 700 },
  narrow: { width: 800, height: 760 }, slim: { width: 740, height: 700 }, // a browser window beside another
  tablet: { width: 820, height: 1180 }, phone: { width: 390, height: 844, isMobile: true, hasTouch: true },
};
// every fixed control or panel; a panel's own children are checked when they float on their own
export const BOXES = ['#top > *', '#tools > .panel', '#bar', '#more', '#views', '#secbar', '#hud > *', '#place', '#intro', '#welcome', '#compass',
  '#navc', '#cut', '#slice', '#detail', '#card', '.peek.on', '#hint', '#profile', '#lost', '#back', '#help', '#coach'];

const view = v => `(() => { document.querySelector('[data-view=${v}]').click(); })()`;
const mode = m => `document.querySelector('[data-mode=${m}]').click()`;
const press = id => `document.getElementById('${id}').click()`;
// a click on the drawing near its centre: opens the part's card where the pointer is
const PICK = `(() => { const fx = __nyt.fx, r = fx.nav.rooms.find(r => r.kind === 'platform'), v = fx.overview.target.clone();
  v.set((r.rect[0] + r.rect[2]) / 2, r.z + 0.5, -(r.rect[1] + r.rect[3]) / 2); fx.root.localToWorld(v); v.project(__nyt.camera);
  return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; })()`;
const STATES = [
  ['map', null, '#map'],
  ['ride', mode('ride'), '#map'],
  ['map-near', '__nyt.setSpan(9000)', '#map'],
  ['map-menu', press('more'), '#map'],
  ['map-first', null, '#map', 'first'],
  ['search', `document.getElementById('find-q').focus()`, '#map'],
  ['ride-menu', [mode('ride'), press('more')], '#map'],
  ['first', null, undefined, 'first'],
  ['tour', press('tour')],
  ['keys', press('keys')],
  ['walk-menu', [view('walk'), press('more')]],
  ['axon', null],
  ['axon-pick', 'pick'],
  ['cut', '__nyt.fx.setCut(-30)'],
  ['levels', `[...document.querySelectorAll('#cut .stops [data-level]')].at(-1).click()`],
  ['section', view('section')],
  ['plan', view('plan')],
  ['walk', view('walk')],
  ['walk-pick', [view('walk'), 'pick']],
  ['menu', press('more')],
  ['place', press('where')],
  ['city-place', press('where-city'), '#map'],
];

// what a state lays over the rest on purpose: a menu, a list or a dialog you close to go on
const OVER = { keys: /help/, 'map-menu': /peek|lab/, search: /find-list|peek/ };

// rects of every visible box, from the page
const measure = sels => [...document.querySelectorAll(sels.join(','))].filter(el => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
  .map(el => { const r = el.getBoundingClientRect(); return { id: '#' + (el.id || el.className), r: [r.left, r.top, r.right, r.bottom] }; })
  .filter(b => b.r[2] - b.r[0] > 1 && b.r[3] - b.r[1] > 1);

// what drops from a control lines up with it: [what hangs, what from]
const HANGS = [['#find-list', '#find']];
const ragged = pairs => pairs.flatMap(([a, b]) => { const [x, y] = [a, b].map(s => document.querySelector(s)); if (!x.checkVisibility()) return []; const p = x.getBoundingClientRect(), q = y.getBoundingClientRect(); return Math.abs(p.left - q.left) > 1 || Math.abs(p.right - q.right) > 1 ? [`${a} is not as wide as ${b}`] : []; });

// controls too small for a finger, with the room an ::after adds round them (signs and names inside the drawing are not controls)
const small = sels => { const tall = b => { const a = getComputedStyle(b, '::after'); return b.offsetHeight + (a.position === 'absolute' ? Math.max(0, -parseFloat(a.top)) + Math.max(0, -parseFloat(a.bottom)) : 0); }; return [...document.querySelectorAll(sels.join(','))].flatMap(el => [...el.querySelectorAll('button'), ...(el.matches('button') ? [el] : [])])
  .filter(b => b.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && b.offsetHeight && tall(b) < 40).map(b => `${b.id || b.textContent.trim().slice(0, 20) || b.className} is ${tall(b)} px tall`); };

// every box inside the screen, and no two boxes sharing a pixel
export function collisions(boxes, W, H) {
  const out = [];
  for (const { id, r } of boxes) if (r[0] < -0.5 || r[1] < -0.5 || r[2] > W + 0.5 || r[3] > H + 0.5) out.push(`${id} off screen`);
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i].r, b = boxes[j].r, w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
    if (w > 0.5 && h > 0.5) out.push(`${boxes[i].id} overlaps ${boxes[j].id} (${Math.round(w)}×${Math.round(h)} px)`);
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const reg = await (await fetch(new URL('data/complexes/index.json', BASE))).json();
  const CX = arg('--complex')?.split(',') || [reg.complexes[0].id, reg.complexes.find(c => c.hub).id]; // the first, and one linked to others: it has the row of lines too
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const bad = [];
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  for (const [vpName, vp] of Object.entries(VIEWPORTS).filter(([n]) => !ONLY || ONLY.includes(n))) for (const cx of CX) for (const [name, js, hash = `#${cx}`, first] of STATES.filter(([n]) => !SOME || SOME.includes(n))) {
    const { isMobile, hasTouch, ...size } = vp;
    const p = await b.newPage({ viewport: size, isMobile, hasTouch });
    p.on('pageerror', e => bad.push(`${vpName} ${name}: script error ${e.message}`));
    await p.route('**', r => (/^https:\/\/fonts\./.test(r.request().url()) || r.request().url().startsWith(new URL(BASE).origin) ? r.continue() : r.abort()));
    await p.addInitScript(first => { localStorage.setItem('nyt-onboarded-2', '1'); if (!first) for (const k of ['nyt-intro', 'nyt-welcome']) localStorage.setItem(k, '1'); }, !!first);
    await p.goto(BASE + hash);
    await p.waitForFunction(() => window.__nyt && document.getElementById('loading')?.hidden !== false, null, { timeout: 60000 }).catch(() => {});
    await p.waitForTimeout(5000); // the landing closes in for two seconds, a station takes as long to draw
    await p.evaluate(() => { const fx = __nyt.fx; if (fx) fx.arrivals = () => [3, 9].map(m => ({ route: 'R', to: 'Forest Hills-71 Av', at: Date.now() / 1000 + m * 60, stops: '' })); }); // no feed here: light the sign, which hides without live times
    for (const step of [].concat(js || [])) {
      if (step === 'pick') { const [x, y] = await p.evaluate(PICK); await p.mouse.click(x, y); }
      else await p.evaluate(step);
      await p.waitForTimeout(2500);
    }
    for (const truth of [false, true]) {
      if (truth) { await p.evaluate(() => document.getElementById('t-truth').click()); await p.waitForTimeout(600); }
      await p.evaluate(() => document.fonts.ready);
      const boxes = await p.evaluate(measure, BOXES);
      const found = [...collisions(boxes.filter(b => !OVER[name]?.test(b.id)), size.width, size.height), ...await p.evaluate(ragged, HANGS), ...(await p.evaluate(on => (on && !document.body.classList.contains('mode-station') ? ['the station was left for the map'] : []), hash === `#${cx}`)), ...(vpName === 'phone' ? await p.evaluate(small, BOXES) : [])];
      const tag = `${vpName.padEnd(6)} ${cx} ${name}${truth ? ' +layer' : ''}`;
      for (const f of found) bad.push(`${tag}: ${f}`);
      console.log(`${tag.padEnd(40)} ${found.length ? found.join('; ') : 'ok'}`);
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/${vpName}-${cx}-${name}${truth ? '-layer' : ''}.png` });
    }
    await p.close();
  }
  await b.close();
  if (bad.length) console.log('\n' + bad.join('\n'));
  process.exit(bad.length ? 1 : 0);
}
