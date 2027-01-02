// The checks of evals/checks.js: the reference stations pass them, and each one sees the fault it was written for.
import { describe, it, expect } from 'vitest';
import { checks } from '../evals/checks.js';
import { station, specOf, facts } from '../evals/station.js';
import reference from '../evals/reference.json';
import exceptions from '../evals/exceptions.json';
import { doorsOf } from '../src/station/place.js';

describe.each(reference)('evals: %s', id => {
  const ctx = station(specOf(id));
  it.each(Object.keys(checks))('%s', name => { if (!exceptions.some(e => e.check === name && e.id === id)) expect(checks[name](ctx)).toEqual([]); });
});
// a sound station, one thing in it broken, and the check that must say so
const PLANTS = {
  'a wheelchair only where there is a step-free way': ['astor-pl-6', (s, { cx }) => { const n = cx.npcs.find(q => /p0$/.test(q.userData.spot?.room)); n.children[0].userData.look = { ...n.children[0].userData.look, seated: true }; }],
  'room to step off a stair before the first turnstile': ['59-st-columbus-circle-acbd', s => { const r = s.rooms.find(q => q.id === 'acbd-mzs'); r.fare[0].from = r.rect[0] + 1; }],
  'a machine and a stall stand off the railing': ['myrtle-wyckoff-avs-l', (s, { cx }) => { const r = s.rooms.find(q => q.fare?.[0].rail?.length), f = r.fare[0]; cx.root.traverse(o => { if (o.userData.sells && o.userData.part?.id === r.id) o.userData.sells = [f.rail[0][0] + 1, f.at + 1]; }); }],
  'the ground between two tunnels is marked as earth': ['dekalb-av-bqr', (s, { cx }) => cx.root.traverse(o => { if (o.userData.between) o.clear(); })],
  'the ground between two tunnels is solid': ['dekalb-av-bqr', (s, { cx }) => { cx.root.traverse(o => { delete o.userData.between; }); }],
  'no booth or machine stands at the foot of a street stair': ['49-st-nrw', (s, { cx }) => { const r = s.rooms.find(q => q.fare?.length && doorsOf(q, s.rooms).length), [u, v] = doorsOf(r, s.rooms)[0]; cx.root.traverse(o => { if (o.userData.body && o.userData.part?.id === r.id) o.userData.body = [u, v, u + 3, v + 3]; }); }],
  'two street stairs do not land on one corner': ['49-st-nrw', s => { const up = s.rooms.filter(r => r.entrance !== undefined && r.ramp && r.kind === 'stair' && !r.turn), a = up[0], b = up.find(r => r.ramp.axis !== a.ramp.axis && Math.min(r.ramp.z0, r.ramp.z1) === Math.min(a.ramp.z0, a.ramp.z1)), foot = r => (r.ramp.z0 < r.ramp.z1 ? r.rect.slice(0, 2) : r.rect.slice(2)), [p, q] = [foot(a), foot(b)]; a.rect = a.rect.map((x, i) => x + q[i % 2] - p[i % 2] + [-2, 2][i % 2]); }],
  'a name can be read on its tablet': ['wall-st-23', s => { const l = Object.values(s.lines)[0]; l.paint.letters = l.paint.tablet; }],
  'an elevator leaves the floor at the turnstiles clear': ['myrtle-wyckoff-avs-l', s => { const r = s.rooms.find(q => q.fare?.length), f = r.fare[0], e = s.equipment.find(q => q.code === 'EL397'); e.u = f.from + 6; e.v = f.at + 5.5; }],
  'no stair crosses a track at train height': ['wall-st-23', s => { const r = s.rooms.find(q => q.ramp?.axis === 'u' && q.entrance !== undefined), p = s.rooms.find(q => q.kind === 'platform'), t = s.tracks[0]; r.rect = [t.at - 30, p.rect[1] - 10, t.at + 10, p.rect[1] - 4]; r.ramp = { axis: 'u', z0: 0, z1: p.z }; }],
  'an elevator lands on its own side of the gates': ['21-st-queensbridge-m', (_, { cx, spec: s }) => { cx.root.traverse(o => { const e = o.userData.lift?.e; if (!e) return; const r = s.rooms.find(q => q.fare?.length && e.u > q.rect[0] && e.u < q.rect[2] && e.v > q.rect[1] && e.v < q.rect[3]), f = r?.fare[0]; if (f) e[f.axis === 'u' ? 'v' : 'u'] = 2 * f.at - e[f.axis === 'u' ? 'v' : 'u']; }); }],
  // the owner's: at the head of an escalator, 4 ft off it
  'an elevator leaves both ends of a stair or an escalator clear': ['21-st-queensbridge-m', (s, { cx }) => { const r = s.rooms.find(q => q.kind === 'escalator' && q.ramp.axis === 'v'); cx.root.traverse(o => { const l = o.userData.lift; if (l?.e?.code === 'EL407') { l.e.u = (r.rect[0] + r.rect[2]) / 2; l.e.v = r.rect[3] + 7.5; } }); }],
  'a tunnel wall is whole where a stair only passes beneath it': ['bowling-green-45', (_, { cx }) => { cx.walls = cx.walls.filter(m => !(m.userData.part.id === '45-box' && m.userData.wall.n[0] < -0.9)); }],
  'nothing stands before an elevator\'s doors': ['59-st-columbus-circle-acbd', (_, { cx, spec: s }) => { let l; cx.root.traverse(o => { if (o.userData.lift?.e && !l) l = o.userData.lift; }); l.side = { u0: 'u1', u1: 'u0', v0: 'v1', v1: 'v0' }[l.side]; const { u, v } = l.e; s.rooms.push({ ...s.rooms.find(r => r.ramp), id: 'planted', rect: [u - 8, v - 8, u + 8, v + 8], ramp: { axis: 'u', z0: l.e.z0, z1: l.e.z1 } }); }],
  'an elevator stands clear of the turnstiles': ['crown-hts-utica-av-34', (s, { cx }) => { cx.root.traverse(o => { const l = o.userData.lift; if (!l?.e) return; const r = s.rooms.find(q => q.fare?.length && l.e.stops.some(z => Math.abs(z - q.z) < 1)), f = r?.fare[0]; if (f) { Object.assign(l.e, f.axis === 'u' ? { u: f.from + 8, v: f.at + 7 } : { u: f.at + 7, v: f.from + 8 }); o.position.set(0, 0, 0); } }); }],
  'nobody stands about at a stair or an elevator\'s doors': ['astor-pl-6', (s, { cx }) => { const n = cx.npcs.find(q => !q.userData.staged && !q.userData.spot.aboard), r = s.rooms.find(q => q.id === n.userData.spot.room), k = s.rooms.find(q => q.ramp && [q.ramp.z0, q.ramp.z1].some(z => Math.abs(z - r.z) < 1)), i = k.ramp.axis === 'u' ? 0 : 1, at = [(k.rect[0] + k.rect[2]) / 2, (k.rect[1] + k.rect[3]) / 2]; at[i] = Math.abs(k.ramp.z0 - r.z) < 1 ? k.rect[i] - 4 : k.rect[i + 2] + 4; Object.assign(n.userData.spot, { u: at[0], v: at[1] }); }],
  'riders in a hall do not stand in a clump': ['59-st-columbus-circle-acbd', (s, { cx }) => { const hall = n => s.rooms.find(r => r.id === n.userData.spot?.room)?.kind !== 'platform', all = cx.npcs.filter(n => !n.userData.staged && !n.userData.spot.run && hall(n)), [a] = all; all.filter(n => n.userData.spot.room === a.userData.spot.room).forEach(n => Object.assign(n.userData.spot, { u: a.userData.spot.u, v: a.userData.spot.v })); }],
  'a passage on to another station is not walled shut': ['whitehall-st-south-ferry-1', (s, { cx }) => { const r = s.rooms.find(q => q.transfer), m = cx.walls.find(w => w.userData.part.id === r.id); for (const n of [[1, 0], [-1, 0], [0, 1], [0, -1]]) cx.walls.push({ userData: { part: m.userData.part, wall: { ...m.userData.wall, n } } }); }],
  'an elevator shows its doors where the floor allows': ['crown-hts-utica-av-34', (_, { cx }) => cx.root.traverse(o => { const l = o.userData.lift; if (l?.e) l.side = { u1: "u0", v1: "v0" }[l.side] || l.side; })],
  'nothing stands before the gates': ['canal-st-ace', (s, { cx }) => { const r = s.rooms.find(q => q.fare?.length), f = r.fare[0]; cx.root.traverse(o => { if (o.userData.body && o.userData.part?.id === r.id) o.userData.body = f.axis === 'u' ? [f.from, f.at - 3, f.from + 3, f.at + 3] : [f.at - 3, f.from, f.at + 3, f.from + 3]; }); }],
  'no column of a hall stands before its gates or at the foot of a flight': ['59-st-columbus-circle-acbd', (s, { cx }) => { const r = s.rooms.find(q => q.fare?.length), f = r.fare[0], names = new Set(Object.values(s.types.column).map(t => t.name)); cx.root.traverse(o => { if (o.isInstancedMesh && names.has(o.userData.info?.t) && o.userData.part?.id === r.id) { const m = o.matrixWorld.clone(); o.getMatrixAt(0, m); m.elements[12] = f.from + 5; m.elements[14] = -(f.at + 3); o.setMatrixAt(0, m); } }); }],
  'whoever buys a fare stands clear of the gates': ['delancey-st-essex-st-mjz', (s, { cx }) => { const r = s.rooms.find(q => q.fare?.length), f = r.fare[0], [u, v] = f.axis === 'u' ? [f.from + 2, f.at] : [f.at, f.from + 2]; cx.root.traverse(o => { if (o.userData.queue && o.userData.part.id === r.id) o.userData.queue = [u - 1, v - 1, u + 1, v + 1]; }); }],
  'nothing hangs half hidden behind a booth or a machine': ['delancey-st-essex-st-mjz', (s, { cx }) => { let at, id; cx.root.traverse(o => { if (o.userData.sells) { at = o.userData.sells; id = o.userData.part.id; } }); cx.root.traverse(o => { if (o.userData.hung && o.userData.part.id === id) o.userData.hung.push([...at]); }); }],
  'nothing stands in the way to the turnstiles': ['astor-pl-6', (s, { cx }) => { const r = s.rooms.find(q => q.fare?.length), f = r.fare[0], n = cx.npcs.find(q => q.userData.spot && !q.userData.staged && !q.userData.spot.aboard); Object.assign(n.userData.spot, f.axis === 'v' ? { u: f.at + 3, v: f.from + 3 } : { u: f.from + 3, v: f.at + 3 }); n.position.y = r.z; }],
  'a hall beside a platform gathers only the entrances near it': ['houston-st-1', s => { s.entrances.find(e => e.id === 'e1').v -= 200; }],
  'a station in the open has no tunnel round it': ['newkirk-plaza-bq', s => { s.shells[0].roof = { kind: 'jack' }; }],
  'station tile stops where the platform does': ['astor-pl-6', (s, { cx }) => cx.walls.forEach(m => { delete m.userData.wall.bare; })],
  'nobody stands in a wall': ['astor-pl-6', (s, { cx }) => { cx.npcs.find(n => !n.userData.staged).userData.spot.u -= 400; }],
  'no mezzanine where the article puts the turnstiles at platform level': ['astor-pl-6', s => { s.rooms.find(r => r.kind === 'mezzanine').z += 10; }],
  'columns stand only where the station has them': ['34-st-hudson-yards-7', s => { s.rooms.find(r => r.kind === 'platform').columns = true; }],
  'a vault is drawn as one, at its published size': ['168-st-washington-hts-1', s => { s.shells[0].rect[2] += 11; }],
  'a vault stays open: no floor covers more than a third of it': ['168-st-washington-hts-1', s => { s.rooms.find(r => r.id === '1-low').rect[1] -= 200; }],
  'plan opens on the station, not on bare ground': ['smith-9-sts-fg', (s, ctx) => { ctx.nav = { rooms: ctx.nav.rooms.map(r => ({ ...r, shared: r.id === 'fg-mz' || undefined, shell: true })) }; }],
  'a walk starts among things, not on bare ground': ['astor-pl-6', s => { s.view.start = { u: 900, v: 900, room: 'street' }; }],
  'walls of different rooms that meet close the corner': ['kingston-av-3', (s, ctx) => { const w = ctx.cx.walls.find(m => m.userData.part.id === '3-fare' && m.userData.wall.n[1]); w.position.x -= 0.5; }],
  'you buy your fare before the gates': ['astor-pl-6', (s, { cx }) => { const r = s.rooms.find(q => q.fare?.length && q.shell), f = r.fare[0]; cx.root.traverse(o => { if (o.userData.sells) { const a = f.axis === 'u' ? 1 : 0; o.userData.sells[a] = 2 * f.at - o.userData.sells[a]; } }); }],
  'a street stair comes down wholly outside the gates': ['houston-st-1', s => { const r = s.rooms.find(q => q.fare?.length && q.shell), f = r.fare[0], i = f.axis === 'v' ? 0 : 1, q = s.rooms.find(x => x.around && x.ramp?.axis === f.axis); const mid = (q.rect[i] + q.rect[i + 2]) / 2; q.rect[i] += f.at - mid; q.rect[i + 2] += f.at - mid; }],
  'every route on a sign has its own colour': ['astor-pl-6', s => { delete Object.values(s.lines)[0].colors; }],
  'no picture hangs again in a room until all of its kind have': ['astor-pl-6', (s, { cx }) => { const p = [...cx.parts.rooms.values()][1]; p.group.children[0].userData.hung = { of: 16, hung: [['ad', 1, 'u', 1], ['ad', 1, 'u', 1]] }; }],
  'an elevator to the street arrives at a landing on it': ['whitehall-st-south-ferry-1', (s, { cx }) => cx.root.traverse(o => { if (o.userData.info?.t === 'Street landing') o.userData.info = null; })],
  'a stair the MTA files as inside a building has no street railing': ['59-st-columbus-circle-acbd', s => { s.rooms.find(r => r.around === 'in_building').around = 'green_railing'; }],
  'no street stair stands inside a building': ['59-st-columbus-circle-acbd', (s, { cx }) => cx.root.traverse(o => { if (o.userData.ground === 'wall') o.userData.ways = [{ id: 'e9', around: 'green_railing' }]; })],
  'sidewalk pieces lie apart, and what stands on one stays on it': ['grand-central-42-st-456', (s, { cx }) => cx.root.traverse(o => { if (o.userData.ground === 'wall') o.geometry.rotateY(0.8); })],
  'gates open onto a floor': ['astor-pl-6', s => { s.rooms.find(q => q.fare?.length && q.shell).fare[0].through += 900; }],
  'nothing on a platform comes up through its canopy': ['avenue-u-n', (s, { cx }) => cx.root.traverse(o => { for (const c of o.userData.canopies || []) c.z -= 2.9, c.top -= 2.9; })],
  'an elevator ends at the top of its shaft': ['168-st-washington-hts-1', (s, { cx }) => cx.root.traverse(o => { if (o.userData.lift) o.userData.lift.top -= 5; })],
  'nobody in a wheelchair is put on a stair': ['astor-pl-6', (s, { cx }) => { const g = cx.npcs.find(g => g.userData.staged && s.rooms.find(r => r.id === g.userData.spot.room)?.ramp); g.children[0].userData.look = { ...g.children[0].userData.look, seated: true }; }],
  'no two walls or floors share a face, which would flicker': ['astor-pl-6', (s, ctx) => { const [w] = ctx.cx.walls; ctx.cx.walls.push(Object.create(w, { userData: { value: { ...w.userData, part: { id: 'twin' } } } })); }],
  'every column stands on a floor and reaches what it carries': ['astor-pl-6', (s, ctx) => { ctx.cx.root.traverse(o => { if (o.isInstancedMesh && /olumn/.test(o.userData.info?.t || '')) o.geometry.translate(0, 2, 0); }); }],
};
describe('each check sees its fault', () => {
  it.each(Object.keys(checks))('%s', name => {
    const [id, plant] = PLANTS[name], raw = structuredClone(specOf(id)); raw.view ||= {};
    if (plant.length === 1) plant(raw);
    const ctx = station(raw); if (plant.length === 2) plant(raw, ctx);
    expect(checks[name](ctx).length).toBeGreaterThan(0);
  });
  // a hall reached through the one above has its unpaid side too, and a machine past its gates is seen
  it('tells the unpaid side of a hall with no street stair', () => {
    const raw = structuredClone(specOf('86-st-q')), ctx = station(raw), check = checks['you buy your fare before the gates'], r = raw.rooms.find(q => q.id === 'q-low'), { at } = r.fare[0];
    expect(check(ctx)).toEqual([]);
    ctx.cx.root.traverse(o => { if (o.userData.sells && o.userData.part?.id === r.id) o.userData.sells[1] = 2 * at - o.userData.sells[1]; });
    expect(check(ctx).length).toBeGreaterThan(0);
  });
});
