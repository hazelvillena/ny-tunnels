// Landing pins for drawn complexes: an outlined ring on the map that opens a preview card on hover,
// (`minor`: a smaller ring whose name shows on hover, for drawn complexes other than the one loaded)
// focus or first tap (hovercard pattern: short open delay, the card stays open while you're on it).
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { esc } from '../core/html.js';

const OPEN_MS = 120, CLOSE_MS = 260;

export function createPin({ pos, name, short, routes, facts, img, onOpen, minor = false }) {
  const pin = document.createElement('button');
  pin.className = minor ? 'pin minor' : 'pin'; pin.type = 'button';
  pin.setAttribute('aria-label', `${name}: preview`);
  pin.innerHTML = `<span class="ring"></span><span class="pin-name">${esc(short)}</span>`;
  const obj = new CSS2DObject(pin); obj.position.copy(pos); obj.center.set(0.5, 0.5);

  const card = document.createElement('div');
  card.className = 'pincard panel'; card.hidden = true; card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', name);
  card.innerHTML = `${img ? `<div class="pc-img"><img src="${img}" alt="Axonometric drawing of ${esc(name)}"></div>` : ""}
    <div class="pc-body"><div class="pc-name">${esc(name)}</div>
    <div class="pc-routes">${routes.map(r => `<span class="chip${r.dark ? ' dark' : ''}${r.wide ? ' wide' : ''}" style="background:${r.color}">${esc(r.name)}</span>`).join('')}</div>
    <dl>${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    <button class="btn pri pc-go" type="button">Go down <span aria-hidden="true">→</span></button></div>`;
  document.body.appendChild(card);

  let tOpen = 0, tClose = 0;
  const place = () => {
    const r = pin.querySelector('.ring').getBoundingClientRect(), n = pin.querySelector('.pin-name').getBoundingClientRect(), cw = card.offsetWidth, ch = card.offsetHeight;
    let x = n.right + 12, y = r.top + r.height / 2 - ch / 2;
    if (x + cw > innerWidth - 12) x = r.left - 14 - cw;
    card.style.left = `${Math.max(12, x)}px`; card.style.top = `${Math.min(innerHeight - ch - 12, Math.max(64, y))}px`;
  };
  const show = () => { clearTimeout(tClose); if (!card.hidden) return; card.hidden = false; place(); requestAnimationFrame(() => card.classList.add('on')); pin.classList.add('on'); };
  const hide = () => { clearTimeout(tOpen); card.classList.remove('on'); pin.classList.remove('on'); tClose = setTimeout(() => { card.hidden = true; }, 160); };
  const later = (f, ms) => () => { clearTimeout(tOpen); clearTimeout(tClose); const t = setTimeout(f, ms); if (f === show) tOpen = t; else tClose = t; };
  const go = () => { hide(); onOpen(); };

  pin.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') later(show, OPEN_MS)(); });
  pin.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') later(hide, CLOSE_MS)(); });
  card.addEventListener('pointerenter', () => clearTimeout(tClose));
  card.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') later(hide, CLOSE_MS)(); });
  pin.addEventListener('focus', show); pin.addEventListener('blur', e => { if (!card.contains(e.relatedTarget)) later(hide, CLOSE_MS)(); });
  // mouse: the pin itself goes down; touch: first tap previews, the card's button goes down
  pin.addEventListener('click', e => { if (e.pointerType === 'mouse' || e.detail === 0 && !card.hidden) go(); else card.hidden ? show() : hide(); });
  card.querySelector('.pc-go').addEventListener('click', go);
  addEventListener('keydown', e => { if (e.key === 'Escape' && !card.hidden) hide(); });

  return {
    obj, el: pin, card,
    set visible(v) { obj.visible = v; if (!v && !card.hidden) { card.hidden = true; card.classList.remove('on'); } },
    follow() { if (!card.hidden) place(); },
  };
}
