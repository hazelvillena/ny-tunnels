// The poster's template, on every station: it comes apart into floors in their true order, nothing is left behind, and no
// leader crosses another.
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { floorsOf, tierOf, guidesOf, footOf, headOf, arrange, place, crossings, crowdOf, nextStop, lacks, SHEET } from '../src/poster/layout.js';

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
  expect(folk.length).toBeGreaterThan(80); expect(folk.filter(p => !nav.contains(byId.get(p.room), p.u, p.v))).toEqual([]);
});
it('names the next stop each way', () => {
  const st = JSON.parse(fs.readFileSync(new URL('../public/data/system.json', import.meta.url))).stations, here = st.find(s => s.id === '631');
  expect([[-0.3, -0.95], [0.3, 0.95]].map(h => nextStop(st, here, ['4', '5', '6'], h))).toEqual(['33 St', '51 St']);
});
it('takes only a station known well enough to be seen this close', () => {
  const by = Object.fromEntries(all.map(([id, s]) => [id, lacks(s, floorsOf(onOf(s)))]));
  expect(by['grand-central-42-st-456']).toEqual([]); expect(by['fulton']).toContain('halls not placed from a plan');
});
