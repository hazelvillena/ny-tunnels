// Pixel New Yorkers. Each persona in library/people.json is a list of what they wear and carry; this file draws those
// words, one texel to a tenth of a foot, so a person, a cart and a cello case share the station's scale.
// Original art, built as paper dolls: limbs hang from joints, garments lie over them, then one pass shades every shape
// (light from the upper left, like the station's) and inks the silhouette. Pure arrays, so tests and the reference
// sheet use the same code as the scene.
export const W = 56, H = 76, PX_PER_FT = 10, GROUND = 73;
export const FACINGS = ['se', 'ne', 'sw', 'nw']; // sw and nw mirror se and ne
export const FRAMES = ['idle', 'w0', 'w1', 'w2', 'w3'];
const INK = '#18181a', NAVY = '#1f2550', CX = 24;

// ---------- a grid of slots; each shape gets its own number, so its edge over another can be drawn ----------
class Doll {
  constructor() { this.s = Array(W * H).fill(null); this.p = new Uint16Array(W * H); this.n = 0; }
  part() { this.n++; return this; }
  px(x, y, s) { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= W || y >= H) return; this.s[y * W + x] = s; this.p[y * W + x] = this.n; }
  rect(x0, y0, x1, y1, s) { for (let y = Math.round(y0); y <= y1; y++) for (let x = Math.round(x0); x <= x1; x++) this.px(x, y, s); return this; }
  // spans from the top row down: [x0, x1] per row
  rows(y, spans, s) { spans.forEach(([a, b], i) => this.rect(a, y + i, b, y + i, s)); return this; }
  oval(cx, cy, rx, ry, s) { for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) if (((x - cx) / (rx + 0.3)) ** 2 + ((y - cy) / (ry + 0.3)) ** 2 <= 1) this.px(x, y, s); return this; }
  limb(a, b, w0, w1, s) {
    const n = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), 1));
    for (let i = 0; i <= n; i++) { const t = i / n, w = Math.round(w0 + (w1 - w0) * t), x = Math.round(a[0] + (b[0] - a[0]) * t - (w - 1) / 2), y = Math.round(a[1] + (b[1] - a[1]) * t); this.rect(x, y, x + w - 1, y + Math.min(w, 2) - 1, s); }
    return this;
  }
  line(a, b, s) { return this.limb(a, b, 1, 1, s); }
  ring(cx, cy, r, s) { for (let a = 0; a < 6.283; a += 0.5 / r) this.px(cx + r * Math.cos(a), cy + r * Math.sin(a), s); return this; }
}

// ---------- poses ----------
// thigh and shin swing (px ahead of the hip at knee and ankle), foot lift, and arm swing, near leg first
const STRIDE = {
  idle: { near: [0, 0, 0], far: [0, 0, 0], arm: 0, bob: 0 },
  w0: { near: [4, 6, 0], far: [-2, -6, 1], arm: -4, bob: 1 },
  w1: { near: [1, 0, 0], far: [2, -2, 4], arm: 0, bob: 0 },
  w2: { near: [-2, -6, 1], far: [4, 6, 0], arm: 4, bob: 1 },
  w3: { near: [2, -2, 4], far: [1, 0, 0], arm: 0, bob: 0 },
};

// a rat and its slice: a foot of rat, tail and all
function rat(facing, frame) {
  const g = new Doll(), y = GROUND, up = frame === 'w1' || frame === 'w3' ? 1 : 0, x = CX;
  g.part().line([x - 13, y - 1 - up * 2], [x - 6, y - 1], 'tail');
  g.part().oval(x - 3, y - 3 - up, 4, 2, 'rat').oval(x + 2, y - 3 - up, 1.6, 1.4, 'rat'); g.px(x + 1, y - 5 - up, 'tail');
  if (facing !== 'ne') g.px(x + 3, y - 4 - up, 'eye');
  for (const a of up ? [-5, 1] : [-6, 0]) g.px(x + a, y, 'tail');
  g.part().rows(y - 6 - up, [[4, 11], [4, 11], [5, 10], [5, 9], [6, 8], [6, 7]].map(([a, b]) => [x + a, x + b]), 'cheese').rect(x + 4, y - 6 - up, x + 11, y - 6 - up, 'wood'); g.px(x + 6, y - 4 - up, 'melon'); g.px(x + 9, y - 4 - up, 'melon');
  return g;
}

