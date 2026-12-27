// What keeps the screen calm: the More menu, a hint that shows and goes, and controls that step aside on a touch screen
// while the drawing moves under your finger.
const $ = id => document.getElementById(id);
const HINT_MS = 7000, BACK_MS = 350;

export function createChrome({ rig, onTour }) {
  const more = $('more'), menu = $('menu');
  const set = on => { menu.hidden = !on; more.setAttribute('aria-expanded', String(on)); };
  more.addEventListener('click', () => set(menu.hidden));
  menu.addEventListener('click', e => { if (e.target.closest('button')) set(false); });
  addEventListener('pointerdown', e => { if (!menu.hidden && !menu.contains(e.target) && !more.contains(e.target)) set(false); }, true);
  $('tour').addEventListener('click', onTour);
  $('keys').addEventListener('click', () => { $('help').hidden = false; });

  let hintT = 0, backT = 0;
  const hint = () => { $('hint').classList.remove('off'); clearTimeout(hintT); hintT = setTimeout(() => $('hint').classList.add('off'), HINT_MS); };
  if (document.body.classList.contains('touch')) {
    const back = ms => { clearTimeout(backT); backT = setTimeout(() => document.body.classList.remove('moving'), ms); };
    rig.cc.addEventListener('control', () => { document.body.classList.add('moving'); back(4 * BACK_MS); });
    rig.cc.addEventListener('controlend', () => back(BACK_MS));
  }
  return { hint, closeMenu: () => set(false) };
}
