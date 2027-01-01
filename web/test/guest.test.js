import './canvas-stub.js';
import { describe, it, expect } from 'vitest';
import { complexes } from './complexes.js';
import { createHunt, nextPlace, near, randFrom } from '../src/people/guest.js';
import { PERSONAS, GUESTS, lookFor } from '../src/people/cast.js';
import system from '../public/data/system.json' with { type: 'json' };

const by = new Map(system.stations.map(s => [s.id, s]));
const stations = complexes.map(([id, c]) => ({ id, stop: by.get(Object.values(c.stops || {}).map(s => s.stop).find(s => by.has(s))), riders: c.people?.riders_12mo || 0 })).filter(s => s.stop).map(({ id, stop, riders }) => ({ id, riders, x: stop.x, y: stop.y, boro: stop.boro }));
const store = (o = {}) => ({ getItem: k => o[k] ?? null, setItem: (k, v) => { o[k] = v; }, o });

describe('the one guest', () => {
  it('is never dealt into a crowd or shown among the made-up New Yorkers', () => {
    for (const { id } of GUESTS) { expect(PERSONAS.some(p => p.id === id)).toBe(false); for (let i = 0; i < 300; i++) expect(lookFor(i).id).not.toBe(id); }
  });
  it('goes round the whole city: every station once before any twice, and four boroughs or more in his first ten', () => {
    expect(stations.length).toBeGreaterThan(400);
    for (const seed of ['a', 'b', 'c', 'd', 'e']) {
      const h = createHunt({ stations, store: store(), rnd: randFrom(seed) }), at = [h.at];
      while (at.length < stations.length) at.push(h.found().id);
      expect(new Set(at).size).toBe(stations.length);
      expect(new Set(at.slice(0, 10).map(id => stations.find(s => s.id === id).boro)).size).toBeGreaterThanOrEqual(4);
      expect(h.found().id).not.toBe(at.at(-1)); // and then he starts again
    }
  });
  it('starts somewhere busy', () => {
    const top = stations.toSorted((a, b) => b.riders - a.riders).slice(0, 12).map(s => s.id);
    for (let i = 0; i < 20; i++) expect(top).toContain(nextPlace(stations, [], randFrom('x', i)).id);
  });
  it('one win a find, kept over a reload, and he stays where he was', () => {
    const s = store(), h = createHunt({ stations, store: s }); h.found(); h.found();
    const again = createHunt({ stations, store: s }); expect([again.wins, again.at]).toEqual([2, h.at]);
    expect(createHunt({ stations, store: store({ 'nyt-zohran': 'junk' }) }).wins).toBe(0);
    const shut = { getItem() { throw 1; }, setItem() { throw 1; } }, k = createHunt({ stations, store: shut }); k.found(); expect(k.wins).toBe(1);
  });
  it('is found close by, not from across the station or a floor away', () => {
    const on = { walk: true, ft: 6, rise: 0, span: 130, x: 0, y: 0 }, out = { ...on, walk: false, span: 60 };
    expect([near(on), near({ ...on, ft: 30 }), near({ ...on, rise: 15 })]).toEqual([true, false, false]);
    expect([near(out), near({ ...out, span: 110 }), near({ ...out, x: 0.9 })]).toEqual([true, false, false]);
  });
});
