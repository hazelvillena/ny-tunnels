// The live sign: which trains it lists, and that every destination in the city can be lit on it.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { minutes, soonest } from '../src/live/next.js';
import { bulletDots, drawable, fitBoard, fitted, lamp, textDots, widthOf, BULLET } from '../src/ui/led.js';

const names = new Map([['101', 'Van Cortlandt Park-242 St'], ['640', 'Brooklyn Bridge-City Hall']]);
const e = (trip, route, at, to, more) => ({ trip, route, at, dep: at + 30, to, ...more });

describe('the next trains', () => {
  const board = new Map([['1N', [e('a', '1', 300, '101N'), e('gone', '1', 10, '101N')]], ['1S', [e('b', '6X', 160, '640S'), e('end', '1', 170, '1S', { end: true })]], ['2N', [e('a', '1', 420, '101N')]], ['9N', [e('z', '1', 150, '101N')]]]);
  it('lists both ways soonest first, each train once, without the gone, the ending and the other stations', () => {
    expect(soonest(board, ['1', '2', '1'], names, 100)).toEqual([{ route: '6', express: true, to: 'Brooklyn Bridge-City Hall', at: 160 }, { route: '1', express: false, to: 'Van Cortlandt Park-242 St', at: 300 }]);
  });
  it('says now for a train that is standing there', () => { expect([minutes(100, 100), minutes(110, 100), minutes(340, 100)]).toEqual(['now', '1 min', '4 min']); });
});

describe('the lit board', () => {
  const data = JSON.parse(readFileSync(new URL('../public/data/system.json', import.meta.url)));
  it('has a letter for every station name and route', () => {
    expect([...new Set([...data.stations.flatMap(s => [...s.name]), ...data.routes.flatMap(r => [...r.name]), ...'0123456789.minow'])].filter(c => !drawable(c))).toEqual([]);
  });
  it('draws every letter apart from the others, inside its width', () => {
    const all = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    expect(new Set([...all].map(c => JSON.stringify(textDots(c)))).size).toBe(all.length);
    for (const c of all) { const x = textDots(c).map(d => d[0]); expect([c, Math.min(...x), Math.max(...x)]).toEqual([c, 0, widthOf(c) - 1]); }
  });
  it('shortens a long name to its first part', () => { expect(fitted('Coney Island-Stillwell Av', 80)).toBe('Coney Island'); expect(fitted('Harlem-148 St', 80)).toBe('Harlem-148 St'); });
  it('keeps the letter dark inside its bullet, disc or diamond', () => {
    for (const express of [false, true]) { const b = bulletDots('6', express), on = new Set(b.dots.map(String)); expect(b.w).toBe(BULLET); for (const [x, y] of textDots('6')) expect(on.has(`${x + 3},${y + 2}`)).toBe(false); }
  });
  it('fits its dots to whole screen pixels at every width, with room for a name', () => {
    for (const dpr of [1, 1.25, 1.5, 2, 3]) for (let w = 194; w <= 334; w++) { const { pitch, cols } = fitBoard(w, dpr); expect(Math.abs(pitch * dpr - Math.round(pitch * dpr))).toBeLessThan(1e-6); expect(cols * pitch).toBeLessThanOrEqual(w + 1e-6); expect(cols).toBeGreaterThanOrEqual(95); }
  });
  it('lights a dark blue brighter and leaves a bright colour', () => { expect(lamp('#0039A6')).toBe('rgb(0 88 255)'); expect(lamp('#FCCC0A')).toBe('rgb(252 204 10)'); });
});
