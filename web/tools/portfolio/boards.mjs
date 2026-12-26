// The kit: every board and loop on the portfolio page. Numbers and names are read from the data, so a re-run updates them.
// A board = plates (photographs of the live model) + html laid over them, words only where the drawing can't say it. `shot` runs in the page (helpers: plate.mjs).
// A line's route bullets, each in its own MTA colour (black type on the yellow lines); PATH and the like get a pill.
const bullets = (d, l) => (l.routes?.length ? l.routes : [l.name]).map(r => {
  const c = d.system.routes.find(x => x.id === r || x.name === r)?.color || l.color, [R, G, B] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  return `<i class="b${r.length > 2 ? ' w' : ''}" style="background:${c}${R * .3 + G * .59 + B * .11 > 165 ? ';color:#121214' : ''}">${r}</i>`;
}).join('');
const depth = z => `${Math.round(Math.abs(z))} ft`;
const img = p => `<img class="plate" src="${p.main.src}">`;

// the four stations under Fulton St with the space between their levels stretched `K` times; marks() gives each line's
// label spot and the verticals that tie the levels together
const explode = K => {
  const f = __nyt.fx, nav = f.nav, keep = new Set(['lex', 'jz', '23', 'ac']), F = -16;
  const wrap = (g, z) => { const w = new __nyt.scene.constructor(); w.background = null; f.root.add(w); w.add(g); w.position.y = (K - 1) * (z - F); };
  const lift = z => (K - 1) * (z - F);
  f.setView('axon');
  for (const [id, q] of f.parts.rooms) { const r = nav.byId.get(id); if (r.ramp || !(keep.has(r.line) || id === 'conc' || id === 'xfer') || id.startsWith('e-')) hide(q); else wrap(q.group, r.z); }
  for (const q of f.parts.shells.values()) { const r = q.rooms.map(id => nav.byId.get(id)).filter(r => !r.ramp).sort((a, b) => a.z - b.z)[0]; if (keep.has(r.line)) wrap(q.group, r.z); else hide(q); }
  const near = z => [...nav.rooms].filter(r => r.kind === 'platform' && keep.has(r.line)).reduce((a, r) => (Math.abs(r.z - z) < Math.abs(a.z - z) ? r : a)).z;
  for (const q of f.parts.trains) if (keep.has(q.train.t.line)) wrap(q.group, near(q.train.t.rail + 3.6)); else hide(q);
  for (const q of f.parts.tunnels) if (keep.has(q.id.split('-')[0])) wrap(q.group, near(q.z + 3.6)); else hide(q);
  hide(f.parts.lid); hide(f.parts.entrances);
  // things drawn outside any part (people, signs, fittings) stay behind: hide them
  const parts = new Set([...f.parts.rooms.values(), ...f.parts.shells.values(), ...f.parts.trains, ...f.parts.tunnels].map(q => q.group));
  for (const o of f.root.children) if (!o.isScene && !parts.has(o)) o.visible = false;
  look(at(385, 290, -16 + lift(-37) * .92), dir(1, .95, 1), 1230);
  const P = id => nav.byId.get(id), L = (u, v, z) => px(at(u, v, z + lift(z)));
  window.marks = () => ({
    labels: [['lex', 'lex-nb'], ['jz', 'jz-up'], ['jz', 'jz-lo'], ['23', '23-p'], ['ac', 'ac-p']].map(([line, id]) => { const r = P(id), [a, b, c, d] = r.rect; return { line, z: r.z, at: line === 'ac' ? L(c + 330, (b + d) / 2, r.z) : L((a + c) / 2, d + 330, r.z) }; }),
    ties: [[462, 200, P('jz-up').z, P('ac-p').z], [875, 200, P('23-p').z, P('ac-p').z]].map(([u, v, a, b]) => [L(u, v, a), L(u, v, b)]),
  });
};

