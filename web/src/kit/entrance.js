// What stands on the sidewalk round a stair to the trains (library/typology.json, family `entrance`): a curb, a railing
// or a dark wall on three sides, and across the closed end, facing you as you go down, a solid panel with the station's
// name. Real entrances open only until there is headroom under the sidewalk (`openingOf`), so the enclosure ends there.
import * as THREE from 'three';
import { canvasTex, P } from '../ink.js';
import { solid, fine, boxGeo, bar, ISO } from './geom.js';
import { dot } from './parts.js';
import { stairPlan } from '../station/stairs.js';

const BLACK = '#17181b', WHITE = '#f7f5ef', LID = 2; // LID: the drawn street slab
// the part of a street stair's run left open to the sky: [u0, v0, u1, v1], from its top until `headroom` clears the slab
export function openingOf(run, ramp, { headroom }) {
  const [u0, v0, u1, v1] = run, along = ramp.axis === 'u', len = along ? u1 - u0 : v1 - v0, up = ramp.z1 > ramp.z0;
  const plan = stairPlan(ramp.z1 - ramp.z0, len), rise = Math.abs(ramp.z1 - ramp.z0) / plan.risers;
  const clear = plan.steps.filter(s => (plan.risers - s.k) * rise >= headroom + LID).at(-1), L = clear ? len - clear.b : len; // from the top
  if (len - L < 3) return [...run];
  return along ? (up ? [u1 - L, v0, u1, v1] : [u0, v0, u0 + L, v1]) : (up ? [u0, v1 - L, u1, v1] : [u0, v0, u1, v0 + L]);
}

// a glass shell's plan over an opening `wid` across and `L` long: half its width and length, where its middle lies, and where
// its three supports stand ([across, in from the open end]): two by the way in, one behind
const SQUARE = 2.8, RIM = Array.from({ length: 64 }, (_, i) => { const g = i / 32 * Math.PI, f = v => Math.sign(v) * Math.abs(v) ** (2 / SQUARE); return [f(Math.cos(g)), f(Math.sin(g))]; }), PROPS = [40, 56, 16]; // how square its outline (a superellipse)
export function shellOver(D, wid, L) {
  const A = wid / 2 + D.over, B = Math.min(D.area / (3.6 * A), A * D.longest), m = L * 0.3; // 3.6: the share of its box it fills, four quarters of 0.9
  return { A, B, m, feet: PROPS.map(i => [wid / 2 + RIM[i][0] * 0.9 * A, m + RIM[i][1] * 0.9 * B]) };
}

