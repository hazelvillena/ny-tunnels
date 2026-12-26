// The key plan: the station small, seen from above. It shows where the drawing is looking; click to go there. In
// Section it carries the cut line, which you drag through the station, with an arrow for the way it looks.
const NS = 'http://www.w3.org/2000/svg', W = 200, HMAX = 150, PAD = 8;

export function createKeyplan(el, { onSection }) {
  let fx = null, k = 1, H = 0, u0 = 0, v1 = 0, key = '', drag = null;
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Key plan: where the drawing is looking'); el.append(svg);
  const X = u => PAD + (u - u0) * k, Y = v => PAD + (v1 - v) * k;
  const uv = e => { const b = svg.getBoundingClientRect(); return [u0 + ((e.clientX - b.left) / b.width * W - PAD) / k, v1 - ((e.clientY - b.top) / b.height * H - PAD) / k]; };

  function bind(next) {
    fx = next; key = '';
    const rooms = fx.nav.rooms.filter(r => r.kind !== 'street').sort((a, b) => (a.kind === 'platform') - (b.kind === 'platform') || (a.z ?? a.ramp.z0) - (b.z ?? b.ramp.z0));
    const lo = i => Math.min(...rooms.map(r => r.rect[i])), hi = i => Math.max(...rooms.map(r => r.rect[i]));
    u0 = lo(0); v1 = hi(3);
    const du = hi(2) - u0, dv = v1 - lo(1);
    k = Math.min((W - 2 * PAD) / du, (HMAX - 2 * PAD) / dv); H = Math.max(56, dv * k + 2 * PAD);
    u0 -= ((W - 2 * PAD) / k - du) / 2; v1 += ((H - 2 * PAD) / k - dv) / 2;
    svg.setAttribute('viewBox', `0 0 ${W} ${H.toFixed(1)}`);
    svg.innerHTML = `<g class="rooms">${rooms.map(r => { const [a, b, c, d] = r.rect, L = fx.spec.lines[r.line]; return `<rect data-room="${r.id}" x="${X(a).toFixed(1)}" y="${Y(d).toFixed(1)}" width="${Math.max(1, (c - a) * k).toFixed(1)}" height="${Math.max(1, (d - b) * k).toFixed(1)}"${r.kind === 'platform' && L ? ` style="fill:${L.color}"` : ''}/>`; }).join('')}</g>
      <g class="eye"><circle r="5"/><path d="M-9 0H-3M3 0H9M0-9V-3M0 3V9"/></g><circle class="you" r="4.5"/>
      <g class="cutline"><path class="hit"/><path class="line"/><path class="look"/><path class="look"/></g><circle class="near" r="4.5"/>`;
    sync();
  }
  const q = s => svg.querySelector(s);
  function sync() {
    if (!fx) return;
    const v = fx.view, eye = fx.lookingAt(), me = fx.playerAt(), near = fx.near;
    const now = `${v}|${eye.map(Math.round)}|${me.map(Math.round)}|${fx.sec.axis}${Math.round(fx.sec.at)}|${near}`;
    if (now === key) return; key = now;
    svg.dataset.view = v;
    const inside = ([u, w]) => [Math.min(W - 4, Math.max(4, X(u))), Math.min(H - 4, Math.max(4, Y(w)))];
    q('.eye').setAttribute('transform', `translate(${inside(eye)})`);
    q('.you').setAttribute('transform', `translate(${inside(me)})`);
    q('.near').style.display = near ? '' : 'none'; if (near) q('.near').setAttribute('transform', `translate(${inside(near)})`);
    if (v !== 'section') return;
    const along = fx.sec.axis === 'v', p = along ? Y(fx.sec.at) : X(fx.sec.at); // axis v looks north (-v is behind), axis u looks at -u
    const d = along ? `M2 ${p}H${W - 2}` : `M${p} 2V${H - 2}`, look = x => (along ? `M${x - 5} ${p}l5 -8l5 8z` : `M${p} ${x - 5}l-8 5l8 5z`);
    q('.cutline .hit').setAttribute('d', d); q('.cutline .line').setAttribute('d', d);
    const [a, b] = svg.querySelectorAll('.look'); a.setAttribute('d', look(9)); b.setAttribute('d', look((along ? W : H) - 9));
    svg.style.cursor = along ? 'ns-resize' : 'ew-resize';
  }
  svg.addEventListener('pointerdown', e => { e.preventDefault(); svg.setPointerCapture(e.pointerId); drag = e.pointerId; if (fx.view === 'section') move(e); });
  svg.addEventListener('pointermove', e => { if (drag === e.pointerId && fx.view === 'section') move(e); });
  svg.addEventListener('pointerup', e => { if (drag !== e.pointerId) return; drag = null; if (fx.view !== 'section') fx.goTo(...uv(e)); });
  svg.addEventListener('pointercancel', () => { drag = null; });
  const move = e => { const [u, v] = uv(e); fx.moveSection(fx.sec.axis === 'v' ? v : u); onSection(); };
  return { bind, sync: () => { sync(); if (fx?.view !== 'section') svg.style.cursor = 'pointer'; } };
}
