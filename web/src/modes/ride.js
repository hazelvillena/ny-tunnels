// Ride mode: follow a line's trains where they are right now (live/where.js), with the line's depth profile below. When the
// MTA's feed can't be reached, or has no trains for the line, one simulated train runs it instead and the screen says so.
import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { T, DARK_TEXT } from '../theme.js';
import { esc } from '../core/html.js';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { P, Kit, lineMat } from '../ink.js';
import { ROUTE_ALIAS } from '../city.js';
import { depthOf, depthKnown } from '../data/depth.js';
import { createLive } from '../live/feed.js';
import { trainsAt, createWay } from '../live/where.js';

const $ = id => document.getElementById(id);
const SPEED = 2200;       // ft of route per second at speed 1, simulated
const PROFILE_H = 120;    // px
const SPAN = 9000;        // ft of view height a ride opens at
const LOOK = 3000;        // ms the view waits after a drag before it goes back to the train
const WHERE = { tunnel: 'in a tunnel', bridge: 'on a viaduct', open: 'in the open' };
const SHARE = 0.25;       // of a line's stops: a route of its colour with this many of them runs on its track

// a line stations name but the schedule file leaves out (the W at weekends, the Z) runs on the tracks of the routes of its
// colour that serve its stops
export function absent(data) {
  const key = r => ROUTE_ALIAS[r.id] || r.id, have = new Set(data.routes.map(key));
  return [...new Set(data.stations.flatMap(s => s.routes))].filter(n => !have.has(n)).map(name => {
    const own = data.stations.filter(s => s.routes.includes(name)), share = r => own.filter(s => s.routes.includes(key(r))).length / own.length;
    const by = data.routes.filter(r => share(r) >= SHARE).sort((a, b) => share(b) - share(a)), like = by.filter(r => r.color === by[0].color);
    return like.length ? { id: name, name, color: like[0].color, long: `${name} line`, lines: like.flatMap(r => r.lines), ways: like.flatMap(r => r.ways || []) } : null;
  }).filter(Boolean);
}