function body(c, facing, frame) {
  if (c.animal) return rat(facing, frame);
  const g = new Doll(), back = facing === 'ne', S = c.seated ? STRIDE.idle : STRIDE[frame];
  const kid = c.h < 4.7, k = (Math.round(c.h * PX_PER_FT) - 11) / 45; // everything under the head scales with height
  const seat = c.seated ? 15 : 0, foot = GROUND, top = foot - Math.round(c.h * PX_PER_FT) + 1 + S.bob + seat;
  const wide = c.build === 'broad' ? 1 : c.build === 'round' ? 2 : 0, half = (kid ? 4 : 6) + wide * 0.5;
  const neck = top + 11, sh = neck + 2, hip = sh + Math.round(18 * k), L = Math.round(CX - half), R = Math.round(CX + half - 1);
  const has = x => c.carry?.includes(x), wear = c.wear || 'shirt';
  const near = [CX + 3, hip], far = [CX - 3, hip];
  const wears = { shoulder: [[R, sh + 2], [L + 1, sh + 2]], neck, sh, hip, L, R, top, foot, back, k };

  // ----- behind the body -----
  if (c.seated) wheelchair(g, hip, foot, back);
  if (!back) { if (has('guitar')) guitar(g, L - 1, top - 2, hip + 8, false); if (has('backpack')) g.part().rows(sh + 1, Array.from({ length: Math.round(15 * k) }, (_, i) => [L - 4 + (i < 1), L + 1]), 'pack'); if (has('delivery')) g.part().rect(L - 11, sh - 4, L + 1, hip - 1, 'bag').rect(L - 11, sh + 3, L + 1, sh + 3, 'reflect'); }
  // the far arm hangs behind
  arm(g, c, wears, 1, S, has);

  // ----- legs -----
  const leg = (h, [kn, an, up], f) => {
    const hx = h[0], ankle = foot - 3 - up, ky = Math.round((hip + ankle) / 2), s = f ? 'pantsF' : 'pants';
    const bare = c.legs === 'shorts' || c.legs === 'skirt';
    const wd = (kid || c.legs !== 'wide' ? 4 : 5) + (wide > 1 ? 1 : 0);
    if (c.seated) { g.part().limb([hx, hip], [hx + 9, hip + 1], 5, 5, s); g.limb([hx + 9, hip + 1], [hx + 11, foot - 6], 4, 4, s); g.part().rect(hx + 9, foot - 6, hx + 14, foot - 4, f ? 'shoeF' : 'shoe'); return; }
    g.part().limb([hx, hip], [hx + kn, ky], wd, wd - 1, s); g.limb([hx + kn, ky], [hx + an, ankle], bare ? 3 : wd - 1, c.legs === 'wide' ? 6 : bare ? 3 : 4, bare ? (f ? 'skinF' : 'skin') : s);
    if (c.legs === 'cuffed') g.rect(hx + an - 2, ankle - 1, hx + an + 1, ankle, 'cuff');
    // the shoe: a sole one texel longer than its upper, toe forward
    const x = hx + an, y = ankle + 1, d = back ? 0 : 1;
    g.part().rect(x - 2, y, x + 1 + d, y + 1, f ? 'shoeF' : 'shoe').rect(x - 2, y + 2, x + 2 + d, y + 2, 'sole');
    if (c.shoe === 'boot') g.rect(x - 2, y - 4, x + 1, y - 1, f ? 'shoeF' : 'shoe');
  };
  leg(far, S.far, true); leg(near, S.near, false);
  if (c.legs === 'skirt' || c.legs === 'long') {
    const end = c.legs === 'long' ? foot - 5 : hip + Math.round(13 * k), n = end - hip + 3, sw = Math.abs(S.near[1]) / 3;
    g.part().rows(hip - 2, Array.from({ length: n }, (_, i) => [L + 1 - (i / n) * (2 + sw), R - 1 + (i / n) * (3 + sw)]), 'pants');
    for (const x of [L + 3, CX + 2]) g.line([x, hip + 4], [x - 1, end - 1], 'pantsF');
  }

  // ----- torso -----
  const long = { coat: 13, trench: 15, puffer: 5, parka: 11, robe: 24 }[wear] || 0, hem = c.seated ? hip + 1 : hip + Math.round(long * k);
  const torso = Array.from({ length: hem - sh + 1 }, (_, i) => {
    const waist = !wide && i > 6 && i < 14 && !['coat', 'puffer', 'hoodie', 'parka'].includes(wear) ? 1 : 0, belly = wide > 1 && i > 6 && i < 17 ? 1 : 0, flare = i > 17 ? Math.floor((i - 17) / 6) : 0;
    return [L + (i < 1 ? 2 : i < 2 ? 1 : waist) - flare, R - (i < 1 ? 2 : i < 2 ? 1 : 0) + belly + flare];
  });
  g.part().rows(sh, torso, 'top');
  const mid = CX + 2; // the front line sits toward the way they face
  if (wear === 'puffer' || wear === 'parka') for (let y = sh + 4; y < hem; y += 4) g.rect(L, y, R, y, 'topF');
  if (!back) {
    if (['coat', 'trench', 'suit', 'jacket', 'cardigan', 'parka'].includes(wear)) {
      const d = wear === 'suit' ? 9 : wear === 'coat' || wear === 'parka' ? 5 : hem - sh; // how far it stands open
      for (let i = 0; i <= Math.min(d, hem - sh); i++) { const w = wear === 'jacket' || wear === 'cardigan' ? 2 : Math.max(0, (c.portrait ? 3 : 2) - i / (d / 2.2)); g.rect(mid - w, sh + i, mid + w * 0.6, sh + i, 'inner'); }
      g.line([mid, sh + Math.min(d, hem - sh)], [mid, hem], 'topF');
      if (wear === 'suit') { g.line([mid, sh + 1], [mid, sh + 9], c.tie ? 'accent' : 'inner'); if (c.portrait) g.line([mid - 1, sh + 1], [mid - 1, sh + 8], 'accentF'); }
      if (wear === 'trench' || wear === 'coat') for (const y of [sh + 8, sh + 13]) g.px(mid - 2, y, 'topF');
    }
    if (wear === 'shirt' || wear === 'uniform') { g.line([mid, sh], [mid, hem], 'topF'); g.px(mid - 1, sh, 'inner'); g.px(mid + 1, sh, 'inner'); }
    if (wear === 'scrubs') { g.px(mid - 1, sh, 'skin'); g.px(mid, sh, 'skin'); g.px(mid, sh + 1, 'skin'); g.rect(mid - 5, sh + 6, mid - 2, sh + 6, 'topF'); }
    if (wear === 'hoodie') { g.rect(L + 2, sh, R - 1, sh + 1, 'topF'); g.line([mid - 1, sh + 2], [mid - 1, sh + 5], 'inner'); g.line([mid + 1, sh + 2], [mid + 1, sh + 4], 'inner'); g.rect(L + 3, hip - 5, R - 1, hip - 5, 'topF'); }
    if (wear === 'jersey') { g.line([mid, sh], [mid, hem], 'accent'); g.rect(L, hem, R, hem, 'accent'); }
    if (wear === 'stripes') for (let y = sh + 3; y < hem; y += 3) g.rect(L + 1, y, R - 1, y, 'accent');
  } else if (wear === 'stripes') for (let y = sh + 3; y < hem; y += 3) g.rect(L + 1, y, R - 1, y, 'accent');
  if (wear === 'crewneck') { g.rect(L + 1, hip - 1, R - 1, hip, 'topF'); if (!back) { g.rect(mid - 4, sh + 5, mid - 3, sh + 10, 'paper').rect(mid, sh + 5, mid + 1, sh + 10, 'paper').rect(mid - 4, sh + 10, mid + 1, sh + 11, 'paper'); } } // a college's letter
  if (c.over === 'apron') g.part().rect(back ? CX - 1 : L + 2, sh + 6, back ? CX : R, hip + 7, 'accent');
  if (c.over === 'gilet') { g.part().rows(sh, torso.slice(0, hip - sh), 'accent'); if (!back) { g.rect(mid - 1, sh, mid + 1, sh + 2, 'top').rect(mid, sh + 3, mid, sh + 5, 'top'); g.line([mid, sh + 6], [mid, hip - 1], 'accentF'); g.rect(mid + 2, sh + 5, mid + 3, sh + 5, 'reflect'); } }
  if (c.over === 'overalls') { g.part().rect(L + 1, sh + 7, R - 1, hip, 'pants'); g.line([L + 2, sh], [L + 2, sh + 7], 'pants'); g.line([R - 2, sh], [R - 2, sh + 7], 'pants'); g.px(R - 2, sh + 7, 'cuff'); }
  if (c.over === 'vest') { g.part().rows(sh, torso.slice(0, 16), 'vest'); g.rect(L, sh + 6, R, sh + 7, 'reflect').rect(L, sh + 12, R, sh + 13, 'reflect'); g.line([L + 2, sh], [L + 2, sh + 5], 'reflect'); g.line([R - 2, sh], [R - 2, sh + 5], 'reflect'); if (!back) g.line([mid, sh + 1], [mid, sh + 15], 'topF'); }
  if (!long && !c.over && wear !== 'hoodie' && c.legs !== 'skirt') g.rect(L + 1, hip, R - 1, hip, 'belt');
  if (c.neck === 'scarf') { g.part().rect(L + 2, neck, R - 1, neck + 3, 'accent'); if (!back) g.rect(mid - 2, neck + 4, mid, neck + 12, 'accent').rect(mid - 2, neck + 12, mid, neck + 12, 'accentF'); }
  if (c.neck === 'lanyard' && !back) { g.line([L + 4, sh], [mid, sh + 8], 'accent'); g.line([R - 2, sh], [mid, sh + 8], 'accent'); g.rect(mid - 1, sh + 9, mid + 1, sh + 11, 'reflect'); }

  // ----- carried in front of or on the torso -----
  if (has('baby') && !back) { g.part().rect(CX - 2, sh + 4, CX + 5, sh + 13, 'bag'); g.part().oval(CX + 2, sh + 4, 3, 3, 'skin'); g.oval(CX + 2, sh + 1, 3, 1.4, 'accent'); g.px(CX + 3, sh + 5, 'eye'); g.px(CX + 5, sh + 5, 'eye'); }
  if (back) { if (has('backpack')) { const h = Math.round(15 * k); g.part().rows(sh + 1, Array.from({ length: h }, (_, i) => [L + 1 + (i < 1), R - 1 - (i < 1)]), 'pack'); g.rect(L + 2, sh + h - 5, R - 2, sh + h - 5, 'packF'); g.px(CX, sh + 3, 'reflect'); } if (has('delivery')) g.part().rect(L - 2, sh - 4, R + 2, hip - 1, 'bag').rect(L - 2, sh + 3, R + 2, sh + 3, 'reflect'); if (has('guitar')) guitar(g, CX, top + 2, hip + 9, true); }
  else if (has('backpack') || has('delivery') || has('guitar')) g.line([L + 3, sh], [L + 2, sh + 10], has('backpack') ? 'packF' : 'bagF');
  if (has('messenger')) { g.line([L + 1, sh], [R, hip - 2], 'bagF'); g.part().rect(R - 3, hip - 2, R + 4, hip + 5, 'bag').rect(R - 3, hip, R + 4, hip, 'bagF'); }

  if (c.portrait) portrait(g, c.portrait[back ? 'back' : 'front'], neck); else head(g, c, wears, kid, back);
  arm(g, c, wears, 0, S, has);
  props(g, c, wears, S, has);
  return g;
}