// the zoom series: the same isometric angle at every scale, full bleed, with only a scale bar.
// `t` aims in station feet (map feet on the map), `s` is the height of the picture in feet, `cut` the level the cut sits at
const iso = ({ t, d = [1, 1, 1], s, cut, map }) => {
  if (map) return look(V(...t), V(...d).normalize(), s);
  __nyt.fx.setView('axon'); __nyt.fx.setCut(cut); look(at(...t), dir(...d), s);
};
const BAR = [5280, 1000, 500, 200, 100, 50, 20, 10, 5, 2];
const zoom = (id, arg) => ({
  id: `zoom-${id}`, plates: { main: { hash: arg.map ? 'map' : 'fulton', shot: iso, arg } },
  html: ({ p }) => { const k = 900 / arg.s, ft = BAR.find(b => b * k < 260);
    return `${img(p)}<div class="scale"><i style="width:${ft * k}px"></i>${ft === 5280 ? '1 mile' : `${ft.toLocaleString('en-US')} ft`}</div>`; },
});

const INK = '#121214', NOTE = '#8a8b90'; // notes are grey and small: colour belongs to the drawing
// the app's isometric angle on paper: feet east, north and up, to feet across and down
const flat = ([x, y, z = 0]) => [(x + y) / Math.SQRT2, (x - y - 2 * z) / Math.sqrt(6)];
const MID = [-90, 520, 0], MADE = .37; // the exploded diagram's centre, and its pixels to a foot

