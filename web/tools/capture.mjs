// Every screen, view, zoom and viewport, captured the same way each time, plus contact sheets for review.
// Usage: npm run build && npx vite preview --port 4173 & node tools/capture.mjs <outDir> [group,group]
// Groups: first, map, axon, rotate, cut, section, plan, walk, pick, motion, phone, tablet. Station: COMPLEX=fulton.
import { createRequire } from 'module';
import fs from 'fs';
import { execFileSync } from 'child_process';
const { chromium } = createRequire(import.meta.url)('playwright');

const OUT = process.argv[2] || 'capture', ONLY = process.argv[3]?.split(',');
const URL = process.env.URL || 'http://localhost:4173/?debug', CX = process.env.COMPLEX || 'fulton';
fs.mkdirSync(OUT, { recursive: true });
const log = [], errs = [];
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

// in-page helpers: screen point of a room centre, span, cut
const HELP = () => {
  window.__px = id => {
    const fx = __nyt.fx, r = fx.nav.byId.get(id); if (!r) return null;
    const v = fx.overview.target.clone().set((r.rect[0] + r.rect[2]) / 2, (r.z ?? -20) + 0.5, -(r.rect[1] + r.rect[3]) / 2);
    fx.root.localToWorld(v); v.project(__nyt.camera);
    return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight];
  };
  // what to look at, from the station's own data: one platform per line and the largest concourse up close;
  // one of each kind of place to pick
  window.__targets = () => {
    const rooms = __nyt.fx.nav.rooms, size = r => (r.rect[2] - r.rect[0]) * (r.rect[3] - r.rect[1]);
    const lines = new Set(), close = [];
    for (const r of rooms) if (r.kind === 'platform' && !lines.has(r.line)) { lines.add(r.line); close.push([r.id, 60]); }
    const big = rooms.filter(r => r.kind === 'concourse').sort((a, b) => size(b) - size(a))[0]; if (big) close.push([big.id, 150]);
    const first = k => rooms.find(k);
    const pick = [first(r => r.kind === 'platform'), first(r => r.entrance !== undefined && r.ramp), first(r => r.kind === 'escalator'),
      first(r => r.kind === 'mezzanine'), first(r => r.kind === 'passage' && r.shell), first(r => r.kind === 'stair' && r.entrance === undefined), first(r => r.kind === 'street')]
      .filter(Boolean).map(r => [r.id, r.kind === 'street' ? 900 : 160]);
    return { close, pick };
  };
  window.__centre = (id, span) => {
    const fx = __nyt.fx, r = fx.nav.byId.get(id), t = fx.overview.target.clone();
    t.set((r.rect[0] + r.rect[2]) / 2, (r.z ?? -20) + 3, -(r.rect[1] + r.rect[3]) / 2); fx.root.localToWorld(t);
    fx.setView('axon', { target: t, span });
  };
};

async function group(name, vp, steps, { mobile = false, hash = '#' + CX, intro = false, tour = false } = {}) {
  if (ONLY && !ONLY.includes(name)) return;
  const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1, hasTouch: mobile, isMobile: mobile });
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(`${name}: ${e.message}`));
  p.on('console', m => { if (m.type() === 'error') errs.push(`${name} console: ${m.text()}`); });
  await p.addInitScript(([intro, tour]) => { if (!intro) localStorage.setItem('nyt-intro', '1'); if (!tour) localStorage.setItem('nyt-onboarded-2', '1'); }, [intro, tour]);
  await p.addInitScript(HELP);
  await p.goto(URL + hash); await p.waitForTimeout(hash === '#map' || intro ? 4000 : 9000);
  let i = 0;
  const shot = async (label, note = '') => {
    const f = `${name}-${String(++i).padStart(2, '0')}-${label}`;
    await p.screenshot({ path: `${OUT}/${f}.png` }); log.push({ f, group: name, label, note, vp: `${vp.width}x${vp.height}` }); console.log(f);
  };
  try { await steps(p, shot, ms => p.waitForTimeout(ms)); } catch (e) { errs.push(`${name} script: ${e.message.split('\n')[0]}`); await shot('script-error'); }
  await ctx.close();
}
const D = { width: 1440, height: 900 }, PHONE = { width: 390, height: 844 }, TAB = { width: 820, height: 1180 };
const SPANS = [2600, 1750, 1000, 600, 350, 200, 120, 70, 40, 25];
const span = (p, s) => p.evaluate(s => __nyt.setSpan(s), s);
const cut = (p, z) => p.evaluate(z => { const r = document.getElementById('cut-r'); r.value = -z; r.dispatchEvent(new Event('input')); }, z);
const view = (p, v) => p.click(`#views [data-view=${v}]`);
const more = async (p, sel) => { await p.click('#more'); await p.click(sel); }; // a switch or screen in the More menu
const clickRoom = async (p, id) => { const xy = await p.evaluate(id => __px(id), id); if (xy) await p.mouse.click(xy[0], xy[1]); return xy; };

