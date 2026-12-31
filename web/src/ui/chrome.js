// What keeps the screen calm: the More menu, and a hint that shows and goes (once for each drawing, on a touch screen).
import { PHONE as phone } from '../core/phone.js';
const $ = id => document.getElementById(id);
const HINT_MS = 7000;

export function createChrome({ onTour }) {
  const more = $('more'), menu = $('menu');
  const set = on => { menu.hidden = !on; more.setAttribute('aria-expanded', String(on)); };
  more.addEventListener('click', () => set(menu.hidden));
  menu.addEventListener('click', e => { if (e.target.closest('button')) set(false); });
  addEventListener('pointerdown', e => { if (!menu.hidden && !menu.contains(e.target) && !more.contains(e.target)) set(false); }, true);
  $('tour').addEventListener('click', onTour);
  $('keys').addEventListener('click', () => { $('help').hidden = false; });

  // under your thumb on a phone, beside the search anywhere else
  const near = $('near'), ride = document.querySelector('#bar [data-mode=ride]');
  const dock = () => (phone.matches ? ride.before(near) : $('find-q').after(near));
  dock(); phone.addEventListener('change', dock);

  const touch = document.body.classList.contains('touch'); let hintT = 0;
  function hint(key = null) {
    const el = $('hint'); clearTimeout(hintT);
    if (touch && key) { if (localStorage.getItem(`nyt-hint-${key}`)) { el.classList.add('off'); return; } localStorage.setItem(`nyt-hint-${key}`, '1'); }
    el.classList.remove('off'); hintT = setTimeout(() => el.classList.add('off'), HINT_MS);
  }
  return { hint, closeMenu: () => set(false) };
}
