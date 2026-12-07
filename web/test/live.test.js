// Live trains: the GTFS-rt reader, the arrivals board, which track takes which trip, and the train state machine.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeFeed } from '../src/live/gtfsrt.js';
import { boardFrom, createLive, dirOf, LIVE } from '../src/live/feed.js';
import { runTrain as stepTrain, feedOf } from '../src/station/run.js';
import { tunnelOf } from '../src/station/tunnels.js';

const spec = JSON.parse(readFileSync(new URL('../public/data/complexes/fulton.json', import.meta.url)));

// a tiny protobuf writer, enough to build a FeedMessage
const vint = n => { const o = []; do { let b = n % 128; n = Math.floor(n / 128); if (n) b |= 128; o.push(b); } while (n); return o; };
const key = (f, w) => vint(f * 8 + w);
const len = (f, bytes) => [...key(f, 2), ...vint(bytes.length), ...bytes];
const s = (f, str) => len(f, [...new TextEncoder().encode(str)]);
const u = (f, n) => [...key(f, 0), ...vint(n)];
const stu = (stop, t) => len(2, [...u(1, 1), ...len(2, u(2, t)), ...len(3, u(2, t)), ...s(4, stop)]);
const trip = (id, route, stops) => len(2, [...s(1, id), ...len(3, [...len(1, [...s(1, id), ...s(5, route)]), ...stops.map(([st, t]) => stu(st, t)).flat()])]);
const feed = (ts, trips) => new Uint8Array([...len(1, [...s(1, '2.0'), ...u(3, ts)]), ...trips.flat()]);

const NOW = 1796612400;

describe('gtfs-rt reader', () => {
  it('reads trips, routes, stops and times', () => {
    const d = decodeFeed(feed(NOW, [trip('t1', '4', [['418N', NOW + 60], ['414N', NOW + 900]])]));
    expect(d.ts).toBe(NOW);
    expect(d.trips).toEqual([{ trip: 't1', route: '4', stops: [{ stop: '418N', arr: NOW + 60, dep: NOW + 60 }, { stop: '414N', arr: NOW + 900, dep: NOW + 900 }] }]);
  });
});

describe('arrivals board', () => {
  const d = decodeFeed(feed(NOW, [
    trip('up', '4', [['418N', NOW + 120], ['414N', NOW + 900]]),
    trip('old', '5', [['418N', NOW - 600]]),
    trip('far', '5', [['418N', NOW + 9000]]),
    trip('other', '6', [['640S', NOW + 30]]),
    trip('e-in', 'E', [['A27S', NOW - 300], ['E01S', NOW + 100]]),
    trip('e-out', 'E', [['E01N', NOW + 700], ['A27N', NOW + 1000]]),
  ]));
  const b = boardFrom([d], ['418', 'E01'], NOW);
  it('keeps our stops within two hours, and gives each a dwell', () => {
    expect([...b.keys()].sort()).toEqual(['418N', 'E01N', 'E01S']);
    expect(b.get('418N')).toMatchObject([{ trip: 'up', route: '4', at: NOW + 120, dep: NOW + 120 + LIVE.dwell, to: '414N', end: false }]);
  });
  it('a train ending at the terminal stands until the next trip leaves', () => {
    expect(b.get('E01S')[0]).toMatchObject({ trip: 'e-in', end: true, dep: NOW + 700 });
  });
});

