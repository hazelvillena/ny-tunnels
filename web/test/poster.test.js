// The poster's template, on every station: it comes apart into floors in their true order, nothing is left behind, and no
// leader crosses another.
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { unbend } from '../src/core/bend.js';
import { floorsOf, tierOf, guidesOf, footOf, headOf, arrange, place, crossings, dashes, faults, crowdOf, nextStop, nextStops, leaveBy, framed, lacks, versions, settle, ANGLES, VERSIONS, SHEET } from '../src/poster/layout.js';

const dir = new URL('../public/data/complexes/', import.meta.url), read = f => JSON.parse(fs.readFileSync(new URL(f, dir)));
const all = read('index.json').complexes.map(c => [c.id, read(c.file)]);
const onOf = spec => spec.rooms.map(r => (r.kind === 'platform' ? { ...r, on: r.line || r.name } : r));

describe('floors', () => {
  it('puts every room of every station on one floor, highest first, with no gap between', () => {
    const bad = all.filter(([, s]) => { const f = floorsOf(onOf(s)); return s.rooms.some(r => r.kind !== 'street' && (!tierOf(f, footOf(r)) || !tierOf(f, headOf(r)))) || f.some((x, i) => i && x.to !== f[i - 1].from) || new Set(f.map(x => x.id)).size !== f.length; });
    expect(bad.map(x => x[0])).toEqual([]);
  });
  it('comes apart at Grand Central as chosen by eye', () => {
    expect(floorsOf(onOf(all.find(x => x[0] === 'grand-central-42-st-456')[1])).map(f => f.z)).toEqual([0, -18, -29.5, -58, -69.4]);
  });
  it('ties every stair that parts to where it arrives', () => {
    for (const [id, s] of all) { const f = floorsOf(onOf(s)), parted = s.rooms.filter(r => r.ramp && tierOf(f, headOf(r)).id !== 'street' && tierOf(f, footOf(r)) !== tierOf(f, headOf(r))); expect(guidesOf(s.rooms, f).map(g => g.id), id).toEqual(parted.map(r => r.id)); }
  });
});
it('follows a curved station: each dash stands where its stair is drawn', () => {
  const curved = all.filter(([, s]) => s.frame.bend); expect(curved.length).toBeGreaterThan(0);
  for (const [id, s] of curved) { const f = floorsOf(onOf(s)), flat = guidesOf(s.rooms, f); guidesOf(s.rooms, f, s.frame.bend).forEach((g, i) => { const [u, v] = unbend(s.frame.bend, g.u, g.v); expect(Math.hypot(u - flat[i].u, v - flat[i].v), `${id} ${g.id}`).toBeLessThan(0.1); expect([g.u, g.v]).not.toEqual([flat[i].u, flat[i].v]); }); }
});
it('lifts a floor until the one below shows, and fits the sheet', () => {
  const m = { w: 200, h: 300, on: Array.from({ length: 60000 }, (_, i) => +(i % 200 >= 60 && i % 200 < 140 && i >= 120 * 200 && i < 160 * 200)) }, floors = [{ id: 'a', z: -10 }, { id: 'b', z: -30 }];
  const a = arrange(floors, { a: m, b: m }, { ft: 4, el: 33, area: [50, 50, 950, 1450] });
  expect(a.lift.a - a.lift.b).toBeGreaterThan(45); expect(a.lift.street).toBe(a.lift.a); expect(a.ft).toBeCloseTo(80 / 900 * 1500 * 4, 0);
});
it('places bubbles on clear paper, inside the sheet, no leader crossing another', () => {
  const cols = SHEET.w / 5, busy = Array.from({ length: cols * 300 }, (_, i) => (i % cols > 70 && i % cols < 130 ? 2 : 0));
  const items = [200, 500, 800, 1100].flatMap((y, i) => [{ id: `l${i}`, r: 80, w: 150, h: 40, at: [400, y] }, { id: `r${i}`, r: 80, w: 150, h: 40, at: [600, y + 30] }]), at = place(items, busy);
  expect(Object.values(at).filter(Boolean).length).toBe(8); expect(crossings(Object.values(at).map(x => x.line))).toEqual([]);
});
it('stands people only where someone could stand', async () => {
  const { buildNav } = await import('../src/nav/navmesh.js'), s = all.find(x => x[0] === 'grand-central-42-st-456')[1], nav = buildNav(s), folk = crowdOf(nav.rooms, (r, u, v) => nav.contains(r, u, v)), byId = nav.byId;
  expect(folk.length).toBeGreaterThan(80); expect(folk.filter(p => !p.walk && !nav.contains(byId.get(p.room), p.u, p.v))).toEqual([]);
});
describe('a sheet is checked before anyone looks at it', () => {
  const cols = SHEET.w / 5, block = (x0, y0, x1, y1) => { const s = new Set(); for (let y = y0 / 5; y < y1 / 5; y++) for (let x = x0 / 5; x < x1 / 5; x++) s.add(y * cols + x); return s; };
  const cells = { top: block(300, 300, 700, 400), low: block(300, 800, 700, 900) }, busy = Array.from({ length: cols * 300 }, (_, i) => (cells.top.has(i) || cells.low.has(i) ? 2 : 0)), floors = [{ id: 'top' }, { id: 'low' }];
  const good = { id: 's1', from: 'low', to: 'top', a: [500, 850], b: [500, 390] }, air = { id: 's2', from: 'low', to: 'top', a: [650, 850], b: [650, 200] }, twin = { ...good, id: 's3', a: [504, 850], b: [504, 390] };
  const put = { one: { x: 150, y: 350, r: 80, box: [70, 270, 230, 470], line: [null, [320, 350]] }, two: { x: 850, y: 850, r: 80, box: [770, 770, 930, 970], line: [null, [680, 850]] } };
  it('draws a dash only where both ends land, once', () => { expect(dashes([good, air, twin], floors, cells).map(g => g.id)).toEqual(['s1']); });
  it('passes a good one', () => { expect(faults({ dashes: [good], cells, put, bubbles: ['one', 'two'], busy })).toEqual([]); });
  it('sees each planted fault', () => {
    const wrong = (d, p) => faults({ dashes: d, cells, put: { ...put, ...p }, bubbles: ['one', 'two'], busy }).join();
    expect(wrong([air], {})).toContain('ends in the air');
    expect(wrong([], { one: { ...put.one, line: [null, [280, 600]] } })).toContain('bare paper');
    expect(wrong([], { one: { ...put.one, line: [null, [680, 850]] }, two: { ...put.two, y: 350, box: [770, 270, 930, 470], line: [null, [320, 850]] } })).toContain('cross');
    expect(wrong([], { tag: { x: 270, y: 350, box: [240, 340, 300, 360] } })).toContain('runs through tag');
    expect(wrong([], { one: null })).toContain('not on the sheet');
    const tag = { x: 500, y: 600, box: [440, 590, 560, 610], row: [443, 520, 600], line: [[525, 600], [600, 700]], knee: [536, 600] };
    expect(wrong([], { tag: { ...tag, line: [[525, 600], [600, 845]], knee: undefined } })).toContain('too long');
    expect(wrong([], { tag: { ...tag, line: [[560, 610], [600, 700]] } })).toContain('starts away from its words');
  });
});
it('names the next stop each way', () => {
  const st = JSON.parse(fs.readFileSync(new URL('../public/data/system.json', import.meta.url))).stations, here = st.find(s => s.id === '631');
  expect([[-0.3, -0.95], [0.3, 0.95]].map(h => nextStop(st, here, ['4', '5', '6'], h))).toEqual(['33 St', '51 St']);
  expect(nextStops(st, here, ['4', '5', '6'], [-0.3, -0.95])).toEqual([{ on: ['6'], to: '33 St' }, { on: ['4', '5'], to: '14 St-Union Sq' }]); // the express skips the local's stop
  const s = st.find(s => s.id === '901'); expect([[-0.87, 0.48], [0.87, -0.48]].map(h => nextStop(st, s, ['S'], h))).toEqual(['Times Sq-42 St', undefined]); // not another shuttle's stop
});
it('names the local on the outer tracks and the express on the inner', () => {
  const six = { on: ['6'], to: '33 St' }, express = [{ on: ['4', '5'], to: '14 St-Union Sq' }];
  expect(leaveBy([0, 1, 2, 3], six, express).map(t => t.on)).toEqual([[0, 3], [1, 2]]);
  expect(leaveBy([0, 1], six, express)).toEqual([{ id: '', on: [0, 1], is: [six, ...express] }]);
});
it('sends the lines of a bubble round a floor that is not its own', () => {
  const cols = SHEET.w / SHEET.cell, busy = Array(cols * SHEET.h / SHEET.cell).fill(0), shun = new Set(); for (let y = 160; y < 170; y++) for (let x = 60; x < 160; x++) { busy[y * cols + x] = 2; shun.add(y * cols + x); }
  const at = [500, 780], b = { id: 'b', r: 80, w: 100, h: 30, at }; expect(place([{ ...b, shun }], busy).b.y).toBeLessThan(800);
});
it('takes only a station known well enough to be seen this close', () => {
  const by = Object.fromEntries(all.map(([id, s]) => [id, lacks(s, floorsOf(onOf(s)))]));
  expect(by['grand-central-42-st-456']).toEqual([]); expect(by['fulton']).toContain('halls not placed from a plan');
});
it('puts a point of one drawing where it lies in another', () => {
  const a = { origin: [100, 50], bearing_deg: 90 }, b = { origin: [0, 0], bearing_deg: 0 }, [u, v] = framed([10, 20], a, b); // v runs east, u south
  expect(u).toBeCloseTo(120); expect(v).toBeCloseTo(40); const back = framed([u, v], b, a); expect(back[0]).toBeCloseTo(10); expect(back[1]).toBeCloseTo(20);
});
describe('two versions of every station', () => {
  const apart = (a, b) => Math.abs(((a - b + 540) % 360) - 180), run = bad => versions(ANGLES, VERSIONS, () => {}, a => !bad.includes(a.id));
  it('looks along no platform, and from no two sides alike', () => {
    expect(VERSIONS).toBe(2); expect(ANGLES.length).toBeGreaterThan(VERSIONS);
    for (const [i, a] of ANGLES.entries()) { for (const axis of [0, 90, 180, 270]) expect(apart(a.az, axis), a.id).toBeGreaterThanOrEqual(20); for (const b of ANGLES.slice(i + 1)) expect(apart(a.az, b.az), `${a.id} ${b.id}`).toBeGreaterThanOrEqual(30); }
  });
  it('puts another side in for one that fails, and says when too few pass', async () => {
    expect(await run([])).toEqual(ANGLES.slice(0, VERSIONS).map(a => a.id)); expect(await run(['spine'])).toEqual(['crossing', 'cascade']);
    expect((await run(ANGLES.slice(1).map(a => a.id))).length).toBe(1);
  });
});
it('raises a drawing that leaves the top of the sheet bare', () => {
  const cols = SHEET.w / SHEET.cell, busy = Array(cols * SHEET.h / SHEET.cell).fill(0); for (let y = 60; y < 130; y++) for (let x = 60; x < 140; x++) busy[y * cols + x] = 2;
  expect(settle({ low: { w: 300, h: 200 } }, [{ id: 'b', r: 80, w: 100, h: 30, at: [[500, 480]] }], busy).dy).toBeLessThan(0);
});
it('moves a drawing that leaves its title no room to where it does', () => {
  const cols = SHEET.w / 5, busy = Array.from({ length: cols * 300 }, (_, i) => { const x = (i % cols) * 5, y = Math.floor(i / cols) * 5; return x > 300 && x < 700 && y > 200 && y < 1300 ? 2 : y > 1050 && y < 1300 ? 2 : 0; });
  const titles = { wide: { w: 500, h: 236 } }, bubbles = [{ id: 'one', r: 90, w: 150, h: 45, at: [[320, 600]] }], go = settle(titles, bubbles, busy, [{ s: 1, dx: 0, dy: 0 }, { s: 1, dx: 0, dy: -120 }]);
  expect(go).toMatchObject({ s: 1, dy: -120 }); expect(settle(titles, bubbles, busy, [{ s: 1, dx: 0, dy: 0 }])).toBeNull();
});