// a guest's own head, texel by texel (library/people.json `portrait`), its chin on the neck
const TEXEL = { h: 'hair', b: 'eye', m: 'eye', e: 'eye', s: 'lit', S: 'skinF', g: 'beardF', w: 'white', t: 'white' };
function portrait(g, rows, neck) { g.part().rect(CX - 2, neck - 1, CX + 2, neck + 2, 'skinF'); g.part(); rows.forEach((r, j) => [...r].forEach((t, i) => TEXEL[t] && g.px(CX - 6 + i, neck + 1 - rows.length + j, TEXEL[t]))); }

// `far` 1: the arm behind the body, away from the light
function arm(g, c, { shoulder, hip, sh, k }, far, S, has) {
  const [x, y] = shoulder[far], s = far ? 'sleeveF' : 'sleeve', skin = far ? 'skinF' : 'skin', up = Math.round(9 * k), w = c.wear === 'puffer' || c.wear === 'parka' ? 4 : 3;
  const swing = (far ? -1 : 1) * S.arm * 0.8, pose = far ? c.farArm : c.arm;
  let el = [x + swing * 0.4, y + up], ha = [x + swing + (far ? 0 : 1), y + up + Math.round(8 * k)];
  if (pose === 'phone' || pose === 'read') { el = [x + 1, y + up]; ha = [x + 6, y + up - 4]; }
  if (pose === 'film') { el = [x + 4, y + up - 5]; ha = [x + 9, y - 2]; }
  if (pose === 'push') { el = [x - 1, y + up]; ha = [x + 7, y + up + 3]; }
  if (pose === 'strap') { el = [x + 2, y + up - 1]; ha = [x - 2, y + 4]; }
  if (pose === 'wave') { el = [x + 5, y + up - 6]; ha = [x + 8, y - 8]; }
  if (pose === 'still') { el = [x, y + up]; ha = [x + 1, y + up + Math.round(8 * k)]; }
  g.part().limb([x, y], el, w, w, s);
  if (c.sleeves === 'short') g.limb([el[0], el[1] - 3], ha, 2, 2, skin); else g.limb(el, ha, w, w - 1, s);
  g.part().rect(ha[0] - 1, ha[1], ha[0] + 1, ha[1] + 2, c.gloves ? 'accent' : skin);
  if (pose === 'wave') g.rect(ha[0] - 1, ha[1] - 3, ha[0] - 1, ha[1], skin).rect(ha[0] + 1, ha[1] - 3, ha[0] + 1, ha[1], skin).rect(ha[0] - 2, ha[1] + 1, ha[0] - 2, ha[1] + 1, skin).rect(ha[0] - 1, ha[1] + 3, ha[0] + 1, ha[1] + 3, 'inner'); // an open hand, and a cuff
  g[far ? 'handF' : 'hand'] = ha;
}