const cache = new Map();
function face(key, w, h, draw) { const k = `${key}|${w.toFixed(1)}|${h.toFixed(1)}`; if (!cache.has(k)) cache.set(k, canvasTex(Math.round(w * 48), Math.round(h * 48), draw)); return cache.get(k); }
const font = (g, px, weight = 700) => { g.font = `${weight} ${px}px Helvetica, Arial, sans-serif`; };
const dots = (g, c, x, y, r) => { for (const q of c.routes) { dot(g, q, c, x, y, r); x += r * 2.3; } };
// black enamel, a white rule along the top, the name, then the routes
export const nameFace = (w, h, c) => face(`name|${c.station}|${c.routes}`, w, h, (g, W, H) => {
  g.fillStyle = BLACK; g.fillRect(0, 0, W, H); g.fillStyle = WHITE; g.fillRect(0, H * 0.07, W, Math.max(1, H * 0.025));
  const px = Math.min(H * 0.26, W / Math.max(8, `${c.station} Station`.length) * 1.75), r = Math.min(H * 0.18, W * 0.9 / Math.max(1, c.routes.length) / 2.3);
  g.textAlign = 'left'; g.textBaseline = 'middle'; font(g, px); g.fillText(`${c.station} Station`, W * 0.05, H * 0.32, W * 0.9);
  dots(g, c, W * 0.05 + r, H * 0.7, r);
});
const wordFace = (w, h, bare = false) => face(`subway|${bare}`, w, h, (g, W, H) => { if (!bare) { g.fillStyle = BLACK; g.fillRect(0, 0, W, H); } g.fillStyle = WHITE; if (!bare) g.fillRect(0, H * 0.1, W, Math.max(1, H * 0.04)); g.textAlign = 'center'; g.textBaseline = 'middle'; font(g, Math.min(H * (bare ? 0.9 : 0.5), W * 0.24)); g.fillText('Subway', W / 2, H * 0.58, W * 0.9); });
const dotsFace = (w, h, c) => face(`dots|${c.routes}|${c.color}`, w, h, (g, W, H) => dots(g, c, H / 2, H / 2, H * 0.46));
const mapFace = (w, h, c) => face(`totem|${c.routes}`, w, h, (g, W, H) => { g.fillStyle = BLACK; g.fillRect(0, 0, W, H); g.fillStyle = '#dfe5ea'; g.fillRect(W * 0.08, H * 0.24, W * 0.84, H * 0.5); g.strokeStyle = '#9fb0bd'; g.lineWidth = 1; for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo(W * 0.08, H * (0.24 + i * 0.0625)); g.lineTo(W * 0.92, H * (0.24 + i * 0.0625)); g.stroke(); } g.strokeStyle = c.color; g.lineWidth = W * 0.07; g.beginPath(); g.moveTo(W * 0.35, H * 0.24); g.lineTo(W * 0.62, H * 0.74); g.stroke(); dots(g, { ...c, routes: c.routes.slice(0, 2) }, W * 0.24, H * 0.15, W * 0.13); });

