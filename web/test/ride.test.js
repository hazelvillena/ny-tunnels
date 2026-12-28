// The Ride: real trains placed on the track they run on (live/where.js), and lines the schedule file leaves out.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import './canvas-stub.js';
import { trainsAt, createWay, RUN } from '../src/live/where.js';
import { decodeFeed } from '../src/live/gtfsrt.js';
const { absent } = await import('../src/modes/ride.js');

const data = JSON.parse(fs.readFileSync(new URL('../public/data/system.json', import.meta.url)));
const stations = new Map(data.stations.map(s => [s.id, s])), NOW = 1_800_000_000;
const trip = (id, stops, seen) => ({ trip: id, route: 'Q', stops: stops.map(([stop, at]) => ({ stop, arr: NOW + at, dep: NOW + at })), seen });
const at = trips => trainsAt([{ ts: NOW, trips }], ['Q'], NOW);

describe('where trains are', () => {
  const ahead = trip('ahead', [['A1S', -300], ['A2S', -200], ['A3S', 100]], { status: 2, stop: 'A3S', ts: NOW - 20 });
  it('a train the MTA sees standing at a stop is at that stop', () => {
    expect(at([trip('t', [['A2S', -5], ['A3S', 95]], { status: 1, stop: 'A2S', ts: NOW - 5 })])[0]).toMatchObject({ stop: 'A2S', then: 'A3S', to: 'A3S' });
  });
  it('between two stops it is as far along as the clock says', () => {
    const t = at([ahead, trip('t', [['A2S', 50], ['A3S', 150]], { status: 2, stop: 'A2S', ts: NOW - 30 })]).find(x => x.trip === 't');
    expect(t).toMatchObject({ from: 'A1S', next: 'A2S' }); expect(t.f).toBeCloseTo(0.5, 1);
  });
  it('a late train waits just short of the stop', () => {
    const t = at([ahead, trip('t', [['A2S', -10], ['A3S', 90]], { status: 2, stop: 'A2S', ts: NOW - 60 })]).find(x => x.trip === 't');
    expect(t).toMatchObject({ next: 'A2S', f: RUN.near });
  });
  it('a trip no train has set out on is left out', () => { expect(at([trip('t', [['A2S', 500], ['A3S', 600]])])).toEqual([]); });
});

describe('the feed says which train it has seen', () => {
  const v = n => { const o = []; while (n > 127) { o.push(n & 127 | 128); n = Math.floor(n / 128); } return [...o, n]; };
  const num = (f, n) => [...v(f * 8), ...v(n)], len = (f, b) => [...v(f * 8 + 2), ...v(b.length), ...b], str = (f, s) => len(f, [...Buffer.from(s)]);
  const T = [...str(1, 'same'), ...str(5, 'Q')], entity = (f, b) => len(2, [...str(1, 'x'), ...len(f, b)]);
  const update = stop => entity(3, [...len(1, T), ...len(2, [...len(2, num(2, NOW)), ...str(4, stop)])]), vehicle = stop => entity(4, [...len(1, T), ...num(4, 1), ...num(5, NOW), ...str(7, stop)]);
  it('two trains with one id keep their own places', () => {
    const f = decodeFeed(Uint8Array.from([...len(1, num(3, NOW)), ...update('A1N'), ...vehicle('A1N'), ...update('B1S'), ...vehicle('B1S')]));
    expect(f.trips.map(t => t.seen?.stop)).toEqual(['A1N', 'B1S']);
  });
});

describe('every line', () => {
  const extra = absent(data), key = { GS: 'S', FS: 'S', H: 'S', SI: 'SIR' };
  it('has a line to ride for every bullet a station shows', () => {
    const have = new Set([...data.routes.map(r => key[r.id] || r.id), ...extra.map(r => r.id)]);
    expect(data.stations.flatMap(s => s.routes).filter(r => !have.has(r))).toEqual([]);
  });
  for (const r of [...data.routes, ...extra]) it(`${r.id}: a train between any two stops is on the track, at the stops' heights`, () => {
    const way = createWay(r.lines, stations), wrong = [];
    r.lines.forEach((l, i) => {
      const stops = data.stations.filter(s => s.routes.includes(key[r.id] || r.id)).map(s => ({ s, d: way.on(i, s.id) })).filter(x => x.d !== null).sort((a, b) => a.d - b.d);
      for (let k = 1; k < stops.length; k++) {
        const [a, b] = [stops[k - 1], stops[k]], go = f => way.place({ from: a.s.id + 'S', next: b.s.id + 'S', f }, i), from = go(0), to = go(1), mid = go(0.5);
        if (!from || mid.line < 0 || !mid.p.every(Number.isFinite)) wrong.push(`${a.s.name} to ${b.s.name}: off the track`);
        if (data.routes.includes(r) && mid.line === i && Math.abs(to.p[2] - b.s.z) > 6) wrong.push(`${b.s.name}: ${to.p[2].toFixed(0)} ft, the station ${b.s.z}`);
      }
    });
    expect(wrong).toEqual([]);
  });
});
