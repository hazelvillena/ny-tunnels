// The kit: every board and loop on the portfolio page. Numbers and names are read from the data, so a re-run updates them.
// A board = plates (photographs of the live model) + html laid over them. `shot` runs in the page (helpers: plate.mjs).
// A line's route bullets, each in its own MTA colour (black type on the yellow lines); PATH and the like get a pill.
const bullets = (d, l) => (l.routes?.length ? l.routes : [l.name]).map(r => {
  const c = d.system.routes.find(x => x.id === r || x.name === r)?.color || l.color, [R, G, B] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  return `<i class="b${r.length > 2 ? ' w' : ''}" style="background:${c}${R * .3 + G * .59 + B * .11 > 165 ? ';color:#121214' : ''}">${r}</i>`;
}).join('');
const depth = z => `${Math.round(Math.abs(z))} ft`;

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

const known = d => d.system.stations.filter(s => ['rises', 'documented'].includes(s.depth_src)).sort((a, b) => b.z - a.z);

// the mind map's lines: bullet, name, colour, side, height, stops, still to build
const ideaLines = d => [
  ['W', 'Why', '#EE352E', 'l', 340, ['Subway information is everywhere, and flat', 'I wanted the whole spatial picture', 'Cite what’s true, mark what’s filled in', 'A place to explore, like a dungeon']],
  ['D', 'Data', '#0062CF', 'l', 520, ['MTA open data', 'OpenStreetMap', 'NYC street plans', 'Wikipedia, cited']],
  ['S', 'System', '#00933C', 'l', 700, [`${Object.values(d.fulton.types).flatMap(Object.values).length} types of part, each with a source`, 'Rules that turn records into depth', 'Templates that draft a station', 'Checks on every drawing']],
  ['V', 'Views', '#FCCC0A', 'r', 340, ['Axon', 'Section', 'Plan', 'Walk']],
  ['E', 'Explore', '#FF6319', 'r', 520, ['Cut it at any depth', 'Walk platform to platform', 'Ride a line', 'See how each part is known']],
  ['N', 'Next', '#B933AD', 'r', 700, [`${d.total - d.registry.length} more stations`, 'Other people down there with you', 'Yelling, shoulder-checks, thrown trash'], true],
];