await group('first', D, async (p, shot, w) => {
  await shot('intro');
  await p.click('#intro-map'); await w(3500); await shot('landing');
  const r = await p.locator('.pin .ring').boundingBox();
  if (r) { await p.mouse.move(r.x + 9, r.y + 9); await w(900); await shot('hover-preview'); }
  await p.click('.pc-go'); await w(500); await shot('flight-0.5s'); await w(700); await shot('flight-1.2s'); await w(1500); await shot('flight-2.7s');
  await w(6000); await shot('arrived');
  for (let k = 1; k <= 4; k++) { await shot(`tour-${k}`); const n = p.locator('#coach button.pri'); if (await n.count()) await n.click(); await w(600); }
  await shot('after-tour');
}, { hash: '', intro: true, tour: true });

await group('map', D, async (p, shot, w) => {
  for (const s of [100000, 40000, 15000, 6000, 2500]) { await span(p, s); await w(2500); await shot(`span-${s}`); }
  await p.evaluate(() => __nyt.setSpan(40000)); await w(1500);
  await more(p, '#t-labels'); await w(1200); await shot('labels-toggled'); await more(p, '#t-labels'); await w(500);
  await more(p, '#t-truth'); await w(1500); await shot('truth-toggled'); await more(p, '#t-truth'); await w(500);
  await p.mouse.click(720, 450); await w(1200); await shot('click-centre');
  await p.keyboard.press('?'); await w(800); await shot('help'); await p.keyboard.press('Escape'); await w(400);
  await p.click('#bar [data-mode=ride]'); await w(6000); await shot('ride'); await w(4000); await shot('ride-later');
  await more(p, '#menu [data-mode=trains]'); await w(2000); await shot('trains-library'); await p.keyboard.press('Escape'); await w(600);
  await more(p, '#menu [data-mode=sources]'); await w(2000); await shot('sources'); await p.keyboard.press('Escape'); await w(600);
}, { hash: '#map' });

await group('axon', D, async (p, shot, w) => {
  await shot('landed');
  for (const s of SPANS) { await span(p, s); await w(3000); await shot(`span-${s}`); }
  for (const [id, s] of await p.evaluate(() => __targets().close)) {
    await p.evaluate(([id, s]) => __centre(id, s), [id, s]); await w(4500); await shot(`close-${id}`);
  }
});

await group('rotate', D, async (p, shot, w) => {
  for (const s of [1750, 400]) { await span(p, s); await w(2000); for (let k = 0; k < 4; k++) { await shot(`span-${s}-rot${k * 90}`); await p.click('#n-rr'); await w(2500); } }
});

await group('cut', D, async (p, shot, w) => {
  for (const s of [1750, 500]) {
    await span(p, s); await w(1500);
    for (const z of [0, -10, -22, -30, -41, -52, -66, -76]) { await cut(p, z); await w(2200); await shot(`span-${s}-cut${-z}`); }
  }
});

await group('section', D, async (p, shot, w) => {
  await view(p, 'section'); await w(5000); await shot('default');
  for (const s of [600, 230, 120, 60, 30]) { await span(p, s); await w(2500); await shot(`span-${s}`); }
  const bar = await p.locator('#secbar button').all();
  for (let k = 0; k < bar.length; k++) { const t = (await bar[k].innerText()).trim().replace(/\W+/g, '-').slice(0, 20); await bar[k].click(); await w(4000); await shot(`bar-${k}-${t}`); }
  // a cross-section through each line's first platform, across its length
  const across = await p.evaluate(() => __targets().close.map(([id]) => { const r = __nyt.fx.nav.byId.get(id); return [id, r.rect[2] - r.rect[0] > r.rect[3] - r.rect[1] ? 'u' : 'v']; }));
  for (const [id, ax] of across) {
    await p.evaluate(([id, ax]) => __nyt.fx.sectionAt(__nyt.fx.nav.byId.get(id), ax), [id, ax]); await w(4500); await shot(`at-${id}-${ax}`);
  }
});

await group('plan', D, async (p, shot, w) => {
  await view(p, 'plan'); await w(5000); await shot('default');
  for (const s of [2600, 1200, 500, 200, 80]) { await span(p, s); await w(2500); await shot(`span-${s}`); }
  for (const z of [-10, -22, -41, -72]) { await cut(p, z); await w(2000); await shot(`cut${-z}`); }
});

await group('walk', D, async (p, shot, w) => {
  await view(p, 'walk'); await w(5000); await shot('start');
  await p.keyboard.down('KeyW'); await w(2500); await p.keyboard.up('KeyW'); await w(800); await shot('moved');
  await p.keyboard.down('KeyD'); await w(1500); await p.keyboard.up('KeyD'); await w(800); await shot('strafed');
  await p.mouse.click(900, 500); await w(4000); await shot('click-to-go');
  await p.click('#e-yell'); await w(600); await shot('yell');
  await view(p, 'axon'); await w(4000); await shot('back-to-axon');
});