// `enter(id)` is called when a route button is pressed: the app switches mode, then calls `start(id)`
export function createRide({ scene, city, data, rig, flyTo, cityDir, enter }) {
  const routes = [...data.routes], stations = new Map(data.stations.map(s => [s.id, s]));
  const ride = { on: false, route: null, way: null, line: 0, s: 0, speed: 1, playing: true, X: null, Y: null, trains: new Map(), pick: null, sim: false, live: null };
  for (const r of absent(data)) routes.splice(routes.findLastIndex(x => x.color === r.color) + 1, 0, r); // beside the lines it shares tracks with
  let asked = 0, looked = -LOOK, flown = false;
  const edge = lineMat(1.1), rider = new THREE.Group(), kit = new Kit(rider);
  for (let i = 0; i < 3; i++) kit.B(-130 + i * 90, -50 + i * 90, 0, 60, -25, 25, P.steel, { line: edge, faces: { py: P.steelDark } });
  // it shows through whatever is over it, yet hides its own far side: drawn last, on a cleared depth
  rider.traverse(o => { o.renderOrder = 30; if (o.material) for (const m of [].concat(o.material)) m.transparent = true; });
  rider.children[0].renderOrder = 29; rider.children[0].onBeforeRender = r => r.clearDepth();
  rider.visible = false;
  scene.add(rider);
  // the line you ride, drawn over the others, under the stations' dots
  const own = new THREE.Group(), under = lineMat(8, { depthTest: false }), over = lineMat(5.5, { depthTest: false }); city.root.add(own);
  function highlight(r) {
    for (const o of own.children) o.geometry.dispose(); own.clear(); if (!r) return; over.color.set(r.color);
    for (const [m, order] of [[under, 8.4], [over, 8.6]]) for (const l of r.lines) { const o = new Line2(new LineGeometry().setPositions(l.flatMap(([x, y, z]) => [x, z, -y])), m); o.renderOrder = order; o.frustumCulled = false; own.add(o); }
  }

  const routesBox = $('routes'), look = r => 'bullet' + (DARK_TEXT.has(r.name) ? ' dark' : '') + (r.name.length > 2 ? ' long' : '');
  for (const r of routes) {
    const b = document.createElement('button');
    b.className = look(r); b.style.background = r.color; b.textContent = r.name;
    b.title = r.long || `${r.name} line`; b.setAttribute('aria-label', b.title);
    b.dataset.route = r.id;
    b.addEventListener('click', () => enter(r.id));
    routesBox.appendChild(b);
  }
  $('r-play').addEventListener('click', e => { ride.playing = !ride.playing; e.currentTarget.textContent = ride.playing ? 'Pause' : 'Play'; });
  $('r-speed').addEventListener('input', e => { ride.speed = Number(e.target.value); });
  $('psvg').addEventListener('click', e => { const t = e.target.closest('[data-trip]'); if (t) follow(t.dataset.trip); });
  const turn = by => { const l = inOrder(); if (l.length) follow(l[(l.findIndex(t => t.key === ride.pick) + by + l.length) % l.length].key); };
  $('r-prev').addEventListener('click', () => turn(-1)); $('r-next').addEventListener('click', () => turn(1));
  for (const e of ['pointerdown', 'pointermove', 'wheel']) document.addEventListener(e, v => { if (v.target.tagName === 'CANVAS' && (e !== 'pointermove' || v.buttons)) looked = performance.now(); }, { passive: true });

  const inOrder = () => [...ride.trains.values()].sort((a, b) => a.line - b.line || a.s - b.s);
  const name = stop => stations.get(stop?.slice(0, -1))?.name || '';
  const kindAt = (i, s) => (ride.route.ways?.[i] || []).findLast(w => w[0] <= s + 1)?.[1] || null;
  // the line's stops along the polyline shown: [{ s: station, d: ft along }]
  function stopsOn(i) {
    const key = ROUTE_ALIAS[ride.route.id] || ride.route.id;
    return data.stations.filter(s => s.routes.includes(key)).map(s => ({ s, d: ride.way.on(i, s.id) })).filter(x => x.d !== null).sort((a, b) => a.d - b.d);
  }

  // ---------- the profile ----------
  function drawProfile() {
    if (!ride.route) return;
    const pts = ride.route.lines[ride.line], cum = ride.way.sum[ride.line], ways = ride.route.ways?.[ride.line] || [];
    const svg = $('psvg'), W = svg.clientWidth || 600, H = PROFILE_H, total = cum.at(-1), zs = pts.map(p => p[2]);
    const zmin = Math.min(-60, ...zs), zmax = Math.max(40, ...zs);
    const X = d => 8 + (d / total) * (W - 16), Y = z => 10 + (zmax - z) / (zmax - zmin) * (H - 24), at = d => ride.way.along(ride.line, d).p[2];
    const path = (a, b) => [a, ...cum.filter(c => c > a && c < b), b].map((d, i) => `${i ? 'L' : 'M'}${X(d).toFixed(1)} ${Y(at(d)).toFixed(1)}`).join('');
    const line = path(0, total), txt = (x, y, t, a = '') => `<text x="${x}" y="${y}" font-family="Archivo Narrow" font-size="11" fill="${T.quiet}" ${a}>${t}</text>`;
    let s = `<rect x="0" y="${Y(0)}" width="${W}" height="${H - Y(0)}" fill="${T.earth}"/><line x1="0" x2="${W}" y1="${Y(0)}" y2="${Y(0)}" stroke="${T.ink}" stroke-width="1.5"/>`;
    s += txt(W - 6, Y(0) - 4, 'street', 'text-anchor="end"');
    for (const z of [-50, -100, -150]) if (z > zmin) s += `<line x1="0" x2="${W}" y1="${Y(z)}" y2="${Y(z)}" stroke="${T.rule}"/>` + txt(4, Y(z) - 3, `−${-z} ft`);
    ways.forEach(([a, kind], i) => { // a tunnel's bore, a viaduct's legs
      const b = ways[i + 1]?.[0] ?? total;
      if (kind === 'tunnel') s += `<path d="${path(a, b)}" fill="none" stroke="${T.ink}" stroke-width="9"/><path d="${path(a, b)}" fill="none" stroke="${T.paper}" stroke-width="7"/>`;
      if (kind === 'bridge') for (let x = X(a) + 3; x < X(b); x += 7) { const z = at((x - 8) / (W - 16) * total); if (z > 4) s += `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${Y(z).toFixed(1)}" y2="${Y(0)}" stroke="${T.ink}" stroke-width=".8"/>`; }
    });
    s += `<path d="${line}" fill="none" stroke="${T.ink}" stroke-width="4.5" stroke-linejoin="round"/><path d="${line}" fill="none" stroke="${esc(ride.route.color)}" stroke-width="2.5" stroke-linejoin="round"/>`;
    const named = []; // depth labels that fit: one that would cover another is left out
    for (const st of stopsOn(ride.line)) {
      const doc = depthKnown(st.s);
      s += `<circle cx="${X(st.d)}" cy="${Y(st.s.z)}" r="${doc ? 3.5 : 2.4}" fill="${doc ? T.ink : T.paper}" stroke="${T.ink}" stroke-width="1.2"${doc ? '' : ' stroke-dasharray="2 1.5"'}/>`;
      const t = `${st.s.name} ${Math.round(st.s.z)} ft`, x = X(st.d) + 6, y = Y(st.s.z) + (st.s.z > 0 ? -9 : 16), fits = doc && y < H && y > 9 && x + t.length * 5.6 < W && !named.some(b => x < b[1] && x + t.length * 5.6 > b[0] && Math.abs(y - b[2]) < 13);
      if (fits) { named.push([x, x + t.length * 5.6, y]); s += `<text x="${x}" y="${y}" font-family="Archivo Narrow" font-weight="700" font-size="11" fill="${T.ink}" stroke="${st.s.z > 0 ? T.paper : T.earth}" stroke-width="3" paint-order="stroke">${esc(t)}</text>`; }
    }
    s += '<g id="ptrains"></g>';
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = s;
    Object.assign(ride, { X, Y }); dots();
  }
  // the trains on the profile: a disc each, the one you follow larger
  function dots() {
    const g = $('ptrains'); if (!g) return;
    g.innerHTML = inOrder().filter(t => t.line === ride.line).sort((a, b) => (a.key === ride.pick) - (b.key === ride.pick)).map(t => {
      const on = t.key === ride.pick, x = ride.X(t.s).toFixed(1), y = ride.Y(t.p[2]).toFixed(1);
      return `<g data-trip="${esc(t.key)}"><circle cx="${x}" cy="${y}" r="14" fill="transparent"/><circle cx="${x}" cy="${y}" r="${on ? 8 : 4.5}" fill="${esc(ride.route.color)}" stroke="${T.paper}" stroke-width="${on ? 2 : 1}"/><circle cx="${x}" cy="${y}" r="${on ? 9 : 5}" fill="none" stroke="${T.ink}"/></g>`;
    }).join('');
  }

  // ---------- the trains ----------
  function follow(key) {
    ride.pick = key; looked = -LOOK;
    for (const t of ride.trains.values()) t.el.setAttribute('aria-pressed', String(t.key === key));
    const t = ride.trains.get(key); if (t && t.line >= 0 && t.line !== ride.line) { ride.line = t.line; drawProfile(); } else dots();
    read();
  }
  function drop(t) { scene.remove(t.dot); t.el.remove(); ride.trains.delete(t.key); }
  function add(key) {
    const r = ride.route, el = document.createElement('button'); el.type = 'button';
    el.className = look(r) + ' tr'; el.style.background = r.color; el.textContent = r.name; el.addEventListener('click', () => follow(key)); el.setAttribute('aria-pressed', 'false');
    const t = { key, el, dot: new CSS2DObject(el), line: 0, s: 0, p: null, dir: [1, 0] }; scene.add(t.dot); ride.trains.set(key, t); return t;
  }
  const world = p => new THREE.Vector3(p[0], p[2] * city.exag.scale.y, -p[1]);
  // where the feed says every train is; each eases there along its own track
  function place(now) {
    const seen = new Map(), l = trainsAt(ride.live.feeds(), [ride.route.id, ride.route.id + 'X'], now, id => stations.has(id));
    for (const at of l) {
      let key = `${at.trip} ${at.to}`; while (seen.has(key)) key += '+'; // the MTA gives two trains one id now and then
      const was = ride.trains.get(key), w = ride.way.place(at, was?.line >= 0 ? was.line : ride.line); if (!w) continue;
      const t = was || add(key), far = !t.p || t.line !== w.line || w.line < 0 || Math.abs(t.s - w.s) > 6000;
      Object.assign(t, { at, goal: w.s, line: w.line, dir: w.dir }); if (far) { t.s = w.s; t.p = w.p; }
      if (t.to !== at.to) { t.to = at.to; t.el.title = `${ride.route.name} to ${name(at.to)}`; t.el.setAttribute('aria-label', t.el.title); }
      seen.set(key, t);
    }
    for (const t of [...ride.trains.values()]) if (!seen.has(t.key)) drop(t);
  }
  // the simulated train, end to end of the longest line
  function pretend(dt) {
    const t = ride.trains.get('sim') || add('sim'), total = ride.way.sum[ride.line].at(-1); t.line = ride.line;
    if (ride.playing) ride.s = (ride.s + dt * SPEED * ride.speed) % total;
    t.s = t.goal = ride.s; const w = ride.way.along(t.line, t.s); t.p = w.p; t.dir = w.dir;
  }

  // ---------- what it says ----------
  const say = (el, html) => { if (el.dataset.was !== html) { el.dataset.was = html; el.innerHTML = html; } };
  function status(now) {
    const { live, sim } = ride, n = ride.trains.size, ts = Math.max(0, ...live.feeds().map(f => f.ts || 0)), box = $('r-live'), waiting = live.status === 'connecting';
    box.className = sim ? 'off' : waiting ? '' : 'on';
    say(box.querySelector('span'), waiting ? 'Finding the trains…' : !sim ? `Live from the MTA: ${n} train${n === 1 ? '' : 's'}` : live.active() ? 'Not live: the MTA lists no trains on this line right now.' : 'Not live: the MTA’s train data can’t be reached.');
    say(box.querySelector('small'), sim ? 'This train is simulated.' : waiting || !ts ? '' : `${Math.max(0, Math.round((now - ts) / 5) * 5)} s ago`);
    $('r-sim').hidden = !sim; document.querySelector('#profile .who').classList.toggle('many', n > 1);
  }
  function read() {
    const t = ride.trains.get(ride.pick), r = ride.route; if (!r) return;
    if (!t?.p) { say($('readout'), ''); return; }
    const z = Math.round(t.p[2]), kind = t.line >= 0 && kindAt(t.line, t.s), now = Date.now() / 1000, at = t.at;
    let near = null, where;
    if (ride.sim) {
      const l = stopsOn(t.line), next = l.find(x => x.d >= t.s) || l.at(-1); near = l.reduce((a, b) => (Math.abs(b.d - t.s) < Math.abs(a.d - t.s) ? b : a), l[0])?.s;
      where = `<span>Next: <b>${esc(next?.s.name || '')}</b></span>`;
    } else {
      const min = at.due ? Math.round((at.due - now) / 60) : 0;
      if (at.stop) near = stations.get(at.stop.slice(0, -1));
      where = at.stop ? `<span>At <b>${esc(name(at.stop))}</b></span>` : `<span>Next: <b>${esc(name(at.next))}</b>${min > 0 ? ` in ${min} min` : ', arriving'}</span>`;
    }
    const word = near && depthKnown(near) && Math.abs(near.z - z) < 3 ? depthOf(near).word : 'estimated';
    say($('readout'), `<span><b>${esc(r.name)}${t.to ? ` to ${esc(name(t.to))}` : ''}</b>${ride.sim ? ' (simulated)' : ''}</span>${where}<span><b>${Math.abs(z)} ft ${z < 0 ? 'under' : 'over'} the street</b>${kind ? `, ${WHERE[kind]}` : ''} (${word})</span>`);
  }

  // ---------- on, off, each frame ----------
  function clear() { for (const t of [...ride.trains.values()]) drop(t); ride.pick = null; rider.visible = false; }
  function start(id) {
    const r = routes.find(x => x.id === id) || routes[0], again = ride.route === r && ride.on; if (again) return;
    clear(); ride.live?.stop();
    Object.assign(ride, { route: r, way: createWay(r.lines, stations) });
    const serves = r.lines.map((_, i) => stopsOn(i).length), long = serves.indexOf(Math.max(...serves)); // the track with the most of its stops
    Object.assign(ride, { line: long, s: 0, on: true, playing: true, sim: false, live: createLive([], [r.id]).start() }); $('r-play').textContent = 'Pause';
    asked = 0; flown = false;
    routesBox.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.route === r.id)));
    for (const m of kit.registry) for (const mt of m.material) { mt.color.set(r.color).multiplyScalar(0.92); mt.userData.base = mt.color.clone(); }
    highlight(r);
    flyTo(world(ride.way.along(long, ride.way.sum[long].at(-1) / 2).p), cityDir, SPAN * 4, 1500);
    drawProfile(); status(0); read();
  }
  function stop() { ride.on = false; ride.live?.stop(); clear(); highlight(null); }
  function step(dt) {
    if (!ride.on) return;
    own.scale.y = city.exag.scale.y;
    const t0 = performance.now(), now = Date.now() / 1000;
    if (t0 - asked > 500) {
      asked = t0; const was = ride.sim, { live } = ride;
      if (live.active()) { if (was) ride.trains.has('sim') && drop(ride.trains.get('sim')); place(now); }
      ride.sim = live.status !== 'connecting' && (!live.active() || !ride.trains.size);
      if (ride.sim && !was) clear();
      if (ride.sim) pretend(0);
      if (!ride.trains.has(ride.pick)) { // the first one, or the next after a train that ended its trip: the nearest to the middle of the line, or to it
        const c = ride.last && flown ? ride.last : ride.way.along(ride.line, ride.way.sum[ride.line].at(-1) / 2).p, d = t => Math.hypot(t.p[0] - c[0], t.p[1] - c[1]);
        const best = inOrder().sort((a, b) => d(a) - d(b))[0]; if (best) follow(best.key);
      }
      status(now); read(); dots();
    }
    if (ride.sim) pretend(dt);
    for (const t of ride.trains.values()) {
      if (t.line >= 0) { t.s += (t.goal - t.s) * Math.min(1, dt * 2); t.p = ride.way.along(t.line, t.s).p; }
      t.dot.position.copy(world(t.p));
    }
    const t = ride.trains.get(ride.pick); rider.visible = !!t; if (!t) return;
    const p = world(t.p); ride.last = t.p;
    rider.position.copy(p); rider.rotation.y = Math.atan2(t.dir[1], t.dir[0]); rider.scale.setScalar(Math.max(0.6, rig.span() / 9000 * 1.6));
    if (!flown) { flown = true; flyTo(p, cityDir, SPAN, 1500); } else if (!rig.flying && !rig.held && t0 - looked > LOOK) rig.moveBy(p.sub(rig.target()).multiplyScalar(0.08));
  }
  return { start, stop, step, drawProfile, get route() { return ride.route; }, get state() { return ride; } };
}
