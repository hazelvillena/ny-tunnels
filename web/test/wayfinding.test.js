// Finding your way: search, the next stop along a line, and where a position falls.
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { createLines } from '../src/data/lines.js';
import { stationIndex, findStations } from '../src/data/find.js';
import { projector, nearest } from '../src/data/where.js';

const data = JSON.parse(fs.readFileSync(new URL('../public/data/system.json', import.meta.url)));
const reg = JSON.parse(fs.readFileSync(new URL('../public/data/complexes/index.json', import.meta.url))).complexes;
const mapped = Object.fromEntries(reg.flatMap(c => c.stops.map(s => [s, c.id])));
const index = stationIndex(data, mapped, reg), lines = createLines(data);
const top = q => findStations(index, q)[0];

describe('search', () => {
  it('finds stations the way people type them', () => {
    expect(top('fulton').id).toBe('fulton');
    expect(top('world trade').id).toBe('fulton');
    expect(top('times square').name).toMatch(/Times Sq/);
    expect(top('42nd street grand').name).toMatch(/Grand Central/);
    expect(top('125 st 4').routes).toContain('4');
    expect(top('bedford').name).toMatch(/^Bedford/);
  });
  it('finds every complex by its own name', () => {
    const lost = index.filter(e => !findStations(index, `${e.name} ${e.routes[0] || ''}`, 12).includes(e)).map(e => e.name);
    expect(lost).toEqual([]);
  });
  it('says nothing for nonsense', () => expect(findStations(index, 'zzqx')).toEqual([]));
});

describe('next stop', () => {
  const next = id => lines.neighbours(id).map(n => n.stop.name);
  it('knows both neighbours, local and express', () => {
    expect(next('418')).toEqual(expect.arrayContaining(['Wall St', 'Brooklyn Bridge-City Hall']));
    expect(next('L08')).toEqual(expect.arrayContaining(['1 Av', 'Lorimer St'])); // Bedford Av
  });
  it('goes both ways: a neighbour has you as its neighbour', () => {
    const one = data.stations.flatMap(s => lines.neighbours(s.id).filter(n => !lines.neighbours(n.stop.id).some(b => b.stop.id === s.id)).map(n => `${s.name} > ${n.stop.name}`));
    expect(one).toEqual([]);
  });
  it('reaches every stop on a drawn line', () => {
    const lone = data.stations.filter(s => s.routes.length && !lines.neighbours(s.id).length).map(s => `${s.id} ${s.name}`);
    // seven 2/5 stops wait for their branch in system.json (pipeline/build_system.py)
    expect(lone.filter(n => !/^(24[1-7]) /.test(n))).toEqual([]);
  });
});

describe('near me', () => {
  it('puts every station where the pipeline did, within a few feet', () => {
    const xy = projector(data), off = data.stations.map(s => { const [x, y] = xy(s.lat, s.lon); return Math.hypot(x - s.x, y - s.y); });
    expect(Math.max(...off)).toBeLessThan(5);
  });
  it('names the station you stand at', () => {
    const s = data.stations.find(x => x.id === '418'), [x, y] = projector(data)(s.lat, s.lon);
    expect(nearest(index, x, y).e.id).toBe('fulton');
  });
});