export const BOARDS = [
  {
    id: 'hero', low: true, height: 810, // 16:9, the frame of the page's cover
    title: 'What’s under New York, drawn at true depth.',
    sub: () => 'An explorable isometric drawing of the subway, built from public records.',
    plates: { main: { hash: 'fulton', shot: () => { __nyt.fx.setView('axon'); look(at(215, 250, -40).add(V(-150, 0, 150)), dir(1, 1, 1), 1690); hide(__nyt.fx.parts.lid); noPeople(); } } },
    html: ({ p }) => `<img class="plate" src="${p.main.src}">`,
  },
  {
    // the mind map, as a transit map: what goes in on the left, what comes out on the right
    id: 'idea', dark: true, wide: true, title: 'Why draw the subway again?',
    sub: () => 'What it’s for, what it runs on, and where it’s going.',
    html: ({ d }) => {
      const X = { l: [122, 242, 362, 482], r: [958, 1078, 1198, 1318] }, C = [720, 520];
      return `<svg class="plate" viewBox="0 0 1440 900" fill="none" stroke-linejoin="round" stroke-linecap="round">${ideaLines(d).map(([, , c, side, y, stops, dash]) => {
        const xs = X[side].slice(0, stops.length), end = side === 'l' ? xs[0] : xs.at(-1), bend = C[0] + (side === 'l' ? -1 : 1) * Math.abs(y - C[1]);
        return `<path d="M${end} ${y} L${bend} ${y} L${C}" stroke="${c}" stroke-width="9"${dash ? ' stroke-dasharray="1 16"' : ''}/>${xs.map(x => `<circle cx="${x}" cy="${y}" r="7.5" fill="#f6f6f4" stroke="#121214" stroke-width="3"/>`).join('')}`;
      }).join('')}<rect x="630" y="488" width="180" height="64" rx="32" fill="#f6f6f4" stroke="#121214" stroke-width="5"/></svg>
      <div class="tag" style="left:720px;top:520px;color:#121214;font-size:21px;font-weight:600;letter-spacing:-.02em">NY Tunnels</div>
      ${ideaLines(d).map(([k, name, c, side, y, stops]) => `<div style="position:absolute;${side === 'l' ? 'left:110px' : `left:${X.r[0] - 12}px`};top:${y - 60}px;display:flex;align-items:center;gap:7px;font-size:21px;font-weight:500;letter-spacing:-.02em"><i class="b" style="background:${c}${c === '#FCCC0A' ? ';color:#121214' : ''};width:26px;height:26px;font-size:15px;margin:0">${k}</i>${name}</div>
        ${stops.map((t, i) => `<div style="position:absolute;left:${X[side][i] - 57}px;top:${y + 20}px;width:114px;text-align:center;font-size:13.5px;line-height:1.35;color:#c9c9cc">${t}</div>`).join('')}`).join('')}`;
    },
  },
  {
    id: 'city', title: 'The subway map is flat.',
    wide: true, sub: d => `So I started with depth: ${d.system.routes.length} routes and ${d.system.stations.length} stops, each at its own level.<br>Most depths are still estimates, and marked that way.`,
    plates: { main: { hash: 'map', shot: () => look(V(9500, 0, -27500), V(.9, .8, 1.1).normalize(), 40000) } },
    html: ({ p }) => `<img class="plate" src="${p.main.src}">`,
  },
  {
    id: 'section', title: 'Cut the street open.',
    sub: () => 'A slice under William St. Solid black is whatever the cut went through.', wide: true,
    plates: { main: { hash: 'fulton', shot: () => {
      __nyt.fx.setView('section', { axis: 'u', at: 875 }); look(at(875, 178, -26), dir(1, .001, 0), 122);
      window.marks = () => Object.fromEntries([0, -20, -40, -60].map(z => [z, px(at(875, 178, z))[1]]));
    } } },
    html: ({ p }) => `<img class="plate" src="${p.main.src}">${Object.entries(p.main.marks).map(([z, y]) => `<div style="position:absolute;right:24px;top:${y}px;transform:translateY(-50%);background:#f6f6f4;border-radius:11px;padding:2px 10px;font-size:13px;font-weight:600">${+z ? depth(z) : 'Street'}</div>`).join('')}`,
  },
  {
    // every stop whose depth comes from a record, hung from the street in feet
    id: 'depth', dark: true, wide: true, title: 'No open dataset has depth. The elevators do.',
    sub: d => `Many elevator records list their rise. Added up from the street, they reach the platform.<br>That gives ${known(d).filter(s => s.depth_src === 'rises').length} stops a depth so far. Another ${known(d).filter(s => s.depth_src === 'documented').length} come from published figures.`,
    html: ({ d }) => {
      const st = known(d), x0 = 92, dx = (1440 - 2 * x0) / (st.length - 1), y0 = 480, k = 1.9;
      const col = s => d.system.routes.find(r => r.id === s.routes[0] || r.name === s.routes[0]).color;
      return `<svg class="plate" viewBox="0 0 1440 900" font-family="Instrument Sans">
        ${[-50, -100, -150].map(z => `<path d="M64 ${y0 - z * k}H1376" stroke="#fff" stroke-opacity=".13"/><text x="26" y="${y0 - z * k + 4}" fill="#8d8e94" font-size="12.5">${-z}</text>`).join('')}
        <path d="M64 ${y0}H1376" stroke="#f6f6f4" stroke-width="1.5"/>
        ${st.map((s, i) => { const x = x0 + i * dx, y = y0 - s.z * k, up = s.z > 0, c = col(s), hollow = s.depth_src === 'documented';
          return `<path d="M${x} ${y0}V${y}" stroke="${c}" stroke-width="5"/><circle cx="${x}" cy="${y}" r="7" fill="${hollow ? '#121214' : c}" stroke="${hollow ? c : '#121214'}" stroke-width="${hollow ? 3.5 : 0}"/>
            <text transform="translate(${x + 4} ${up ? y0 + 12 : y0 - 12}) rotate(-90)" text-anchor="${up ? 'end' : 'start'}" fill="#dcdcde" font-size="12.5">${s.name}</text>
            <text x="${x}" y="${up ? y - 14 : y + 23}" text-anchor="middle" fill="#f6f6f4" font-size="12.5" font-weight="600">${Math.round(Math.abs(s.z))}</text>`; }).join('')}
        <g font-size="13.5" fill="#dcdcde" transform="translate(64 836)"><circle cx="6" cy="-5" r="6" fill="#f6f6f4"/><text x="22">Summed from elevator and escalator rises</text><circle cx="326" cy="-5" r="5" stroke="#f6f6f4" stroke-width="3" fill="none"/><text x="342">Published figure</text><text x="478" fill="#8d8e94">Feet above or below the street</text></g></svg>`;
    },
  },
  {
    // one fact, followed from the open record to the drawing
    id: 'trace', title: 'Two elevator records, one platform.',
    sub: () => 'Crown Hts-Utica Av: how a depth gets from the MTA’s open data into the drawing.',
    plates: { main: { hash: 'crown-hts-utica-av-34', size: { w: 860, h: 900 }, shot: () => {
      const f = __nyt.fx, s = f.sections[0]; f.setView('section', { axis: s.axis, at: s.at });
      const q = f.nav.byId.get('34-p1').rect, m = (q[1] + q[3]) / 2, t = z => (s.axis === 'u' ? at(s.at, m + 40, z) : at(m + 40, s.at, z));
      look(t(-27), s.axis === 'u' ? dir(1, .001, 0) : dir(0, .001, 1), 100);
      window.marks = () => Object.fromEntries([0, -13, -39.2].map(z => [z, px(t(z))[1]]));
    } } },
    html: ({ d, p }) => {
      const m = p.main.marks, el = d.open('345').equipment, bar = (a, b, e) => `<div style="position:absolute;left:624px;top:${m[a]}px;height:${m[b] - m[a]}px;width:9px;background:#e0362c;border:solid #f6f6f4;border-width:2px 0"></div><div style="position:absolute;right:${1440 - 612}px;top:${(m[a] + m[b]) / 2}px;transform:translateY(-50%);text-align:right;white-space:nowrap"><b style="font-size:26px;font-weight:500;letter-spacing:-.02em">${e.rise_ft.toFixed(2)} ft</b><br><small>${e.code}</small></div>`;
      const z = d.specs['crown-hts-utica-av-34'].rooms.find(r => r.id === '34-p1').z;
      return `<img src="${p.main.src}" style="position:absolute;left:640px;top:0;width:800px;height:900px;object-fit:cover">${bar(0, -13, el[0])}${bar(-13, -39.2, el[1])}
        <div style="position:absolute;left:64px;top:250px;width:400px;display:grid;gap:26px">${[['1. The records', el.slice(0, 2).map(e => `{ code: "${e.code}",\n  links: ["${e.links.join('", "')}"],\n  rise_ft: ${e.rise_ft} }`).join('\n')], ['2. The rule', 'z = 0\nfor rise in rises:   # street, down\n    z -= rise'], ['3. The model', `platform.z = ${z}\ndepth_src: "${d.system.stations.find(s => s.id === '250').depth_src}"`]]
          .map(([t, c]) => `<div><b>${t}</b><pre>${c}</pre></div>`).join('')}</div>`;
    },
  },
  {
    id: 'levels', title: 'One corner, four stations.',
    sub: d => { const y = ['lex', 'jz', '23', 'ac'].map(k => d.fulton.lines[k].opened); return `Fulton St opened in pieces between ${Math.min(...y)} and ${Math.max(...y)}. Here the levels are pulled apart to show how they cross.`; },
    plates: { main: { hash: 'fulton', arg: 8, shot: explode } },
    html: ({ d, p }) => `<img class="plate" src="${p.main.src}"><svg class="plate" viewBox="0 0 1440 900" style="mix-blend-mode:multiply">${p.main.marks.ties.map(([a, b]) => `<path d="M${a} L${b}" stroke="#8a8b90" stroke-dasharray="5 4"/>`).join('')}</svg>
      ${p.main.marks.labels.map(m => `<div class="tag" style="left:${m.at[0]}px;top:${m.at[1]}px;transform:translate(8px,-70%)">${bullets(d, d.fulton.lines[m.line])}<b style="margin-left:4px">${depth(m.z)} down</b><br><small>opened ${d.fulton.lines[m.line].opened}</small></div>`).join('')}`,
  },
  {
    id: 'views', title: 'Four drawings of one model.',
    sub: () => 'The drawings an architect would make, except you can move through them.', wide: true,
    plates: {
      Axon: { hash: 'fulton', size: { w: 648, h: 290 }, shot: () => { __nyt.fx.setView('axon'); __nyt.fx.setCut(-6); look(at(460, 205, -20), dir(1, 1, 1), 150); noPeople(); } },
      Section: { hash: 'fulton', size: { w: 648, h: 290 }, shot: () => { __nyt.fx.setView('section', { axis: 'u', at: 463 }); look(at(463, 190, -33), dir(1, .001, 0), 84); } },
      Plan: { hash: 'fulton', size: { w: 648, h: 290 }, shot: () => { __nyt.fx.setView('plan'); __nyt.fx.setCut(-10); look(at(-70, 330, -20), dir(0, 1, .002), 1150); noPeople(); } },
      Walk: { hash: 'fulton', size: { w: 648, h: 290 }, shot: () => { __nyt.fx.walkHere({ id: 'lex-nb' }); step(5); look(at(18, -20, -14), dir(1, 1, 1), 58); __nyt.fx.stopFollow(); } },
    },
    html: ({ p }) => `<div style="position:absolute;left:64px;top:222px;display:grid;grid-template-columns:1fr 1fr;gap:14px 16px">${Object.entries(p).map(([k, v]) => `<figure><img src="${v.src}" style="width:648px;height:290px;object-fit:cover;display:block;border-radius:6px;background:#fff"><figcaption style="font-weight:600;font-size:14px;padding-top:6px">${k}</figcaption></figure>`).join('')}</div>`,
  },
  {
    id: 'sources', title: 'Every part says how we know it.',
    sub: () => 'One switch colours the whole drawing by where each part came from, guesses included.',
    plates: { main: { hash: 'fulton', shot: () => {
      __nyt.fx.setView('axon'); __nyt.fx.setCut(-4); document.querySelector('#t-truth').click(); look(at(110, 300, -30), dir(1, 1, 1), 400); noPeople();
      window.marks = () => __nyt.fx.kinds();
    } } },
    html: ({ p }) => `<img class="plate" src="${p.main.src}"><div style="position:absolute;left:64px;bottom:64px;display:grid;gap:14px;background:#f6f6f4;padding:18px 22px 18px 0">${[['sourced', '#1f9e89', 'From a public record'], ['derived', '#3f74d8', 'Worked out from records by a rule'], ['estimated', '#f0a818', 'My best guess, drawn dashed'], ['artistic', '#d24f9e', 'Atmosphere, not data']]
      .map(([k, c, t]) => `<div style="display:grid;grid-template-columns:12px 66px 1fr;gap:12px;align-items:baseline"><i style="width:12px;height:12px;border-radius:50%;background:${c}"></i><b style="font-size:22px;font-weight:500;letter-spacing:-.02em">${(p.main.marks[k] || 0).toLocaleString('en-US')}</b><span><b>${k[0].toUpperCase() + k.slice(1)}</b><br><small>${t}</small></span></div>`).join('')}</div>`,
  },
  {
    id: 'parts', title: 'A kit of parts.',
    sub: d => `${Object.values(d.fulton.types).flatMap(Object.values).length} types so far, each with real sizes and a source. The station is only ever assembled from these.`,
    specimens: ['fare_control-turnstile', 'column-doric_cast_iron', 'wall-lex-1905', 'escalator-escalator', 'entrance_globe-green', 'stair-street_stair', 'fare_control-heet', 'bench-oak_1973', 'wall-irt-1918', 'track-ballastless_ties', 'sign-column_name_irt', 'elevator-elevator', 'tunnel_box-cut_and_cover', 'elevated-steel_el', 'platform_edge-tactile_24'],
    html: ({ s }) => `<div style="position:absolute;left:52px;right:52px;top:244px;display:grid;grid-template-columns:repeat(5,1fr);gap:6px 12px">${s.map(x => `<figure style="text-align:center"><img src="${x.src}" style="width:100%;height:172px;object-fit:contain;display:block"><small>${x.name}</small></figure>`).join('')}</div>`,
  },
  {
    id: 'stations', title: d => `${d.registry.length} drawn. ${d.total - d.registry.length} to go.`,
    sub: () => 'Fulton St is drawn by hand. The rest are drafted from open data by the same kit, then checked.',
    each: d => d.registry.filter(c => c.template).map(c => ({ key: c.id, hash: c.id, size: { w: 300, h: 190 }, shot: () => {
      const f = __nyt.fx; f.setView('axon'); hide(f.parts.lid);
      const u = f.spec.rooms.filter(r => r.kind === 'platform').map(r => r.rect), long = u[0][2] - u[0][0] > u[0][3] - u[0][1];
      const b = [Math.min(...u.map(r => r[0])), Math.min(...u.map(r => r[1])), Math.max(...u.map(r => r[2])), Math.max(...u.map(r => r[3]))];
      const z = Math.min(...f.spec.rooms.filter(r => r.kind === 'platform').map(r => r.z));
      look(at((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, z), long ? dir(1, 1, -1) : dir(1, 1, 1), 440);
    } })),
    html: ({ d, p }) => `<div style="position:absolute;left:52px;right:52px;top:226px;display:grid;grid-template-columns:repeat(6,1fr);gap:0 10px">${Object.entries(p).map(([id, v]) => { const c = d.registry.find(x => x.id === id); return `<figure style="text-align:center"><img src="${v.src}" style="width:100%;height:124px;object-fit:cover;display:block"><small style="font-size:12px;display:block;white-space:nowrap;margin-top:-2px"><span style="zoom:.72">${Object.values(d.specs[id].lines).map(l => bullets(d, l)).join('')}</span> ${c.short}</small></figure>`; }).join('')}</div>`,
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
];