function head(g, c, { neck, top }, kid, back) {
  const x = CX + 1, y = top, hs = c.hair || 'short', hat = c.head, cover = hat === 'hijab';
  // long hair falls behind the neck, or over the back
  if (!cover && !back) { if (hs === 'long') g.part().rect(x - 6, y + 4, x - 1, y + 17, 'hair'); if (hs === 'locs' || hs === 'braids') { g.part(); for (let i = 0; i < 4; i++) g.rect(x - 6 + i * 2, y + 5, x - 6 + i * 2, y + 17 - i, i % 2 ? 'hairF' : 'hair'); } if (hs === 'ponytail') g.part().limb([x - 6, y + 3], [x - 8, y + 12], 3, 2, 'hair'); }
  if (hs === 'afro' && !cover) g.part().oval(x - 0.5, y + 3, 7, 6.5, 'hair');
  g.part().rect(x - 2, neck - 1, x + 1, neck + 2, 'skinF');
  // the head: a 3/4 egg, chin toward the way they face
  g.part().rows(y, [[-2, 2], [-4, 3], [-4, 4], [-5, 4], [-5, 4], [-5, 4], [-5, 5], [-4, 4], [-4, 4], [-3, 4], [-2, 3], [-1, 2]].map(([a, b]) => [x + a, x + b]), 'skin');
  if (!back) {
    g.px(x - 3, y + 6, 'skinF'); g.px(x - 3, y + 7, 'skinF');                       // ear
    for (const ex of [x, x + 4]) { if (lum(hex(c.skin)) < 120) g.px(ex - 1, y + 5, 'white'); g.px(ex, y + 5, 'eye'); g.px(ex, y + 6, 'eye'); g.px(ex, y + 4, 'hairF'); }
    g.px(x + 2, y + 7, 'skinF'); g.px(x + 3, y + 7, 'skinF');                       // nose
    g.px(x - 1, y + 8, 'blush'); g.rect(x + 1, y + 9, x + 3, y + 9, 'mouth');       // cheek and a small smile
    if (c.face === 'beard') { g.rows(y + 7, [[-4, -3], [-4, -1], [-3, 4], [-2, 4], [-1, 3]].map(([a, b]) => [x + a, x + b]), 'hair'); g.rect(x + 1, y + 9, x + 3, y + 9, 'mouth'); }
    if (c.face === 'moustache') g.rect(x, y + 8, x + 4, y + 8, 'hair');
    if (c.glasses) { for (const ex of [x, x + 4]) g.rect(ex - 1, y + 7, ex + 1, y + 7, 'glass').px(ex + 1, y + 6, 'glass'); g.px(x + 2, y + 5, 'glass'); g.rect(x - 4, y + 5, x - 2, y + 5, 'glass'); }
  }
  // hair over the crown; from behind it covers all but the nape
  if (!cover && hs !== 'bald') {
    g.part().rows(y - 1, [[-2, 2], [-4, 3], [-5, 4], [-5, 5]].map(([a, b]) => [x + a, x + b]), 'hair');
    if (back) g.rows(y + 3, [[-5, 5], [-5, 5], [-5, 5], [-5, 4], [-4, 4], [-4, 3], [-3, 2]].map(([a, b]) => [x + a, x + b]), 'hair');
    else g.rows(y + 3, [[-5, -1], [-5, -3], [-5, -3], [-5, -4]].map(([a, b]) => [x + a, x + b]), 'hair');
    if (hs === 'curly') for (const [a, b] of [[-6, 1], [-6, 3], [-5, 5], [-4, -1], [-1, -2], [2, -2], [5, 0], [5, 2], [-5, 7]]) g.oval(x + a, y + b, 1, 1, 'hair');
    if (hs === 'bob') g.rect(x - 6, y + 2, x - 3, y + 9, 'hair');
    if (hs === 'bun') g.part().oval(x - 2, y - 3, 2.6, 2.3, 'hair');
    if (back && hs === 'long') g.rect(x - 5, y + 6, x + 4, y + 18, 'hair').line([x, y + 7], [x, y + 17], 'hairF');
    if (back && (hs === 'locs' || hs === 'braids')) for (let i = 0; i < 6; i++) g.rect(x - 5 + i * 2, y + 6, x - 5 + i * 2, y + 17 + i % 2, i % 2 ? 'hairF' : 'hair');
    if (back && hs === 'ponytail') g.part().limb([x - 1, y + 3], [x - 1, y + 15], 4, 2, 'hair');
    if (hs === 'bald') return;
  }
  const crown = (s, d = 0) => g.part().rows(y - 2, [[-3, 2], [-5, 4], [-5, 5], [-6, 5], [-6, 5], [-6, 5]].slice(0, 5 + d).map(([a, b]) => [x + a, x + b]), s);
  if (hat === 'beanie') { crown('hat', 1); g.rect(x - 6, y + 2, x + 5, y + 3, 'hatF'); if (c.pom) g.part().oval(x - 1, y - 4, 1.6, 1.6, 'accent'); }
  if (hat === 'cap') { crown('hat'); back ? g.rect(x - 5, y + 2, x + 4, y + 2, 'hatF') : g.part().rect(x + 1, y + 2, x + 9, y + 3, 'hatF'); }
  if (hat === 'hardhat') { crown('hat'); g.rect(x - 1, y - 3, x + 1, y + 1, 'hatF'); g.rect(x - 7, y + 3, x + 7, y + 3, 'hatF'); }
  if (hat === 'helmet') { g.part().rows(y - 3, [[-3, 2], [-5, 4], [-6, 5], [-7, 6], [-7, 6], [-7, 5]].map(([a, b]) => [x + a, x + b]), 'hat'); for (const a of [-3, 0, 3]) g.line([x + a, y - 2], [x + a - 1, y + 1], 'hatF'); if (!back) g.line([x - 3, y + 3], [x, y + 11], 'eye'); }
  if (hat === 'turban') { g.part().rows(y - 4, [[-2, 2], [-5, 4], [-6, 5], [-6, 6], [-7, 6], [-7, 6], [-6, 6]].map(([a, b]) => [x + a, x + b]), 'hat'); for (const d of [0, 2, 4]) g.line([x - 6, y - 1 + d], [x + 1, y - 4 + d], 'hatF'); }
  if (hat === 'brim') { g.part().rows(y - 4, [[-3, 3], [-4, 4], [-5, 4], [-5, 4], [-5, 5], [-5, 5]].map(([a, b]) => [x + a, x + b]), 'hat').rect(x - 5, y + 1, x + 5, y + 1, 'accent'); g.part().rect(x - 8, y + 2, x + 8, y + 2, 'hat'); }
  if (hat === 'churchhat') { g.part().rect(x - 5, y - 3, x + 4, y + 1, 'hat').rect(x - 5, y, x + 4, y + 1, 'accent').rows(y + 2, [[-9, 8], [-8, 9]].map(([a, b]) => [x + a, x + b]), 'hat'); g.part().oval(x - 5, y - 2, 2.2, 2.2, 'accent'); }
  if (hat === 'bucket') { g.part().rows(y - 3, [[-4, 3], [-5, 4], [-5, 4], [-5, 5], [-5, 5]].map(([a, b]) => [x + a, x + b]), 'hat'); g.part().rows(y + 2, [[-7, 7], [-8, 8]].map(([a, b]) => [x + a, x + b]), 'hat'); }
  if (hat === 'beret') g.part().rows(y - 3, [[-3, 0], [-7, 4], [-8, 5], [-8, 5], [-6, 5]].map(([a, b]) => [x + a, x + b]), 'hat');
  if (hat === 'peaked') { crown('hat'); g.rect(x - 7, y - 2, x + 6, y - 1, 'hat').rect(x - 5, y + 1, x + 5, y + 1, 'hatF'); if (!back) g.part().rect(x + 1, y + 3, x + 8, y + 3, 'eye'); }
  if (cover) {
    g.part();
    if (back) g.rows(y - 2, [[-3, 2], [-5, 4], [-6, 5], ...Array(9).fill([-6, 5]), [-6, 5], [-7, 5], [-7, 6], [-7, 6], [-6, 5]].map(([a, b]) => [x + a, x + b]), 'hat');
    else { g.rows(y - 2, [[-3, 2], [-5, 4], [-6, 5], [-6, 5], [-6, 5]].map(([a, b]) => [x + a, x + b]), 'hat'); g.rows(y + 3, [[-6, -1], ...Array(6).fill([-6, -2]), [-6, -1], [-6, 4], [-6, 4], [-6, 5], [-6, 6], [-5, 5]].map(([a, b]) => [x + a, x + b]), 'hat'); g.line([x - 3, y + 11], [x + 4, y + 14], 'hatF'); g.line([x - 5, y + 3], [x - 5, y + 10], 'hatF'); }
  }
  if (c.hood) { g.part().rows(y - 2, [[-3, 2], [-5, 4], [-6, 5], [-7, 5], ...Array(back ? 8 : 0).fill([-7, 5])].map(([a, b]) => [x + a, x + b]), 'top'); if (!back) g.rows(y + 2, [[-7, -1], ...Array(7).fill([-7, -3]), [-6, -2], [-6, 3]].map(([a, b]) => [x + a, x + b]), 'top').line([x - 3, y + 2], [x - 3, y + 9], 'topF'); }
  if (c.ears === 'headphones') { g.part().rect(x - 4, y - 2, x + 2, y - 2, 'accent').line([x - 5, y - 1], [x - 5, y + 3], 'accent'); g.part().oval(x - 4, y + 6, 1.5, 2, 'accent'); if (back) g.oval(x + 4, y + 6, 1, 2, 'accent'); }
}

