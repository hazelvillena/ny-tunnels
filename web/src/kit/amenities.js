// What fills a room (library/typology.json, family `amenity`): clocks, signs, maps, posters, machines, booths and
// lights. One frame for all of them: a runs along the thing's width, s comes out of its face, h up from the floor.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTex } from '../ink.js';
import { V, solid, boxGeo, bar } from './geom.js';

const STEEL = '#c2c7cb', DARK = '#24262e', BLACK = '#141414', WHITE = '#f7f5ef', AMBER = '#f2b233', BLUE = '#2f62b5', RED = '#c8322b', GLASS = '#a9c0cc';
const PX = 40;
const faceMat = t => new THREE.MeshBasicMaterial({ map: t, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
const cache = new Map(), tex = (key, w, h, draw) => { if (!cache.has(key)) cache.set(key, canvasTex(Math.round(w * PX), Math.round(h * PX), draw)); return cache.get(key); };

// `at` {u, v, z, axis, n}: the width runs along `axis`, the face looks along the other axis, toward n (+1 or -1)
const kit = ({ u, v, z, axis, n = 1 }) => {
  const p = [], P3 = (a, s, h) => axis === 'u' ? [u + a, v + n * s, z + h] : [u + n * s, v + a, z + h];
  const box = (a0, a1, s0, s1, h0, h1, c) => { const [x0, y0] = P3(a0, s0, 0), [x1, y1] = P3(a1, s1, 0); p.push([boxGeo(Math.min(x0, x1), Math.max(x0, x1), Math.min(y0, y1), Math.max(y0, y1), z + h0, z + h1), c]); };
  const rod = (a, b, r, c) => p.push([bar(P3(...a), P3(...b), r), c]);
  // a picture on the face at depth s, on the front (side 1) or the back (-1)
  const plane = (a0, a1, s, h0, h1, side = 1) => {
    const g = new THREE.PlaneGeometry(a1 - a0, h1 - h0), d = n * side;
    g.rotateY(axis === 'u' ? (d > 0 ? Math.PI : 0) : (d > 0 ? Math.PI / 2 : -Math.PI / 2));
    const [x, y] = P3((a0 + a1) / 2, s, 0); g.translate(x, z + (h0 + h1) / 2, -y); return g;
  };
  return { p, box, rod, plane, done: (pics = []) => { const m = solid(p); for (const [g, t] of pics) m.add(new THREE.Mesh(g, faceMat(t))); return m; } };
};

const DRAW = {
  // twin-faced arrivals screen on two hangers
  clock(at, { w, h, d, bottom }, { routes = [], color, top }) {
    const k = kit(at), t = tex(`clock|${routes}|${w}|${h}`, w, h, (g, W, H) => {
      g.fillStyle = '#10131c'; g.fillRect(0, 0, W, H);
      [0, 1].forEach(i => { const y = H * (0.28 + i * 0.44), r = routes[i % (routes.length || 1)]; if (r) { g.fillStyle = color; g.beginPath(); g.arc(H * 0.32, y, H * 0.17, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = `700 ${H * 0.25}px Helvetica, Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(r, H * 0.32, y + 1); }
        g.fillStyle = AMBER; g.fillRect(H * 0.64, y - H * 0.06, W * 0.42, H * 0.12); g.fillRect(W * 0.78, y - H * 0.06, W * 0.13, H * 0.12); });
    });
    k.box(-w / 2, w / 2, -d / 2, d / 2, bottom, bottom + h, DARK);
    for (const a of [-w / 3, w / 3]) k.rod([a, 0, bottom + h], [a, 0, top], 0.05, DARK);
    return k.done([[k.plane(-w / 2 + 0.1, w / 2 - 0.1, d / 2 + 0.02, bottom + 0.08, bottom + h - 0.08), t], [k.plane(-w / 2 + 0.1, w / 2 - 0.1, -d / 2 - 0.02, bottom + 0.08, bottom + h - 0.08, -1), t]]);
  },
  // black enamel sign with route bullets and the direction, a white rule along the top (Graphics Standards Manual)
  hangsign(at, { w, h, d, bottom }, { routes = [], color, text = '', top }) {
    const k = kit(at), t = tex(`sign|${routes}|${text}|${w}|${h}`, w, h, (g, W, H) => {
      g.fillStyle = BLACK; g.fillRect(0, 0, W, H); g.fillStyle = WHITE; g.fillRect(0, H * 0.1, W, Math.max(1, H * 0.04));
      const r = H * 0.27; let x = H * 0.45;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const q of routes) { g.fillStyle = color; g.beginPath(); g.arc(x, H * 0.58, r, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = `700 ${r * 1.45}px Helvetica, Arial, sans-serif`; g.fillText(q, x, H * 0.6); x += r * 2.3; }
      g.fillStyle = '#fff'; g.textAlign = 'left'; g.font = `600 ${H * 0.42}px Helvetica, Arial, sans-serif`; g.fillText(text, x - r * 0.4, H * 0.6, W - x);
    });
    k.box(-w / 2, w / 2, -d / 2, d / 2, bottom, bottom + h, BLACK);
    for (const a of [-w * 0.4, w * 0.4]) k.rod([a, 0, bottom + h], [a, 0, top], 0.04, DARK);
    return k.done([[k.plane(-w / 2, w / 2, d / 2 + 0.02, bottom, bottom + h), t], [k.plane(-w / 2, w / 2, -d / 2 - 0.02, bottom, bottom + h, -1), t]]);
  },
  // the conductor points at this striped board to show the train is berthed right
  zebra(at, { w, h, d, bottom }, { top }) {
    const k = kit(at), n = 7;
    for (let i = 0; i < n; i++) k.box(-w / 2 + i * w / n, -w / 2 + (i + 1) * w / n, -d / 2, d / 2, bottom, bottom + h, i % 2 ? WHITE : BLACK);
    for (const a of [-w / 3, w / 3]) k.rod([a, 0, bottom + h], [a, 0, top], 0.04, DARK);
    return k.done();
  },
  // blue-lit intercom on a post: red for an emergency, green for information
  helppoint(at, { w, h, d }) {
    const k = kit(at);
    k.box(-w / 2, w / 2, -d / 2, d / 2, 0, h - 0.9, STEEL); k.box(-w / 2 + 0.05, w / 2 - 0.05, -d / 2 + 0.05, d / 2 - 0.05, h - 0.9, h, BLUE);
    for (const s of [1, -1]) { const f = s * d / 2, q = (a0, a1, h0, h1, c) => k.box(a0, a1, Math.min(f, f + s * 0.05), Math.max(f, f + s * 0.05), h0, h1, c); q(-w * 0.36, w * 0.36, 3.1, 5.3, DARK); q(-0.2, 0.2, 4.4, 4.8, RED); q(-0.2, 0.2, 3.6, 4.0, '#3f8f5a'); }
    return k.done();
  },
  // a card machine: angled screen, reader, tray, a coloured header
  vending(at, { w, h, d }) {
    const k = kit(at);
    k.box(-w / 2, w / 2, 0, d, 0, h - 0.7, STEEL); k.box(-w / 2, w / 2, 0, d + 0.12, h - 0.7, h, BLUE);
    k.box(-w * 0.36, w * 0.1, d, d + 0.06, 3.5, 5.0, '#16202e'); k.box(-w * 0.32, w * 0.06, d + 0.06, d + 0.09, 3.6, 4.9, '#8fc4dd');
    k.box(w * 0.2, w * 0.38, d, d + 0.14, 3.6, 4.5, BLACK); k.box(w * 0.2, w * 0.38, d, d + 0.08, 4.65, 4.9, AMBER);
    k.box(-w * 0.3, w * 0.3, d, d + 0.08, 1.5, 2.1, BLACK); k.box(-w / 2 - 0.02, w / 2 + 0.02, 0, d + 0.04, 0, 0.35, DARK);
    return k.done();
  },
  // two-sided case on feet: the system map on one side, the neighbourhood on the other. Drawn from our own lines
  mapcase(at, { w, h, d }) {
    const k = kit(at), t = tex(`map|${w}|${h}`, w, h, (g, W, H) => {
      g.fillStyle = '#e9e2cf'; g.fillRect(0, 0, W, H); g.fillStyle = '#b9d3df'; g.beginPath(); g.moveTo(0, 0); g.lineTo(W * 0.2, 0); g.lineTo(W * 0.32, H * 0.7); g.lineTo(W * 0.1, H); g.lineTo(0, H); g.fill();
      g.beginPath(); g.moveTo(W * 0.56, 0); g.lineTo(W * 0.66, 0); g.lineTo(W * 0.5, H * 0.62); g.lineTo(W * 0.62, H); g.lineTo(W * 0.36, H); g.lineTo(W * 0.42, H * 0.6); g.fill();
      g.lineWidth = W * 0.022; g.lineCap = 'round';
      [['#ee352e', [0.42, 0.02, 0.38, 0.6, 0.72, 0.95]], ['#00933c', [0.52, 0.02, 0.45, 0.6, 0.86, 0.72]], ['#0039a6', [0.36, 0.06, 0.34, 0.62, 0.95, 0.86]], ['#ff6319', [0.88, 0.14, 0.42, 0.42, 0.6, 0.98]], ['#fccc0a', [0.95, 0.06, 0.4, 0.5, 0.5, 0.98]], ['#b933ad', [0.4, 0.33, 0.7, 0.3, 0.97, 0.2]]].forEach(([c, q]) => { g.strokeStyle = c; g.beginPath(); g.moveTo(q[0] * W, q[1] * H); g.quadraticCurveTo(q[2] * W, q[3] * H, q[4] * W, q[5] * H); g.stroke(); });
      g.fillStyle = BLACK; g.fillRect(0, 0, W, H * 0.09);
    });
    for (const a of [-w / 2 + 0.2, w / 2 - 0.2]) k.box(a - 0.12, a + 0.12, -d / 2, d / 2, 0, h, STEEL);
    k.box(-w / 2, w / 2, -d / 2, d / 2, 1.6, h, STEEL);
    return k.done([[k.plane(-w / 2 + 0.25, w / 2 - 0.25, d / 2 + 0.02, 1.9, h - 0.25), t], [k.plane(-w / 2 + 0.25, w / 2 - 0.25, -d / 2 - 0.02, 1.9, h - 0.25, -1), t]]);
  },
  // the agent's booth: steel base, glass all round, a counter and a lit header
  booth(at, { w, h, d }) {
    const k = kit(at), a = w / 2;
    k.box(-a, a, 0, d, 0, 3.2, '#8c3b32'); k.box(-a - 0.1, a + 0.1, -0.05, d + 0.35, 3.2, 3.4, STEEL);
    k.box(-a + 0.1, a - 0.1, 0.1, d - 0.1, 3.4, h - 1, GLASS);
    for (const x of [-a, -a / 3, a / 3, a]) for (const s of [0, d]) k.box(Math.max(-a, x - 0.1), Math.min(a, x + 0.1), Math.max(0, s - 0.1), Math.min(d, s + 0.1), 3.4, h - 1, STEEL);
    k.box(-a - 0.25, a + 0.25, -0.05, d + 0.25, h - 1, h, DARK); k.box(-a * 0.7, a * 0.7, d + 0.25, d + 0.3, h - 0.8, h - 0.2, WHITE);
    k.box(-0.6, 0.6, d + 0.0, d + 0.08, 3.9, 4.9, '#e9dfc4');
    return k.done();
  },
  // a two-tube strip light under the ceiling
  striplight(at, { len, w, h }, { top }) {
    const k = kit(at), z = top - at.z;
    k.box(-len / 2, len / 2, -w / 2, w / 2, z - h, z, STEEL);
    for (const s of [-w / 4, w / 4]) k.box(-len / 2 + 0.1, len / 2 - 0.1, s - 0.07, s + 0.07, z - h - 0.1, z - h, '#fff4cf');
    return k.done();
  },
};
export const amenity = (t, at, ctx = {}) => DRAW[t.look](at, t.dims, { ...ctx, top: ctx.top !== undefined && t.look !== 'striplight' ? ctx.top - at.z : ctx.top });

// ---------- posters: one atlas of original prints, a frame round each ----------
const PRINTS = [
  (g, W, H) => { g.fillStyle = '#1f2550'; g.fillRect(0, 0, W, H); g.fillStyle = '#f2c230'; g.beginPath(); g.arc(W * 0.66, H * 0.28, W * 0.2, 0, 7); g.fill(); g.fillStyle = '#f7f5ef'; for (const [x, h] of [[0.06, 0.4], [0.22, 0.56], [0.36, 0.34], [0.52, 0.5], [0.7, 0.42], [0.84, 0.3]]) g.fillRect(x * W, H - h * H, W * 0.12, h * H); },
  (g, W, H) => { g.fillStyle = '#e9b7a6'; g.fillRect(0, 0, W, H); g.fillStyle = '#5d8a4c'; for (let i = 0; i < 5; i++) { g.beginPath(); g.ellipse(W * 0.5 + (i - 2) * W * 0.13, H * 0.52 - Math.abs(i - 2) * -9, W * 0.08, H * 0.24, (i - 2) * 0.35, 0, 7); g.fill(); } g.fillStyle = '#c8553d'; g.fillRect(W * 0.3, H * 0.68, W * 0.4, H * 0.22); },
  (g, W, H) => { g.fillStyle = '#c8553d'; g.fillRect(0, 0, W, H); g.fillStyle = '#f7f5ef'; g.beginPath(); g.arc(W / 2, H * 0.42, W * 0.32, 0, 7); g.fill(); g.fillStyle = '#c8553d'; g.beginPath(); g.arc(W / 2, H * 0.42, W * 0.18, 0, 7); g.fill(); g.fillStyle = '#1f2550'; g.fillRect(W * 0.14, H * 0.8, W * 0.72, H * 0.07); },
  (g, W, H) => { g.fillStyle = '#f7f5ef'; g.fillRect(0, 0, W, H); ['#c8553d', '#f2c230', '#2f8a76', '#33568c'].forEach((c, i) => { g.fillStyle = c; g.fillRect(W * 0.12, H * (0.12 + i * 0.13), W * (0.76 - i * 0.14), H * 0.09); }); g.fillStyle = '#1f2550'; g.fillRect(W * 0.12, H * 0.76, W * 0.5, H * 0.03); g.fillRect(W * 0.12, H * 0.83, W * 0.36, H * 0.03); },
  (g, W, H) => { g.fillStyle = '#2f8a76'; g.fillRect(0, 0, W, H); g.fillStyle = '#f2e6c8'; g.beginPath(); g.moveTo(W * 0.1, H * 0.78); g.quadraticCurveTo(W * 0.5, H * 0.1, W * 0.9, H * 0.78); g.fill(); g.strokeStyle = '#1f2550'; g.lineWidth = W * 0.03; for (let x = 0.2; x < 0.9; x += 0.15) { g.beginPath(); g.moveTo(W * x, H * 0.86); g.lineTo(W * x, H * 0.4); g.stroke(); } g.fillStyle = '#1f2550'; g.fillRect(0, H * 0.8, W, H * 0.05); },
  (g, W, H) => { g.fillStyle = '#f2c230'; g.fillRect(0, 0, W, H); g.fillStyle = '#1f2550'; g.fillRect(W * 0.2, H * 0.2, W * 0.6, H * 0.34); g.fillStyle = '#f7f5ef'; g.fillRect(W * 0.26, H * 0.25, W * 0.2, H * 0.14); g.fillRect(W * 0.54, H * 0.25, W * 0.2, H * 0.14); g.fillStyle = '#c8553d'; g.beginPath(); g.arc(W * 0.33, H * 0.62, W * 0.07, 0, 7); g.arc(W * 0.67, H * 0.62, W * 0.07, 0, 7); g.fill(); g.fillStyle = '#1f2550'; g.fillRect(W * 0.2, H * 0.78, W * 0.6, H * 0.05); },
];
const atlas = () => tex('posters', PRINTS.length * 2.4, 3, (g, W, H) => PRINTS.forEach((f, i) => { const w = W / PRINTS.length; g.save(); g.translate(i * w, 0); g.beginPath(); g.rect(0, 0, w, H); g.clip(); f(g, w, H); g.restore(); }));
export function posters(t, ats) {
  const { w, h, d, bottom } = t.dims, pieces = [], pics = [];
  ats.forEach((at, i) => {
    const k = kit(at); k.box(-w / 2, w / 2, 0.02, d, bottom, bottom + h, DARK); pieces.push(...k.p);
    const g = k.plane(-w / 2 + 0.15, w / 2 - 0.15, d + 0.02, bottom + 0.15, bottom + h - 0.15), q = (i * 5) % PRINTS.length, uv = g.attributes.uv;
    for (let j = 0; j < uv.count; j++) uv.setX(j, (q + uv.getX(j)) / PRINTS.length); pics.push(g);
  });
  const m = solid(pieces); m.add(new THREE.Mesh(mergeGeometries(pics), faceMat(atlas()))); return m;
}
