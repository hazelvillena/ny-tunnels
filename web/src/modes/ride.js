// Ride mode: a train runs a whole route at its estimated depth while a profile below tracks it.
import * as THREE from 'three';
import { T, DARK_TEXT } from '../theme.js';
import { esc } from '../core/html.js';
import { P, L, Kit } from '../ink.js';
import { ROUTE_ALIAS } from '../city.js';
import { depthOf, depthKnown } from '../data/depth.js';

const $ = id => document.getElementById(id);
const SPEED = 2200;       // ft of route per second at speed 1
const NEAR_FT = 1500;     // a station counts on the route within this of its line
const PROFILE_H = 120;    // px

// `enter(id)` is called when a route button is pressed: the app switches mode, then calls `start(id)`
export function createRide({ scene, city, data, rig, flyTo, cityDir, enter }) {
  const ride = { on: false, route: null, pts: [], cum: [], s: 0, stations: [], speed: 1, playing: true, X: null };
  const rider = new THREE.Group(), kit = new Kit(rider);
  for (let i = 0; i < 3; i++) kit.B(-130 + i * 90, -50 + i * 90, 0, 60, -25, 25, P.steel, { line: L.BOLD, faces: { py: P.steelDark } });
  rider.traverse(o => { o.renderOrder = 30; if (o.material) for (const m of [].concat(o.material)) m.depthTest = false; });
  rider.visible = false;
  scene.add(rider);

  const routesBox = $('routes');
  for (const r of data.routes) {
    const b = document.createElement('button');
    b.className = 'bullet' + (DARK_TEXT.has(r.name) ? ' dark' : '') + (r.name.length > 2 ? ' long' : '');
    b.style.background = r.color; b.textContent = r.name;
    b.title = r.long || `${r.name} line`; b.setAttribute('aria-label', b.title);
    b.dataset.route = r.id;
    b.addEventListener('click', () => enter(r.id));
    routesBox.appendChild(b);
  }
  $('r-play').addEventListener('click', e => { ride.playing = !ride.playing; e.currentTarget.textContent = ride.playing ? 'Pause' : 'Play'; });
  $('r-speed').addEventListener('input', e => { ride.speed = Number(e.target.value); });

  function pointAt(s) {
    const { pts, cum } = ride;
    let i = 1; while (i < cum.length - 1 && cum[i] < s) i++;
    const t = THREE.MathUtils.clamp((s - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]), 0, 1);
    const a = pts[i - 1], b = pts[i], ex = city.exag.scale.y;
    const v = new THREE.Vector3(a[0] + (b[0] - a[0]) * t, (a[2] + (b[2] - a[2]) * t) * ex, -(a[1] + (b[1] - a[1]) * t));
    v.userData = { z: a[2] + (b[2] - a[2]) * t, dir: new THREE.Vector3(b[0] - a[0], 0, -(b[1] - a[1])).normalize() };
    return v;
  }
  function drawProfile() {
    if (!ride.route) return;
    const svg = $('psvg'), W = svg.clientWidth || 600, H = PROFILE_H, total = ride.cum.at(-1), zs = ride.pts.map(p => p[2]);
    const zmin = Math.min(-60, ...zs), zmax = Math.max(40, ...zs);
    const X = d => 8 + (d / total) * (W - 16), Y = z => 10 + (zmax - z) / (zmax - zmin) * (H - 24);
    const path = ride.pts.map((p, i) => `${i ? 'L' : 'M'}${X(ride.cum[i]).toFixed(1)} ${Y(p[2]).toFixed(1)}`).join('');
    const txt = (x, y, t, a = '') => `<text x="${x}" y="${y}" font-family="Archivo Narrow" font-size="11" fill="${T.quiet}" ${a}>${t}</text>`;
    let s = `<rect x="0" y="${Y(0)}" width="${W}" height="${H - Y(0)}" fill="${T.earth}"/><line x1="0" x2="${W}" y1="${Y(0)}" y2="${Y(0)}" stroke="${T.ink}" stroke-width="1.5"/>`;
    s += txt(W - 6, Y(0) - 4, 'street', 'text-anchor="end"');
    for (const z of [-50, -100, -150]) if (z > zmin) s += `<line x1="0" x2="${W}" y1="${Y(z)}" y2="${Y(z)}" stroke="${T.rule}"/>` + txt(4, Y(z) - 3, `−${-z} ft`);
    s += `<path d="${path}" fill="none" stroke="${T.ink}" stroke-width="4.5" stroke-linejoin="round"/><path d="${path}" fill="none" stroke="${esc(ride.route.color)}" stroke-width="2.5" stroke-linejoin="round"/>`;
    const named = []; // depth labels that fit: one that would cover another is left out
    for (const st of ride.stations) {
      const doc = depthKnown(st.s);
      s += `<circle cx="${X(st.d)}" cy="${Y(st.s.z)}" r="${doc ? 4.5 : 2.6}" fill="${doc ? T.ink : T.paper}" stroke="${T.ink}" stroke-width="1.2"${doc ? '' : ' stroke-dasharray="2 1.5"'}/>`;
      const t = `${st.s.name} ${st.s.z} ft`, x = X(st.d) + 6, y = Y(st.s.z), fits = doc && x + t.length * 5.6 < W && !named.some(b => x < b[1] && x + t.length * 5.6 > b[0] && Math.abs(y - b[2]) < 13);
      if (fits) named.push([x, x + t.length * 5.6, y]);
      if (fits) s += `<text x="${X(st.d) + 6}" y="${Y(st.s.z) + 4}" font-family="Archivo Narrow" font-weight="700" font-size="11" fill="${T.ink}">${esc(t)}</text>`;
    }
    s += `<line id="pcur" x1="0" x2="0" y1="4" y2="${H - 4}" stroke="${T.ink}" stroke-width="1.5" stroke-dasharray="3 3"/>`;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = s;
    ride.X = X;
  }
  function start(id) {
    const r = city.routeById[id], line = r.lines.reduce((a, b) => (b.length > a.length ? b : a));
    ride.route = r; ride.pts = line; ride.cum = [0];
    for (let i = 1; i < line.length; i++) ride.cum.push(ride.cum[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
    const key = ROUTE_ALIAS[r.id] || r.id;
    ride.stations = data.stations.filter(s => s.routes.includes(key)).map(s => {
      let bi = 0, bd = Infinity;
      for (let i = 0; i < line.length; i++) { const d = (line[i][0] - s.x) ** 2 + (line[i][1] - s.y) ** 2; if (d < bd) { bd = d; bi = i; } }
      return { s, d: ride.cum[bi], ok: bd < NEAR_FT ** 2 };
    }).filter(x => x.ok).sort((a, b) => a.d - b.d);
    Object.assign(ride, { s: 0, on: true, playing: true }); $('r-play').textContent = 'Pause';
    rider.visible = true;
    routesBox.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.route === id)));
    for (const m of kit.registry) for (const mt of m.material) { mt.color.set(r.color).multiplyScalar(0.92); mt.userData.base = mt.color.clone(); }
    flyTo(pointAt(0), cityDir, 9000, 1500);
    drawProfile();
  }
  function stop() { ride.on = false; rider.visible = false; }
  function step(dt) {
    if (!ride.on) return;
    const total = ride.cum.at(-1);
    if (ride.playing) ride.s = (ride.s + dt * SPEED * ride.speed) % total;
    const p = pointAt(ride.s);
    rider.position.copy(p);
    rider.rotation.y = Math.atan2(-p.userData.dir.z, p.userData.dir.x);
    rider.scale.setScalar(Math.max(0.6, rig.span() / 9000 * 1.6));
    rig.moveBy(p.clone().sub(rig.target()).multiplyScalar(0.08));
    const cur = $('pcur'); if (cur) { const x = ride.X(ride.s); cur.setAttribute('x1', x); cur.setAttribute('x2', x); }
    const next = ride.stations.find(st => st.d >= ride.s) || ride.stations.at(-1);
    const prev = [...ride.stations].reverse().find(st => st.d <= ride.s) || ride.stations[0];
    const near = Math.abs(prev.d - ride.s) < Math.abs(next.d - ride.s) ? prev : next, z = p.userData.z;
    const known = depthKnown(near.s) && Math.abs(near.d - ride.s) < 600;
    $('readout').innerHTML = `<span><b>${esc(ride.route.name)}</b> · ${(ride.s / 5280).toFixed(1)} of ${(total / 5280).toFixed(1)} mi</span>
      <span>Depth <b>${z >= 0 ? '+' : '−'}${Math.abs(Math.round(z))} ft</b> (${known ? depthOf(near.s).word : 'estimated'})</span>
      <span>Next: <b>${esc(next.s.name)}</b> ${next.s.z} ft${depthKnown(next.s) ? ` (${depthOf(next.s).word})` : ''}</span>`;
  }
  return { start, stop, step, drawProfile, get route() { return ride.route; } };
}