export const BOARDS = [
  {
    id: 'hero', height: 810, // 16:9, the frame of the page's cover
    plates: { main: { hash: 'fulton', size: { h: 810, paper: '#f7f7f7' }, shot: iso, arg: { t: [14, 160, -22], s: 78, cut: -4 } } }, // the page is a light grey behind the cover
    html: ({ p }) => img(p),
  },
  zoom('1-city', { map: true, t: [0, 0, 0], s: 26000 }),
  zoom('2-crossing', { t: [460, 205, -20], s: 260, cut: -6 }),
  zoom('3-path', { t: [-1000, 100, -60], s: 230, cut: -40 }),
  zoom('4-platform', { t: [-418, -60, -28], s: 62, cut: -20 }),
  zoom('5-stairs', { t: [480, 215, -15], s: 46, cut: -6 }),
  zoom('6-wall', { t: [-20, 60, -12], s: 34, cut: -6, d: [1, 1, 1] }),
  zoom('7-turnstiles', { t: [270, 196, -33], s: 26, cut: -25 }),
  zoom('8-column', { t: [18, -20, -12], s: 15, cut: -6 }),
  {
    // the one exploded diagram: how records become a drawing, each step on its own sheet
    id: 'made', height: 1900,
    plates: { main: { hash: 'fulton', arg: { mid: MID, k: MADE }, shot: a => { __nyt.fx.setView('axon'); look(at(...a.mid), dir(1, 1, 1), 900 / a.k); hide(__nyt.fx.parts.lid); noPeople(); } } },
    html: ({ d, p }) => {
      const c = d.fulton, Y = [1560, 1150, 740, 330], o = flat(MID), at = (i, u, v, z = 0) => { const q = flat([u, v, z]); return [(q[0] - o[0]) * MADE + 670, (q[1] - o[1]) * MADE + Y[i]].map(n => n.toFixed(1)); };
      const ring = (i, pts, z) => `M${pts.map(([u, v]) => at(i, u, v, z)).join('L')}`, box = ([a, b, e, f]) => [[a, b], [e, b], [e, f], [a, f], [a, b]];
      const sheet = box([-1180, -560, 1000, 1600]), track = (i, t, z) => ring(i, t.axis === 'v' ? t.range.map(v => [t.at, v]) : t.range.map(u => [u, t.at]), z);
      return `<svg class="plate" viewBox="0 0 1440 1900" fill="none" stroke-linejoin="round">
        ${sheet.slice(0, 4).map(([u, v]) => `<path d="M${at(0, u, v)}L${at(3, u, v)}" stroke="${NOTE}" stroke-width=".8" stroke-dasharray="2 5"/>`).join('')}
        ${[0, 1, 2, 3].map(i => `<path d="${ring(i, sheet)}" stroke="#121214" stroke-opacity=".28" />${[
          () => `<path d="${c.street_plan.road.flat().map(r => ring(0, r)).join('')}" stroke="#121214" stroke-width=".9"/>`,
          () => c.tracks.map(t => `<path d="${track(1, t)}" stroke="${c.lines[t.line]?.color || '#777'}" stroke-width="2"/>`).join('') + c.equipment.map(e => `<circle cx="${at(1, e.u, e.v)[0]}" cy="${at(1, e.u, e.v)[1]}" r="3" fill="${INK}"/>`).join(''),
          () => c.rooms.filter(r => r.rect && r.z != null && r.kind !== 'street').sort((a, b) => a.z - b.z).map(r => `<path d="${ring(2, box(r.rect), r.z)}" fill="#fff" stroke="#121214" stroke-width="1.1"/>`).join(''),
          () => '',
        ][i]()}`).join('')}</svg>
        <img src="${p.main.src}" style="position:absolute;left:-50px;top:${Y[3] - 450}px;width:1440px;height:900px;mix-blend-mode:multiply">
        ${['Streets', 'Tracks, elevators', 'Levels', 'Drawing'].map((t, i) => { const [x, y] = at(i, 1000, 1600); return `<div class="note" style="left:${+x + 18}px;top:${y - 9}px">${t}</div>`; }).join('')}`;
    },
  },
  {
    // the data, drawn the same way: every stop hung from the street at its depth, solid where a record gives it
    id: 'depths',
    html: ({ d }) => {
      const K = 70, S = .0185, o = flat([9500, 14000, 0]), at = (x, y, z = 0) => { const q = flat([x, y, z * K]); return [(q[0] - o[0]) * S + 720, (q[1] - o[1]) * S + 450].map(n => n.toFixed(1)); };
      const st = d.system.stations.map(s => ({ ...s, known: ['rises', 'documented'].includes(s.depth_src), a: at(s.x, s.y), b: at(s.x, s.y, s.z) })).sort((a, b) => a.known - b.known);
      return `<svg class="plate" viewBox="0 0 1440 900" fill="none">
        <path d="${d.system.land.map(l => `M${l.pts.map(q => at(...q)).join('L')}Z`).join('')}" stroke="#121214" stroke-opacity=".3" stroke-width=".7"/>
        ${d.system.routes.map(r => `<path d="${r.lines.map(l => `M${l.map(q => at(...q)).join('L')}`).join('')}" stroke="${r.color}" stroke-width="1.6"/>`).join('')}
        ${st.map(s => `<path d="M${s.a}L${s.b}" stroke="${INK}" stroke-width="${s.known ? 1.4 : .7}" stroke-opacity="${s.known ? 1 : .45}"/><circle cx="${s.b[0]}" cy="${s.b[1]}" r="${s.known ? 4 : 2}" fill="${s.known ? INK : '#fff'}" stroke="${INK}" stroke-width="${s.known ? 0 : .9}" stroke-opacity=".8"/>`).join('')}</svg>
        <div class="note key"><span><i style="background:${INK}"></i>Depth from a record</span><span><i style="border:1px solid ${INK}"></i>Estimated</span><span>Depth × ${K}</span></div>`;
    },
  },
  {
    id: 'section',
    plates: { main: { hash: 'fulton', shot: () => {
      __nyt.fx.setView('section', { axis: 'u', at: 875 }); look(at(875, 178, -32), dir(1, .001, 0), 112);
      window.marks = () => Object.fromEntries([0, -20, -40, -60].map(z => [z, px(at(875, 178, z))[1]]));
    } } },
    html: ({ p }) => `${img(p)}<div style="position:absolute;right:0;top:0;bottom:0;width:86px;background:#fff"></div>${Object.entries(p.main.marks).map(([z, y]) => `<div class="note" style="left:1354px;top:${y}px;width:14px;border-top:1px solid ${NOTE}"></div><div class="note" style="left:1376px;top:${y - 9}px">${+z ? depth(z) : '0'}</div>`).join('')}`,
  },
  {
    id: 'levels',
    plates: { main: { hash: 'fulton', arg: 8, shot: explode } },
    html: ({ d, p }) => `${img(p)}<svg class="plate" viewBox="0 0 1440 900" style="mix-blend-mode:multiply">${p.main.marks.ties.map(([a, b]) => `<path d="M${a} L${b}" stroke="${NOTE}" stroke-dasharray="2 5"/>`).join('')}</svg>
      ${p.main.marks.labels.map(m => `<div class="tag" style="left:${m.at[0]}px;top:${m.at[1]}px;transform:translate(8px,-70%)">${bullets(d, d.fulton.lines[m.line])}<span class="small">${depth(m.z)}</span></div>`).join('')}`,
  },
  {
    id: 'parts',
    specimens: ['fare_control-turnstile', 'column-doric_cast_iron', 'wall-lex-1905', 'escalator-escalator', 'entrance_globe-green', 'stair-street_stair', 'fare_control-heet', 'bench-oak_1973', 'sign-column_name_irt', 'track-ballastless_ties', 'elevator-elevator', 'elevated-steel_el'],
    html: ({ s }) => `<div class="grid" style="inset:40px 60px;grid-template-columns:repeat(4,1fr);gap:70px 60px;align-content:center">${s.map(x => `<img src="${x.src}" style="height:220px;object-fit:contain">`).join('')}</div>`,
  },
  {
    id: 'stations',
    each: d => d.registry.filter(c => c.template).map(c => ({ key: c.id, hash: c.id, size: { w: 330, h: 206 }, shot: () => {
      const f = __nyt.fx; f.setView('axon'); hide(f.parts.lid);
      const u = f.spec.rooms.filter(r => r.kind === 'platform').map(r => r.rect), long = u[0][2] - u[0][0] > u[0][3] - u[0][1];
      const b = [Math.min(...u.map(r => r[0])), Math.min(...u.map(r => r[1])), Math.max(...u.map(r => r[2])), Math.max(...u.map(r => r[3]))];
      const z = Math.min(...f.spec.rooms.filter(r => r.kind === 'platform').map(r => r.z));
      look(at((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, z), long ? dir(1, 1, -1) : dir(1, 1, 1), 470);
    } })),
    html: ({ d, p }) => `<div class="grid" style="inset:0 40px;grid-template-columns:repeat(6,1fr);gap:30px 18px;align-content:center">${Object.entries(p).map(([id, v]) => `<figure><img src="${v.src}"><figcaption class="small">${d.registry.find(x => x.id === id).short}</figcaption></figure>`).join('')}</div>`,
  },
];

export const LOOPS = [
  {
    // the cut sinks from the street to the A and C, then comes back up
    id: 'cover', hash: 'fulton', size: { w: 800, h: 600, scale: 1.5 }, seconds: 5, bounce: true,
    setup: () => { __nyt.fx.setView('axon'); look(at(470, 205, -34), dir(1, 1, 1), 250); },
    frame: k => { const e = k * k * (3 - 2 * k); __nyt.fx.setCut(-1 - 53 * e); },
  },
  {
    // along the uptown 4/5 platform, the view following
    id: 'walk', hash: 'fulton', size: { w: 960, h: 600, scale: 1.5 }, seconds: 7,
    setup: () => { __nyt.fx.walkHere({ id: 'lex-nb' }); __nyt.fx.teleport(18.5, -20, 'lex-nb'); look(at(18.5, -20, -12), dir(1, 1, 1), 62); step(2); for (const code of ['KeyW', 'KeyD']) window.dispatchEvent(new KeyboardEvent('keydown', { code })); },
    frame: () => {},
  },
  {
    // one continuous zoom, from the whole complex to a column on the uptown 4/5 platform
    id: 'dive', hash: 'fulton', size: { w: 960, h: 600, scale: 1.5 }, seconds: 7, bounce: true,
    setup: () => { __nyt.fx.setView('axon'); __nyt.fx.setCut(-6); },
    frame: k => { const e = k * k * (3 - 2 * k), s = 1500 * (13 / 1500) ** e, w = (s - 13) / 1487; look(at(18 + 150 * w, -20 + 210 * w, -12 - 28 * w), dir(1, 1, 1), s); },
  },
];