// `open` [u0, v0, u1, v1] is the opening, `end` its open side ('u0' | 'u1' | 'v0' | 'v1'); c = { station, routes, color,
// globe (a type of family entrance_globe), print (a picture for the advertising frame) }. Returns { solid, fine }: what
// carries an outline, with its pictures as children, and the rods too thin for one.
export function entrance(t, open, end, c) {
  const D = t.dims, C = t.colors, [u0, v0, u1, v1] = open, along = end[0] === 'u', wid = along ? v1 - v0 : u1 - u0, L = along ? u1 - u0 : v1 - v0;
  const s0 = { u0, u1, v0, v1 }[end], dir = end[1] === '1' ? -1 : 1;
  const at = (a, s, z) => (along ? [s0 + dir * s, v0 + a, z] : [u0 + a, s0 + dir * s, z]); // a across, s in from the open end
  const p = [], rods = [], pics = [], panes = []; let stood = []; // `stood`: where its supports meet the ground
  const box = (a0, a1, s, e, z0, z1, col) => { const [x, y] = at(a0, s, 0), [q, w] = at(a1, e, 0); p.push([boxGeo(Math.min(x, q), Math.max(x, q), Math.min(y, w), Math.max(y, w), z0, z1), col]); };
  // a picture on a face square to the stair's run, looking back to the open end (n -1) or out over the sidewalk (+1)
  const pic = (tex, a0, a1, s, z0, z1, n) => { const g = new THREE.PlaneGeometry(a1 - a0, z1 - z0), d = dir * n; g.rotateY(along ? (d > 0 ? Math.PI / 2 : -Math.PI / 2) : (d > 0 ? Math.PI : 0)); const [x, y] = at((a0 + a1) / 2, s, 0); g.translate(x, (z0 + z1) / 2, -y); pics.push([g, tex]); };
  // the same on a side, looking away from the stair (n -1: the a = 0 side)
  const sidePic = (tex, a, s, e, z0, z1, n) => { const g = new THREE.PlaneGeometry(e - s, z1 - z0); g.rotateY(along ? (n > 0 ? Math.PI : 0) : (n > 0 ? Math.PI / 2 : -Math.PI / 2)); const [x, y] = at(a, (s + e) / 2, 0); g.translate(x, (z0 + z1) / 2, -y); pics.push([g, tex]); };
  const cw = D.curb_w, ch = D.curb_h, sides = [[-cw, 0, -1], [wid, wid + cw, 1]], mids = [-cw / 2, wid + cw / 2];
  // globes, pylon and map sign stand on one side; which, the record doesn't say. Here the far one, clear of whoever is walking in
  const far = (along ? -ISO.z : ISO.x) > 0 ? 0 : 1;
  for (const [a, b] of sides) box(a, b, 0, L + cw, 0, ch, C.curb);
  box(0, wid, L, L + cw, 0, ch, C.curb);
  const DRAW = {
    // in a building: posts, two rails and pickets round the opening, nothing of the sidewalk's
    inside() {
      const n = D.post_w / 2, H = D.h, back = L + cw / 2, bays = Math.max(1, Math.round(back / D.bay)), post = (a, s) => box(a - n, a + n, s - n, s + n, ch, H, C.steel);
      for (const a of mids) { for (let k = 0; k <= bays; k++) post(a, n + (back - n) * k / bays); }
      const [a0, a1] = mids; for (const z of [ch + 0.25, H]) for (const [p0, p1] of [[[a0, 0], [a0, back]], [[a1, 0], [a1, back]], [[a0, back], [a1, back]]]) rods.push([bar(at(...p0, z), at(...p1, z), z === H ? 0.1 : 0.06, 6), C.steel]);
      for (const [p0, p1] of [[[a0, 0], [a0, back]], [[a1, 0], [a1, back]], [[a0, back], [a1, back]]]) { const l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), m = Math.round(l / D.picket); for (let k = 1; k < m; k++) { const q = [0, 1].map(i => p0[i] + (p1[i] - p0[i]) * k / m); rods.push([bar(at(...q, ch), at(...q, H), 0.04, 4), C.steel]); } }
      return H;
    },
    // painted steel: newels, a top channel, a bottom rail and pickets; at the closed end the name in a frame and an
    // advertising frame over it; a globe on each newel along one side
    railing() {
      const n = D.post_w / 2, H = D.h, post = (a, s, h) => { box(a - n * 1.35, a + n * 1.35, s - n * 1.35, s + n * 1.35, ch, ch + 0.5, C.steel); box(a - n, a + n, s - n, s + n, ch, h, C.steel); box(a - n * 1.3, a + n * 1.3, s - n * 1.3, s + n * 1.3, h, h + 0.14, C.steel); };
      const back = L + cw / 2, front = n * 1.35;
      mids.forEach((a, i) => {
        const g = i === far && c.globe && !D.pylon;
        post(a, front, H + 0.25); post(a, back, H + 0.25);
        const bays = Math.max(1, Math.round((back - front) / D.bay)), step = (back - front) / bays;
        for (let k = 1; k < bays; k++) box(a - n * 0.6, a + n * 0.6, front + k * step - n * 0.6, front + k * step + n * 0.6, ch, H, C.steel);
        box(a - n * 0.8, a + n * 0.8, front, back, H - D.top_h, H, C.top || C.steel); box(a - n * 0.6, a + n * 0.6, front, back, ch + 0.15, ch + 0.32, C.steel);
        for (let s = front + D.picket; s < back - 0.1; s += D.picket) rods.push([bar(at(a, s, ch + 0.3), at(a, s, H - D.top_h), 0.045, 4), C.steel]);
        // the word on a small plate in the middle bay, outside
        if (D.plate_w && back - front > D.plate_w + 2) { const m = front + (Math.floor(bays / 2) + 0.5) * step, w = Math.min(D.plate_w, step - 0.5) / 2, o = i ? 1 : -1, z0 = H - D.top_h - D.plate_h, x = a + o * n * 0.9; box(Math.min(a, x), Math.max(a, x), m - w, m + w, z0, H - D.top_h, BLACK); sidePic(wordFace(2 * w, D.plate_h), x + o * 0.03, m - w, m + w, z0, H - D.top_h, o); }
        if (g) for (const s of [front, back]) globe(a, s, H + 0.25);
      });
      // the closed end
      const a0 = mids[0] + n, a1 = mids[1] - n, z0 = ch + 0.35, z1 = z0 + D.sign_h, y0 = Math.max(H, z1) + 0.3, y1 = y0 + D.ad_h;
      for (const [q, r] of [[ch + 0.1, z0], [z1, y0]]) box(a0, a1, back - n * 0.8, back + n * 0.8, q, r, C.steel);
      box(a0, a1, back - 0.09, back + 0.09, z0, z1, BLACK);
      for (const d of [-1, 1]) pic(nameFace(a1 - a0, D.sign_h, c), a0, a1, back + d * 0.12, z0, z1, d);
      box(a0, a1, back - 0.3, back + 0.3, y0, y1, C.steel);
      for (const d of [-1, 1]) if (c.print) pic(c.print, a0 + 0.2, a1 - 0.2, back + d * 0.33, y0 + 0.2, y1 - 0.2, d);
      if (D.pylon) { const { w, h, band } = D.pylon, a = far ? wid + w / 2 + 0.05 : -w / 2 - 0.05, s = front; box(a - w / 2, a + w / 2, s - w - n, s - n, 0, h - band, C.pylon); box(a - w / 2 - 0.05, a + w / 2 + 0.05, s - w - n - 0.05, s - n + 0.05, h - band, h, C.band); }
      return y1;
    },
    // the renovated stations' dark enclosure: a low wall with glass over it, a solid end with the name let into it, a
    // totem with the map, and at some a flat canopy
    panels() {
      const H = D.h, W = D.wall_h, back = L + cw / 2, posts = [0.25, back - 0.2];
      mids.forEach(a => {
        box(a - cw / 2, a + cw / 2, 0, L + cw, 0, W, C.wall);
        for (const s of [0.25, (0.25 + back) / 2, back - 0.2]) box(a - 0.12, a + 0.12, s - 0.12, s + 0.12, W, H, C.wall);
        for (const z of [0.12, 0.4, 0.68, 1]) rods.push([bar(at(a, 0.25, W + (H - W) * z), at(a, back - 0.2, W + (H - W) * z), z === 1 ? 0.07 : 0.03, 4), z === 1 ? C.wall : C.mesh]);
      });
      box(0, wid, L, L + cw, 0, H, C.wall);
      for (const d of [-1, 1]) pic(nameFace(wid * 0.8, D.sign_h, c), wid * 0.1, wid * 0.9, back + d * (cw / 2 + 0.04), H - D.sign_h - 0.15, H - 0.15, d);
      const { w, d, h, cap } = D.totem, a = mids[far], s = Math.min(L * 0.55, L - w); // it stands in the wall's line
      box(a - d / 2, a + d / 2, s - w / 2, s + w / 2, W, h, BLACK); box(a - d / 2 - 0.02, a + d / 2 + 0.02, s - w / 2 - 0.02, s + w / 2 + 0.02, h, h + cap, C.band);
      for (const n of [-1, 1]) sidePic(mapFace(w, h - W, c), a + n * (d / 2 + 0.03), s - w / 2, s + w / 2, W, h, n);
      if (!D.canopy) return h + cap;
      const { h: ch2, t: ct, over } = D.canopy;
      for (const x of mids) for (const s of [L * 0.45, posts[1]]) box(x - 0.2, x + 0.2, s - 0.2, s + 0.2, W, ch2, C.wall);
      // the roof is drawn as its frame, so the stair under it can be seen from above
      const A0 = mids[0] - over, A1 = mids[1] + over, S0 = L * 0.12, S1 = L + cw + over;
      for (const q of [[A0, A1, S0, S0 + 0.35], [A0, A1, S1 - 0.35, S1], [A0, A0 + 0.35, S0 + 0.35, S1 - 0.35], [A1 - 0.35, A1, S0 + 0.35, S1 - 0.35]]) box(...q, ch2, ch2 + ct, C.wall);
      const zw = [ch2 + 0.08, ch2 + ct - 0.08], word = Math.min(4, (S1 - S0) / 2), rw = Math.min(A1 - A0, c.routes.length * (ct - 0.16) * 1.15);
      for (const [x, n] of [[A0, -1], [A1, 1]]) sidePic(wordFace(word, ct - 0.16, true), x + n * 0.03, S0 + 0.3, S0 + 0.3 + word, ...zw, n);
      if (rw) pic(dotsFace(rw, ct - 0.16, c), A0 + 0.3, A0 + 0.3 + rw, S0 - 0.03, ...zw, -1);
      return ch2 + ct;
    },
    // a glass shell over the whole bank: a granite wall round the opening; over it a square grid of bars curved both
    // ways inside a round edge beam, high over the way in, on three supports. Its published area sets how long it is
    shell() {
      for (const [a0, a1] of sides) box(a0, a1, 0, L + cw, ch, D.h, C.wall);
      box(0, wid, L, L + cw, ch, D.h, C.wall);
      const w = Math.min(wid * 0.8, D.sign_h * 9); pic(nameFace(w, D.sign_h, c), (wid - w) / 2, (wid + w) / 2, L + cw + 0.04, D.h - D.sign_h - 0.3, D.h - 0.3, 1);
      const { A, B, m, feet } = shellOver(D, wid, L), E = SQUARE, ring = RIM; stood = feet.map(([a, s]) => at(a, s, 0).slice(0, 2));
      const [front, rear] = D.rim, mean = (front + rear) / 2, slope = (front - rear) / 2, up = D.top - mean, crown = (up + Math.sqrt(up * up - slope * slope)) / 2; // the crown that makes its highest point `top`
      const z = (x, y) => mean - slope * y + crown * Math.max(0, 1 - x ** E - Math.abs(y) ** E), pt = (x, y) => at(wid / 2 + x * A, m + y * B, z(Math.abs(x), y)), edge = q => (1 - Math.abs(q) ** E) ** (1 / E);
      ring.forEach((q, i) => p.push([bar(pt(...q), pt(...ring[(i + 1) % 64]), D.beam_r, 6), C.steel]));
      for (const [half, place] of [[A, (k, j) => [k, j]], [B, (k, j) => [j, k]]]) { // the bars, one way then the other
        const n = Math.round(2 * half / D.cell); for (let i = 1; i < n; i++) { const k = -1 + 2 * i / n, e = edge(k); for (let j = 0; j < 14; j++) rods.push([bar(pt(...place(k, e * (j / 7 - 1))), pt(...place(k, e * ((j + 1) / 7 - 1))), D.rib_r, 4), C.steel]); }
      }
      const v = [], R = 8, put = (i, j) => { const [x, y] = ring[j % 64], [u, w2, h] = pt(x * i / R, y * i / R); v.push(u, h, -w2); };
      for (let i = 0; i < R; i++) for (let j = 0; j < 64; j++) for (const [a, b] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]]) put(a, b);
      panes.push(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3)));
      PROPS.forEach((i, n) => p.push([bar([...stood[n], 0], pt(...ring[i]), D.prop_r, 8), C.steel]));
      return D.top;
    },
  };
  function globe(a, s, z) {
    const G = c.globe.dims, [u, v] = at(a, s, 0), post = new THREE.CylinderGeometry(G.post_r, G.post_r * 1.3, G.post_h - z, 10).translate(u, (G.post_h + z) / 2, -v);
    p.push([post, C.steel], [new THREE.CylinderGeometry(G.r * 0.5, G.r * 0.3, 0.3, 12).translate(u, G.post_h - 0.1, -v), C.steel]);
    p.push([new THREE.SphereGeometry(G.r, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(u, G.h, -v), c.globe.color], [new THREE.SphereGeometry(G.r, 16, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).translate(u, G.h, -v), c.globe.color_lower || c.globe.color]);
  }
  const h = DRAW[t.look](), m = solid(p);
  for (const [g, tex] of pics) m.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })));
  for (const g of panes) { const q = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: C.glass, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false })); q.raycast = () => {}; q.userData.alpha = 0.35; m.add(q); }
  return { feet: stood, solid: m, fine: fine(rods), h: Math.max(h, c.globe && t.look === 'railing' && !D.pylon ? c.globe.dims.h + c.globe.dims.r : 0) };
}
