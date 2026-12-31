import './canvas-stub.js';
import { describe, it, expect } from 'vitest';
import { complexes } from './complexes.js';
import { normalizeSpec } from '../src/data/spec.js';
import { buildNav } from '../src/nav/navmesh.js';
import { buildComplex, stepTrain } from '../src/station/build.js';
import { createRiders } from '../src/station/riders.js';
import { standAt, randFrom } from '../src/people/guest.js';

const seeded = (s = 7) => () => (s = (s * 16807) % 2147483647) / 2147483647;
function station(raw, rnd = seeded()) {
  const spec = normalizeSpec(structuredClone(raw)), nav = buildNav(spec), cx = buildComplex(spec, nav), at = new Map();
  const trains = cx.parts.trains.map(p => { p.train.phase = 'gone'; stepTrain(p, 0); p.train.phase = 'gone'; return p.train; });
  const riders = createRiders({ nav, keeps: cx.keeps, trains, rnd, people: cx.npcs.map(g => ({ g, ...g.userData.spot })), put: (g, u, v, z) => at.set(g, [u, v, z]), redress: (g, walks) => { g.children[0].userData.look = { seated: !walks && rnd() < 0.3 }; } });
  const folk = () => [...riders.plats.values()].flatMap(P => P.folk);
  const call = (tr, secs, each = () => {}) => { tr.low = tr.stop; tr.phase = 'dwell'; for (let t = 0; t < secs; t += 0.1) { riders.step(0.1); each(); } tr.phase = 'out'; riders.step(0.1); };
  return { nav, cx, trains, riders, folk, call, at };
}
const only = globalThis.process?.env.ONLY;
describe.each(complexes.filter(([id]) => !only || only.split(',').includes(id)))('%s: riders', (id, raw) => {
  it('get on and off at every platform with a train, through its doors, and walk on its floor', () => {
    const { nav, cx, trains, riders, folk, call } = station(raw), used = new Set(), bad = [], n = folk().length;
    for (let k = 0; k < 12 && (!k || riders.plats.size > used.size); k++) for (const tr of trains.filter(t => t.berths.length)) call(tr, 12, () => {
      for (const w of folk()) if (w.state === 'walk' && w.g.visible && !w.wait) {
        if (w.train === tr) used.add(w.P.r.id);
        const off = !nav.contains(w.P.r, w.u, w.v) && !(w.ramp && w.path[0]?.z) && !trains.some(t => Math.abs((w.P.along ? w.u : w.v) - t.t.at) < 12);
        if (w.ramp && w.ramp.kind !== 'ramp' && w.path[0]?.z && w.g.children[0].userData.look.seated) bad.push(`a wheelchair on ${w.ramp.id}`);
        if (off) bad.push([w.P.r.id, w.u, w.v].join());
      }
    });
    expect(bad.slice(0, 3)).toEqual([]);
    expect(folk().length).toBe(n); // nobody is made or lost
    for (const [room, P] of riders.plats) if (P.spots.length > 6 && trains.some(t => t.berths.some(b => b.room === room))) expect(used.has(room), `${room}: nobody got on`).toBe(true);
    const lost = cx.rats.flatMap(g => g.userData.run.filter(p => !nav.contains(nav.byId.get(g.userData.spot.room), p.u, p.v)).map(p => [g.userData.spot.room, p.u, p.v].join()));
    expect(lost, 'a rat runs off its platform').toEqual([]);
    const him = standAt(nav, cx.keeps, randFrom(id)); // the one guest (people/guest.js)
    expect(him && nav.contains(nav.byId.get(him.room), him.u, him.v), 'nowhere for the guest to stand').toBe(true);
  });
});
it('no two trains are alike: some take a crowd, some nobody', () => {
  const { trains, folk, call } = station(complexes.find(([id]) => id === '77-st-r')[1]), tr = trains.find(t => t.berths.length), on = [];
  for (let k = 0; k < 40; k++) { let got = 0; const seen = new Set(); call(tr, 15, () => { for (const w of folk()) if (w.train === tr && w.state === 'walk' && !seen.has(w)) { seen.add(w); got++; } }); on.push(got); }
  expect(on.filter(x => x === 0).length).toBeGreaterThan(2);
  expect(new Set(on).size).toBeGreaterThan(4);
});
