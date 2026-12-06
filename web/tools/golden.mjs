// Golden views: fixed cameras captured the same way every time, to compare detail work before and after.
// Usage: npm run build && npx vite preview --port 4173 & node tools/golden.mjs <outDir> [name,name]
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright'); // the preinstalled one; not a project dependency

const out = process.argv[2] || 'golden', only = process.argv[3]?.split(',');
fs.mkdirSync(out, { recursive: true });
const URL = process.env.URL || 'http://localhost:4173/?debug';

// room-centred close-ups: cut just above head height, walking zoom
const close = (room, span = 70) => `(() => { const fx = __nyt.fx, r = fx.nav.byId.get('${room}'), t = fx.overview.target.clone();
  t.set((r.rect[0] + r.rect[2]) / 2, r.z + 3, -(r.rect[1] + r.rect[3]) / 2); fx.root.localToWorld(t);
  fx.setCut(r.z + 11); fx.setView('axon', { target: t, span: ${span} }); })()`;
const VIEWS = [
  ['map', '#map', null],
  ['axon', '#fulton', null],
  ['axon-mid', '#fulton', '__nyt.setSpan(500)'],
  ['lex-close', '#fulton', close('lex-sb')],
  ['jz-close', '#fulton', close('jz-up')],
  ['stairs-close', '#fulton', close('wtc1-nb')],
  ['23-close', '#fulton', close('23-p')],
  ['ac-close', '#fulton', close('ac-p')],
  ['section', '#fulton', "document.querySelector('[data-view=section]').click()"],
  ['section-jz-close', '#fulton', "__nyt.fx.setView('section', { axis: 'u', at: 463, focus: 150, span: 45 })"],
  ['plan', '#fulton', "document.querySelector('[data-view=plan]').click()"],
  ['network', '#network', null],
  ['phone-axon', '#fulton', null, { width: 390, height: 844 }],
  ['phone-section', '#fulton', "document.querySelector('[data-view=section]').click()", { width: 390, height: 844 }],
  ['phone-network', '#network', null, { width: 390, height: 844 }],
  ['tablet-axon', '#fulton', null, { width: 820, height: 1180 }],
];

const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const [name, hash, js, vp = { width: 1280, height: 860 }] of VIEWS) {
  if (only && !only.includes(name)) continue;
  const p = await b.newPage({ viewport: vp });
  p.on('pageerror', e => console.log(name, 'ERR', e.message));
  await p.addInitScript(() => { localStorage.setItem('nyt-onboarded-2', '1'); localStorage.setItem('nyt-intro', '1'); });
  await p.goto(URL + hash); await p.waitForTimeout(hash === '#map' || hash === '#network' ? 3500 : 10000);
  if (js) { await p.evaluate(js); await p.waitForTimeout(6000); }
  await p.screenshot({ path: `${out}/${name}.png` });
  await p.close(); console.log(name);
}
await b.close();