// ---------- things carried, wheeled and played ----------
function wheelchair(g, hip, foot, back) {
  g.part().rect(CX - 8, hip - 13, CX - 6, hip + 2, 'metalF');
  g.part().rect(CX - 7, hip + 2, CX + 9, hip + 4, 'metalF');
  g.ring(CX + 11, foot - 2, 2, 'metalF'); g.line([CX + 9, hip + 4], [CX + 13, foot - 4], 'metal'); g.rect(CX + 11, foot - 3, CX + 17, foot - 3, 'metal');
  if (back) g.part().rect(CX - 7, hip - 13, CX + 4, hip - 1, 'bag');
}
function guitar(g, x, y0, y1, back) {
  const m = (y0 + y1) / 2;
  g.part().rect(x - 2, y0 - 3, x + 1, m, 'bag'); g.oval(x - 0.5, m + 2, back ? 5 : 4, 5, 'bag').oval(x - 0.5, y1 - 7, back ? 7 : 5, 7, 'bag');
  g.line([x - 0.5, y0], [x - 0.5, y1 - 3], 'bagF');
}
function props(g, c, { R, sh, hip, foot, back, L }, S, has) {
  const [hx, hy] = g.hand, [fx, fy] = g.handF, roll = Math.round(S.arm / 4);
  const strap = (x, y) => g.line([x, hy + 2], [x, y], 'bagF');
  if (has('phone') && !back) { g.part().rect(hx + 1, hy - 3, hx + 3, hy + 2, 'eye'); g.px(hx + 1, hy - 2, 'screen'); g.px(hx + 1, hy - 1, 'screen'); g.px(hx + 1, hy, 'screen'); }
  if (has('ringlight') && !back) { g.part().ring(hx + 3, hy - 4, 5, 'reflect').ring(hx + 3, hy - 4, 4, 'reflect'); g.part().rect(hx + 2, hy - 7, hx + 4, hy - 1, 'eye'); } // the phone it films with, in its light
  if (has('radio')) { g.part().rect(hx - 6, hy + 4, hx + 8, hy + 12, 'eye').rect(hx - 5, hy + 1, hx + 7, hy + 1, 'metal').line([hx - 5, hy + 1], [hx - 5, hy + 4], 'metal').line([hx + 7, hy + 1], [hx + 7, hy + 4], 'metal'); g.rect(hx - 1, hy + 6, hx + 3, hy + 7, 'accent'); for (const a of [-3, 5]) g.oval(hx + a, hy + 9, 1.5, 1.5, 'metal'); }
  if (has('fruitcart')) { // cut fruit in cups under a striped umbrella
    const x = R + 4, y = hip - 5, w = 17; g.part().line([x + 8, 11], [x + 8, y], 'metal'); g.part();
    for (let i = 0; i < 6; i++) { const h = Math.round(Math.sqrt(1 - ((i - 2.5) / 3.4) ** 2) * 9); g.rect(x - 2 + i * 3.5, 15 - h, x + 1 + i * 3.5, 14, i % 2 ? 'paper' : 'accent'); }
    g.part().rect(x, y + 6, x + w, y + 19, 'bag').rect(x, y + 11, x + w, y + 12, 'accent'); g.part().rect(x - 1, y + 5, x + w + 1, y + 6, 'metal');
    ['mango', 'melon', 'paper', 'leaf', 'mango'].forEach((f, i) => g.part().rect(x + 1 + i * 3.4, y + (i % 2), x + 3 + i * 3.4, y + 4, f).px(x + 2 + i * 3.4, y + 4, 'white'));
    for (const a of [3, w - 3]) g.part().ring(x + a, foot - 3, 3, 'eye').px(x + a, foot - 3, 'metal'); g.line([hx, hy + 1], [x, y + 7], 'metal');
  }
  if (has('book') && !back) g.part().rect(hx - 1, hy - 4, hx + 5, hy + 1, 'accent').rect(hx + 2, hy - 5, hx + 2, hy, 'paper').rect(hx, hy - 5, hx + 4, hy - 5, 'paper');
  if (has('coffee') && !back) g.part().rect(hx, hy - 3, hx + 3, hy + 2, 'paper').rect(hx, hy - 3, hx + 3, hy - 3, 'eye').rect(hx, hy - 1, hx + 3, hy, 'accent');
  if (has('tote')) { strap(hx - 2, hy + 6); strap(hx + 3, hy + 6); g.part().rect(hx - 4, hy + 5, hx + 5, hy + 15, 'bag'); g.rect(hx - 1, hy + 9, hx + 2, hy + 10, 'accent'); }
  if (has('dog')) { strap(hx - 3, hy + 5); strap(hx + 4, hy + 5); g.part().oval(hx + 3, hy + 3, 3, 2.6, 'dog'); g.rect(hx, hy, hx, hy + 2, 'dogF').rect(hx + 4, hy, hx + 4, hy + 1, 'dogF'); g.px(hx + 5, hy + 3, 'eye'); g.px(hx + 3, hy + 2, 'eye'); g.part().rect(hx - 5, hy + 5, hx + 6, hy + 14, 'bag'); }
  if (has('groceries')) { g.part().rect(hx - 3, hy + 3, hx + 4, hy + 12, 'paper').line([hx, hy + 1], [hx, hy + 3], 'bagF'); g.part().oval(hx + 3, hy + 2, 1.6, 2.4, 'leaf').line([hx - 2, hy - 1], [hx - 1, hy + 3], 'accent'); }
  if (has('cooler')) g.part().rect(hx - 4, hy + 4, hx + 6, hy + 13, 'bag').rect(hx - 5, hy + 4, hx + 7, hy + 5, 'paper').line([hx - 3, hy + 2], [hx - 3, hy + 4], 'metal').line([hx + 5, hy + 2], [hx + 5, hy + 4], 'metal').rect(hx - 3, hy + 2, hx + 5, hy + 2, 'metal');
  if (has('flowers') && !back) { g.part().limb([hx + 1, hy + 4], [hx + 4, hy - 5], 2, 5, 'paper'); for (const [a, b, s] of [[2, -8, 'accent'], [5, -9, 'flower'], [7, -7, 'accent'], [4, -6, 'leaf'], [1, -6, 'flower'], [8, -5, 'leaf']]) g.oval(hx + a, hy + b, 1.2, 1.2, s); }
  if (has('portfolio')) g.part().rect(hx - 9, hy + 3, hx + 7, hy + 15, 'bag').rect(hx - 9, hy + 5, hx + 7, hy + 5, 'bagF').rect(hx - 1, hy + 1, hx + 2, hy + 2, 'bagF');
  if (has('board')) { g.part().limb([hx + 1, hy - 8], [hx + 2, hy + 14], 3, 3, 'bag'); g.rect(hx + 3, hy - 5, hx + 4, hy - 3, 'accent').rect(hx + 4, hy + 9, hx + 5, hy + 11, 'accent'); }
  if (has('cane')) { g.part().line([hx + 1, hy], [hx + 2 + roll, foot], 'wood'); g.rect(hx - 1, hy - 1, hx + 2, hy, 'wood'); }
  if (has('whitecane')) { g.part().line([hx + 1, hy], [hx + 12 + roll * 3, foot - 3], 'paper'); g.line([hx + 10 + roll * 3, foot - 6], [hx + 12 + roll * 3, foot], 'accent'); }
  if (has('suitcase')) { const x = fx - 6; g.part().line([fx, fy + 1], [x + 1, hip + 6], 'metalF').rect(x - 6, hip + 5, x + 3, foot - 2, 'bag'); for (const a of [-4, -1, 2]) g.line([x + a, hip + 7], [x + a, foot - 4], 'bagF'); g.rect(x - 5, foot - 1, x - 4, foot, 'eye').rect(x + 1, foot - 1, x + 2, foot, 'eye'); }
  if (has('cart')) { // the two-wheeled wire shopping cart
    const x = R + 6, y = hip - 2; g.part().line([hx, hy + 1], [x, hy + 1], 'metal').line([x, hy + 1], [x + 1, foot - 4], 'metal');
    g.part().rect(x + 1, y + 1, x + 12, y + 17, 'paper'); g.oval(x + 5, y, 3, 2.4, 'leaf').oval(x + 9, y, 2, 2.4, 'flower').rect(x + 2, y - 3, x + 3, y, 'accent');
    for (let i = 0; i <= 12; i += 3) g.line([x + 1 + i, y + 2], [x + 1 + i, y + 17], 'metal'); for (const i of [2, 7, 12, 17]) g.rect(x + 1, y + i, x + 13, y + i, 'metal');
    g.part().ring(x + 4, foot - 3, 3, 'eye'); g.px(x + 4, foot - 3, 'metal');
  }
  if (has('foldbike')) { const x = hx + 7, y = foot - 5; for (const a of [-4, 5]) g.part().ring(x + a, y, 4.4, 'eye').px(x + a, y, 'metal'); g.part().limb([x - 4, y], [x + 1, y - 7], 2, 2, 'bag').limb([x + 1, y - 7], [x + 5, y], 2, 2, 'bag').line([x + 1, y - 8], [x + 1, y - 14], 'metal').rect(x - 1, y - 15, x + 3, y - 14, 'eye').line([hx + 1, hy + 3], [x, y - 8], 'metal'); }
  if (has('gear')) { g.part().rect(hx - 1, hy + 2, hx + 1, hy + 9, 'eye').rect(hx - 2, hy + 9, hx + 2, hy + 12, 'vest'); g.px(hx, hy + 11, 'reflect'); } // hand lantern
  if (c.seated) { g.part().ring(CX - 1, foot - 11, 11, 'eye').ring(CX - 1, foot - 11, 9.5, 'metal').ring(CX - 1, foot - 11, 1.5, 'metal'); for (let a = 0; a < 6.28; a += 0.785) g.line([CX - 1, foot - 11], [CX - 1 + 9 * Math.cos(a), foot - 11 + 9 * Math.sin(a)], 'metal'); if (!back) g.rect(CX - 4, hip - 4, CX + 5, hip - 3, 'eye'); }
}