await group('pick', D, async (p, shot, w) => {
  for (const [id, s] of await p.evaluate(() => __targets().pick)) {
    await p.evaluate(([id, s]) => __centre(id, s), [id, s]); await w(4000);
    const xy = await p.evaluate(id => __px(id), id);
    if (xy) { await p.mouse.move(xy[0], xy[1]); await w(700); await shot(`hover-${id}`); await p.mouse.click(xy[0], xy[1]); await w(1500); await shot(`detail-${id}`); }
    const acts = await p.locator('#detail button:visible').all();
    for (let k = 0; k < Math.min(acts.length, 4); k++) {
      const t = (await acts[k].innerText()).trim().replace(/\W+/g, '-').slice(0, 18);
      if (!t || /close|^x$/i.test(t)) continue;
      await acts[k].click({ timeout: 3000 }); await w(4500); await shot(`act-${id}-${t}`);
      await view(p, 'axon').catch(() => {}); await w(3000); break;
    }
    await p.keyboard.press('Escape'); await w(500);
  }
  await p.evaluate(() => __nyt.setSpan(400)); await w(2000);
  await p.mouse.dblclick(720, 450); await w(3500); await shot('dblclick-zoom');
});

await group('motion', D, async (p, shot, w) => {
  const film = async (label, fn) => { await fn(); for (const t of [150, 400, 800, 1500, 3000]) { await w(t - (film.last || 0)); film.last = t; await shot(`${label}-${t}ms`); } film.last = 0; };
  await film('axon-to-section', () => view(p, 'section'));
  await film('section-to-plan', () => view(p, 'plan'));
  await film('plan-to-axon', () => view(p, 'axon'));
  await film('rotate-right', () => p.click('#n-rr'));
  await film('fit', () => p.click('#n-fit'));
  await film('to-map', () => p.click('#brand'));
  await film('to-station', () => p.click("#bar [data-mode=station]"));
});

const mobileSet = async (p, shot, w) => {
  await shot('arrived');
  for (const s of [1750, 600, 200, 70, 30]) { await span(p, s); await w(2500); await shot(`axon-${s}`); }
  await p.evaluate(() => __nyt.setSpan(400)); await w(1500);
  const xy = await p.evaluate(() => __px(__targets().close[0][0])); if (xy) { await p.touchscreen.tap(xy[0], xy[1]); await w(1500); await shot('tap-detail'); }
  await p.keyboard.press('Escape'); await w(400);
  await cut(p, -41); await w(2000); await shot('cut41');
  for (const v of ['section', 'plan', 'walk', 'axon']) { await p.tap(`#views [data-view=${v}]`); await w(5000); await shot(v); }
  await p.tap('#more'); await p.tap('#menu [data-mode=map]'); await w(4000); await shot('map');
  const pin = p.locator('.pin'); if (await pin.count()) { await pin.first().tap(); await w(1000); await shot('map-pin'); }
};
await group('phone', PHONE, mobileSet, { mobile: true });
await group('tablet', TAB, mobileSet, { mobile: true });

const prev = fs.existsSync(`${OUT}/index.json`) ? JSON.parse(fs.readFileSync(`${OUT}/index.json`)) : { shots: [], errors: [] };
const redo = new Set(log.map(s => s.group));
fs.writeFileSync(`${OUT}/index.json`, JSON.stringify({ shots: [...prev.shots.filter(s => !redo.has(s.group)), ...log], errors: [...prev.errors, ...errs] }, null, 1));
console.log(errs.join('\n') || 'no page errors');
await b.close();

// contact sheets: 6 per sheet, labelled, for quick review
execFileSync('python3', ['-c', `
import json, os
from PIL import Image, ImageDraw
d = ${JSON.stringify(OUT)}; idx = json.load(open(d + '/index.json'))['shots']
groups = {}
for s in idx: groups.setdefault(s['group'], []).append(s['f'])
os.makedirs(d + '/sheets', exist_ok=True)
for g, fs in groups.items():
    for k in range(0, len(fs), 6):
        ims = [Image.open(f'{d}/{f}.png').convert('RGB') for f in fs[k:k+6]]
        W = 720; tiles = [im.resize((W, int(im.height * W / im.width))) for im in ims]
        H = max(t.height for t in tiles) + 22
        sheet = Image.new('RGB', (W * 3, H * ((len(tiles) + 2) // 3)), 'white'); dr = ImageDraw.Draw(sheet)
        for i, (t, f) in enumerate(zip(tiles, fs[k:k+6])):
            x, y = (i % 3) * W, (i // 3) * H; sheet.paste(t, (x, y + 22)); dr.text((x + 6, y + 5), f, fill='black')
        sheet.save(f'{d}/sheets/{g}-{k // 6 + 1:02d}.jpg', quality=72)
`]);
