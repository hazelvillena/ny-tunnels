// device.html: the judge on whatever device opens it. ?go starts at once; ?fault=slow plants 60 ms of work in every refresh.
import { journey } from './probe.js';
import { QUESTIONS, readings, score } from './score.js';
const ask = new URLSearchParams(location.search), touch = matchMedia('(pointer:coarse)').matches, kind = touch && Math.min(screen.width, screen.height) < 600 ? 'phone' : 'desktop', page = document.getElementById('page');
const wait = ms => new Promise(r => setTimeout(r, ms)), tick = () => new Promise(requestAnimationFrame);

// the screen's own beat, with nothing to draw
async function beat() { const gaps = []; let l = await tick(); for (let i = 0; i < 60; i++) { const n = await tick(); gaps.push(n - l); l = n; } return gaps.sort((a, b) => a - b)[30]; }
async function run() {
  page.hidden = true; const refresh = await beat(), now = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'now', textContent: 'opening the city' }));
  const mine = ['nyt-intro', 'nyt-welcome'].filter(k => !localStorage.getItem(k)); for (const k of mine) localStorage.setItem(k, '1'); // no first-visit cards over the drawing
  const f = document.createElement('iframe'), t0 = performance.now(); f.src = './#map'; document.body.prepend(f);
  try {
    while (f.contentWindow.location.href === 'about:blank' || !f.contentDocument.body || f.contentDocument.getElementById('loading') || !f.contentDocument.querySelector('#stage canvas')) { if (performance.now() - t0 > 60000) throw Error('the city did not open in a minute'); await tick(); }
    const w = f.contentWindow; await tick(); const ready = performance.now() - t0; await wait(2500);
    if (ask.get('fault') === 'slow') { const slow = () => { const t = performance.now(); while (performance.now() - t < 60); w.requestAnimationFrame(slow); }; slow(); }
    let hid = document.hidden; document.addEventListener('visibilitychange', () => { hid = true; });
    const r = await journey(w, { touch, refresh: Math.min(refresh, 16.7), say: s => { now.textContent = s; } }); f.remove(); const slow = Math.max(refresh, await beat());
    // a browser slows a page it thinks nobody sees, and a phone one that saves its battery: that says nothing about the app
    if (hid || slow > 22) throw Error(hid ? 'The page was out of sight for a while. Keep it in front and start again.' : `This browser is holding every page to ${Math.round(1000 / slow)} frames a second. Bring the page to the front, or turn off Low Power Mode, and start again.`);
    show({ ...r, ready, screenHz: Math.round(1000 / refresh) });
  } catch (e) { page.innerHTML = '<h1>No score this time</h1><p></p><p><button>Start again</button></p>'; page.querySelector('p').textContent = e.message; page.querySelector('button').onclick = run; }
  finally { for (const k of mine) localStorage.removeItem(k); f.remove(); now.remove(); page.hidden = false; }
}
function show(r) {
  const real = !/swiftshader|llvmpipe|basic render/i.test(r.device.gpu), s = score(readings(r), { kind, real }); window.__result = { kind, real, ...r, score: s };
  page.innerHTML = `<h1>This ${kind}, out of 5</h1><p><small></small></p>${Object.entries(QUESTIONS).filter(([q]) => s[q].mark).map(([q, name]) => `<h2><span>${name}</span><span>${s[q].mark}</span></h2><table>${s[q].rows.filter(x => !x.blank).map(x => `<tr><td>${x.what}${x.at ? ` (${x.at})` : ''}</td><td>${x.v}${{ s: ' s', ms: ' ms', pct: '%', mb: ' MB' }[x.k.split('_').at(-1)] || ''}</td><td>${x.mark}</td></tr>`).join('')}</table>`).join('')}<p style="margin-top:28px"><button id="copy">Copy the readings</button></p>`;
  page.querySelector('small').textContent = `${r.device.gpu || 'graphics chip not named'}, ${r.device.view.join(' × ')} at ${r.device.dpr}×, ${r.screenHz} refreshes a second${real ? '' : '. Emulated graphics: speeds are not scored'}`;
  const b = document.getElementById('copy'); b.onclick = async () => { await navigator.clipboard.writeText(JSON.stringify(window.__result)); b.textContent = 'Copied'; };
}
document.getElementById('start').onclick = run; if (ask.has('go')) run();