// ---------- colour ----------
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const lum = ([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b;
const dark = rgb => mix(rgb, hex(NAVY), 0.34), light = rgb => mix(rgb, [255, 250, 236], 0.24);
const FIXED = { eye: '#20202a', reflect: '#e9ece6', glass: '#4a4450', metal: '#b9bfc6', paper: '#f1ead9', leaf: '#5d8a4c', flower: '#e8a33a', wood: '#7a5233', dog: '#d9a565', mango: '#f0a02c', melon: '#e0524c', cheese: '#f2c14e', rat: '#8d8780', tail: '#d3a09a', screen: '#9fd0e6', belt: '#3a3440', vest: '#f1641f', cuff: '#e4dcc8' };
function palette(c) {
  const col = c.color, out = {};
  const base = { ...FIXED, skin: c.skin, hair: c.hairColor, top: col.top, sleeve: c.over === 'vest' && c.sleeves !== 'short' ? col.top : col.sleeve || col.top, pants: col.pants, shoe: col.shoe || '#2b2830', sole: col.sole || '#d8d2c6',
    inner: col.inner || '#ece6d8', accent: col.accent || '#c44536', hat: col.hat || col.top, halo: col.halo || '#f5c32c', bag: col.bag || '#8a5a3a', pack: col.bag || '#3b4a6b' };
  for (const [k, v] of Object.entries(base)) { out[k] = hex(v); out[k + 'F'] = dark(out[k]); }
  // faces stay in good light: skin shades toward a warm brown, never navy
  out.skinF = mix(out.skin, hex('#6b2f2a'), 0.3); out.white = hex('#f4ede2');
  out.lit = out.skin; out.beardF = mix(out.skin, out.hair, 0.72);
  out.mouth = mix(out.skinF, hex('#8c2f2f'), 0.4); out.blush = mix(out.skin, hex('#c8553d'), 0.28);
  return out;
}

// rgba pixels for one frame: a lit left edge, the right side in navy shade, a darker line where one shape lies over
// another, ink round the silhouette
const PLAIN = {}; // slots that take light and shade, by name
const MIRROR = { sw: 'se', nw: 'ne' };
function flip(px) {
  const a = new Uint32Array(px.buffer), out = new Uint32Array(a.length);
  for (let i = 0; i < a.length; i++) out[i - i % W + W - 1 - i % W] = a[i];
  return new Uint8ClampedArray(out.buffer);
}
// a guest stands out: a band of gold round the whole figure, outside its ink, breaking up at its edge
const GLOW = 4;
function glow(out, gold) {
  const pale = light(gold);
  for (let n = 1; n <= GLOW; n++) {
    const was = out.slice(), on = (x, y) => x >= 0 && x < W && y >= 0 && y < H && was[(y * W + x) * 4 + 3];
    for (let y = 1; y < H; y++) for (let x = 1; x < W - 1; x++) {
      if (on(x, y) || !(on(x + 1, y) || on(x - 1, y) || on(x, y + 1) || on(x, y - 1)) || n === GLOW && (x + y) % 2) continue;
      out.set([...(n < GLOW - 1 ? gold : pale), 255], (y * W + x) * 4);
    }
  }
}
export function drawFrame(c, facing, frame) {
  if (MIRROR[facing]) return flip(drawFrame(c, MIRROR[facing], frame));
  const g = body(c, facing, frame), col = palette(c), out = new Uint8ClampedArray(W * H * 4), ink = hex(INK), { s, p } = g;
  // the shape at (x, y), or 0 off the figure
  const at = (x, y) => (x >= 0 && x < W && y >= 0 && y < H && s[y * W + x] ? p[y * W + x] : 0);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, k = s[i], over = Math.max(at(x + 1, y), at(x - 1, y), at(x, y + 1), at(x, y - 1));
    let rgb;
    if (k) {
      rgb = col[k];
      if (PLAIN[k] ??= !/^(eye|mouth|glass|reflect|blush|lit|white|screen|paper)|F$/.test(k)) {
        let r = 1, l = 1; while (r < 9 && at(x + r, y) === p[i]) r++; while (l < 9 && at(x - l, y) === p[i]) l++;
        const w = r + l - 1;
        if (w > 3 && r <= Math.max(1, Math.round(w * 0.28))) rgb = k === 'skin' ? mix(rgb, col.skinF, 0.6) : dark(rgb);
        else if (w > 4 && l === 1) rgb = light(rgb);
        if (over > p[i]) rgb = mix(col[k + 'F'] || rgb, ink, 0.25);
      }
    } else if (over) rgb = ink;
    if (rgb) { const o = i * 4; out[o] = rgb[0]; out[o + 1] = rgb[1]; out[o + 2] = rgb[2]; out[o + 3] = 255; }
  }
  if (c.halo) glow(out, col.halo);
  return out;
}

// sheet: a row per look, a column per facing and frame
export function sheet(cast) {
  const cols = FACINGS.length * FRAMES.length, w = cols * W, h = cast.length * H, data = new Uint8ClampedArray(w * h * 4), seen = {};
  cast.forEach((c, row) => FRAMES.forEach((fr, j) => FACINGS.forEach((fa, i) => {
    const f = seen[fa] = MIRROR[fa] ? flip(seen[MIRROR[fa]]) : drawFrame(c, fa, fr), x0 = (i * FRAMES.length + j) * W, y0 = row * H;
    for (let y = 0; y < H; y++) data.set(f.subarray(y * W * 4, (y + 1) * W * 4), ((y0 + y) * w + x0) * 4);
  })));
  return { data, width: w, height: h, cols };
}
