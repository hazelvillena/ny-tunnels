// Station names on the map: the ones that fit, biggest interchanges first, more as you zoom in. Press one for its card.
import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';

const FAR = 42000, POOL = 90; // ft of view height where names start; how many can show at once
export function createNames(parent, { index, onPick }) {
  const order = index.slice().sort((a, b) => !!b.id - !!a.id || b.routes.length - a.routes.length), at = order.map(e => e.stops.reduce((a, s) => (s.z > a.z ? s : a)));
  const pool = [...Array(POOL)].map(() => {
    const el = document.createElement('button'); el.type = 'button'; el.className = 'sname';
    const o = new CSS2DObject(el); o.center.set(0, 0.5); o.visible = false; parent.add(o);
    el.addEventListener('click', () => onPick(o.userData.e)); return o;
  });
  const p = new THREE.Vector3(); let last = 0;
  return {
    step(now, sp, camera, on, exag, peeks) { // a place with a peek open has its name there
      if (!on || sp > FAR) { if (last) for (const o of pool) o.visible = false; last = 0; return; }
      if (now - last < 220) return; last = now;
      const boxes = [...peeks.rects()], W = innerWidth, H = innerHeight; let n = 0;
      for (const [i, e] of order.entries()) {
        if (n >= POOL) break;
        if (peeks.shows(e.id)) continue;
        const s = at[i]; p.set(s.x, s.z * exag, -s.y).project(camera);
        const x = (p.x + 1) / 2 * W, y = (1 - p.y) / 2 * H; if (x < 0 || x > W || y < 0 || y > H) continue;
        const w = 14 + e.name.length * 6.4, b = [x - 6, y - 10, x + w, y + 10];
        if (boxes.some(c => b[0] < c[2] && c[0] < b[2] && b[1] < c[3] && c[1] < b[3])) continue;
        boxes.push(b);
        const o = pool[n++]; o.position.set(s.x, s.z, -s.y); o.visible = true;
        if (o.userData.e !== e) { o.userData.e = e; o.element.textContent = e.name; o.element.classList.toggle('drawn', !!e.id); }
      }
      for (; n < POOL; n++) pool[n].visible = false;
    },
  };
}
