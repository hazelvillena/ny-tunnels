// Names on the map: its neighbourhoods, then the stations that fit, biggest interchanges first, more as you zoom in.
// Press a station's for its card.
import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';

const FAR = 42000, POOL = 90; // ft of view height where names start; how many can show at once
const HOODS = [46000, 6500], SOME = 26; // ft of view height neighbourhoods are named between; how many at once
const WORD = 7.6, LINE = 12; // px a letter and a line of a neighbourhood's name take (app.css .hood)
// a place that goes by many names takes its first two; long ones stand on two or three lines
const short = name => name.split('-').slice(0, 2).join('-');
export const lines = name => (name.length > 13 ? name.split(/(?<=-)|\s(?=\S{4,})/).reduce((a, w) => (a.length && (a.at(-1) + w).length < 11 ? [...a.slice(0, -1), `${a.at(-1)}${a.at(-1).endsWith('-') ? '' : ' '}${w}`] : [...a, w]), []) : [name]);

export function createNames(parent, { index, onPick, hoods = () => [] }) {
  const order = index.slice().sort((a, b) => !!b.id - !!a.id || b.routes.length - a.routes.length), at = order.map(e => e.stops.reduce((a, s) => (s.z > a.z ? s : a)));
  const pool = [...Array(POOL)].map(() => {
    const el = document.createElement('button'); el.type = 'button'; el.className = 'sname';
    const o = new CSS2DObject(el); o.center.set(0, 0.5); o.visible = false; parent.add(o);
    el.addEventListener('click', () => onPick(o.userData.e)); return o;
  });
  const areas = [...Array(SOME)].map(() => { const el = document.createElement('div'); el.className = 'hood'; const o = new CSS2DObject(el); o.visible = false; parent.add(o); return o; });
  const p = new THREE.Vector3(); let last = 0;
  return {
    step(now, sp, camera, on, exag, peeks, stops = true) { // `stops`: the stations' names too // a place with a peek open has its name there
      if (!on || sp > FAR) { if (last) for (const o of [...pool, ...areas]) o.visible = false; last = 0; return; }
      if (now - last < 220) return; last = now;
      const boxes = [...peeks.rects()], W = innerWidth, H = innerHeight; let n = 0, m = 0;
      const clear = b => !boxes.some(c => b[0] < c[2] && c[0] < b[2] && b[1] < c[3] && c[1] < b[3]);
      if (sp < HOODS[0] && sp > HOODS[1]) for (const h of hoods()) {
        if (m >= SOME) break;
        p.set(h.x, 0, -h.y).project(camera); const x = (p.x + 1) / 2 * W, y = (1 - p.y) / 2 * H, text = lines(short(h.name)), w = Math.max(...text.map(t => t.length)) * WORD / 2 + 4, t = text.length * LINE / 2 + 2, b = [x - w, y - t, x + w, y + t];
        if (b[0] < 4 || b[2] > W - 4 || b[1] < 60 || b[3] > H - 60 || Math.sqrt(h.acres * 43560) / sp * H < w * 1.7 || !clear(b)) continue; // only where the place is as big as its name
        boxes.push(b); const o = areas[m++]; o.position.set(h.x, 0, -h.y); o.visible = true;
        if (o.userData.h !== h) { o.userData.h = h; o.element.replaceChildren(...text.map(s => { const i = document.createElement('span'); i.textContent = s; return i; })); o.element.classList.toggle('park', !!h.park); }
      }
      for (; m < SOME; m++) areas[m].visible = false;
      for (const [i, e] of order.entries()) {
        if (n >= POOL || !stops) break;
        if (peeks.shows(e.id)) continue;
        const s = at[i]; p.set(s.x, s.z * exag, -s.y).project(camera);
        const x = (p.x + 1) / 2 * W, y = (1 - p.y) / 2 * H; if (x < 0 || x > W || y < 0 || y > H) continue;
        const w = 14 + e.name.length * 6.4, b = [x - 6, y - 10, x + w, y + 10];
        if (!clear(b)) continue;
        boxes.push(b);
        const o = pool[n++]; o.position.set(s.x, s.z, -s.y); o.visible = true;
        if (o.userData.e !== e) { o.userData.e = e; o.element.textContent = e.name; o.element.classList.toggle('todo', !e.id); }
      }
      for (; n < POOL; n++) pool[n].visible = false;
    },
  };
}