describe('tracks and directions', () => {
  const T = Object.fromEntries(spec.tracks.map(t => [t.id, dirOf(t)]));
  it('Broadway, Nassau and William St tracks run north with +v; Fulton St and Park Pl run to Brooklyn with +u', () => {
    expect([T['lex-n'], T['lex-s'], T['jz-n'], T['jz-s'], T['23-e'], T['23-w']]).toEqual(['N', 'S', 'N', 'S', 'N', 'S']);
    expect([T['ac-1'], T['ac-2'], T['pp-1'], T['pp-2']]).toEqual(['S', 'N', 'S', 'N']);
  });
  it('the E terminal splits trips that end there between its two tracks; PATH stays simulated', () => {
    const f = id => { const t = spec.tracks.find(x => x.id === id); return feedOf(spec, t, tunnelOf(spec, t)); };
    expect([f('e-1'), f('e-2')]).toEqual([{ stop: 'E01', dir: null, slot: 0, of: 2 }, { stop: 'E01', dir: null, slot: 1, of: 2 }]);
    expect(f('lex-n')).toEqual({ stop: '418', dir: 'N', slot: 0, of: 1 });
    expect(f('path-0')).toBe(null);
  });
  it('every MTA line here has a GTFS stop', () => {
    for (const [id, l] of Object.entries(spec.lines)) if (l.routes.length) expect([id, l.stop]).toEqual([id, expect.any(String)]);
  });
});

describe('polling', () => {
  const bytes = feed(Math.floor(Date.now() / 1000), [trip('x', '4', [['418N', Math.floor(Date.now() / 1000) + 60]])]);
  it('goes live on a good feed and needs no key', async () => {
    const urls = [];
    const live = createLive(['418'], ['4', '5'], { fetchFn: async u => { urls.push(u); return { ok: true, arrayBuffer: async () => bytes.buffer }; } });
    live.start(); await new Promise(r => setTimeout(r, 10)); live.stop();
    expect(live.status).toBe('live'); expect(live.active()).toBe(true);
    expect(urls).toEqual(['https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs']);
    expect(live.forTrack({ stop: '418', dir: 'N' })[0].trip).toBe('x');
  });
  it('falls back to the simulation when the feed fails', async () => {
    const live = createLive(['418'], ['4'], { fetchFn: async () => { throw new Error('blocked'); } });
    live.start(); await new Promise(r => setTimeout(r, 10)); live.stop();
    expect(live.status).toBe('sim'); expect(live.active()).toBe(false);
  });
});

describe('a train on live times', () => {
  const part = () => ({ info: { t: 'A', s: 'B' }, group: { visible: true, position: { set() {} }, userData: {} },
    train: { t: { range: [0, 500], axis: 'v' }, L: 400, T: [300, 300], din: 1, dout: 1, stop: 94, low: -1e9, phase: 'gone', timer: 0, cars: [], feed: { stop: '418', dir: 'N' }, base: { t: 'A', s: 'B' }, done: [] } });
  const liveWith = evs => ({ active: () => true, forTrack: () => evs });
  it('waits for its arrival, berths on time, leaves after the dwell, and never repeats a trip', () => {
    const now = Date.now() / 1000, p = part(), e = { trip: 'x', route: '4', at: now + 5, dep: now + 5 + LIVE.dwell, to: '414N' }, L = liveWith([e]);
    stepTrain(p, 0.1, L); expect(p.train.phase).toBe('in'); // 5 s out: it is in the tunnel, braking
    expect(p.info.t).toBe('4 train');
    for (let i = 0; i < 400 && p.train.phase === 'in'; i++) stepTrain(p, 0.05, L);
    expect(p.train.phase).toBe('dwell');
    stepTrain(p, 10, L); expect(p.train.phase).toBe('dwell'); // the dwell is the feed's, not the timer's
    e.dep = now - 1; stepTrain(p, 0.1, L); expect(p.train.phase).toBe('out');
    for (let i = 0; i < 400 && p.train.phase === 'out'; i++) stepTrain(p, 0.05, L);
    expect(p.train.phase).toBe('gone'); expect(p.info.t).toBe('A');
    e.dep = now + 60; stepTrain(p, 0.1, L); expect(p.train.phase).toBe('gone');
  });
  it('stays empty with no train due, and simulates again when the feed is lost', () => {
    const p = part(); stepTrain(p, 0.1, liveWith([])); expect(p.train.phase).toBe('gone');
    stepTrain(p, 0.1, null); expect(p.train.phase).toBe('in');
  });
});
