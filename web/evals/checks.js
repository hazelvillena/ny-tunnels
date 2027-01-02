// What every drawing is measured against, on geometry alone. Each check is a rule somebody broke once: it takes a
// built station and returns the places where the rule is broken, `[where, what]`. New lesson, new check, with a planted
// fault beside it (plants.js) that proves the check sees it.
import { railsOf, overlap, approach, stepFree, doorsOf, feetOf, unpaid, landsOf, beforeDoors, FOOT, LANDS, WAIT, BEFORE, STAND, WIDE, RUN, OPEN, BESIDE, APART, facing, doorRun } from '../src/station/place.js';
import * as THREE from 'three';
import { areaOf } from '../src/core/shape.js';
import { planCutOf, planShows } from '../src/nav/levels.js';
import { contrast } from '../src/core/contrast.js';
import { between } from '../src/station/tunnels.js';

const SEEN = 0.5, NEAR = 45, FEW = 6; // share of the largest floor a plan opens on; ft round where a walk starts; things there
const kind = (spec, fam) => new Set(Object.values(spec.types[fam]).map(t => t.name));
const spot = p => p.map(x => Math.round(x)).join(', ');
const stopOf = (spec, line) => spec.lines[line]?.stop;
const cols = ({ spec, cx }) => { const names = kind(spec, 'column'), out = []; cx.root.traverse(o => { if (o.isInstancedMesh && names.has(o.userData.info?.t)) out.push(o); }); return out; };
const drawnLifts = (cx, spec) => { const half = (spec.types.elevator?.elevator.dims.w || 7) / 2, out = []; cx.root.traverse(o => { const l = o.userData.lift; if (l?.e) { const u = l.e.u + o.position.x, v = l.e.v - o.position.z; out.push({ e: l.e, side: l.side, half, at: { u, v }, box: [u - half, v - half, u + half, v + half] }); } }); return out; };
const inPart = (o, id) => o.userData.part?.id === id;

export const checks = {
  // true to the place
  'columns stand only where the station has them': ctx => {
    const { spec, facts } = ctx, out = [], all = cols(ctx);
    for (const r of spec.rooms) if (r.kind === 'platform' && facts.clear(spec, r) && all.some(o => inPart(o, r.id))) out.push([r.id, 'columns on a platform its article calls column-free']);
    for (const s of spec.shells) if (facts.vault(stopOf(spec, s.line))?.spans === 1 && all.some(o => inPart(o, s.id))) out.push([s.id, 'a row of columns under a single vault']);
    return out;
  },
  'no mezzanine where the article puts the turnstiles at platform level': ({ spec, facts }) => spec.rooms.filter(r => r.kind === 'mezzanine' && facts.levelFare(spec, r.line) && spec.rooms.every(p => p.kind !== 'platform' || p.line !== r.line || Math.abs(p.z - r.z) > 3)).map(r => [r.id, 'a hall between the street and the platforms']),
  'a hall beside a platform gathers only the entrances near it': ({ spec, facts }) => spec.rooms.flatMap(h => {
    if (h.kind !== 'mezzanine' || !h.fare?.length || !facts.levelFare(spec, h.line) || spec.rooms.filter(p => p.kind === 'platform' && p.line === h.line && Math.abs(p.z - h.z) < 1).length < 2) return [];
    const [a, b, c, d] = h.rect, up = spec.rooms.filter(r => r.entrance !== undefined && r.ramp && [r.ramp.z0, r.ramp.z1].includes(h.z) && r.rect[0] < c + 0.1 && r.rect[2] > a - 0.1 && r.rect[1] < d + 0.1 && r.rect[3] > b - 0.1);
    const at = up.flatMap(r => spec.entrances.filter(e => e.room === r.id).map(e => e.v)), reach = d - b + 2 * Math.max(0, ...up.map(r => Math.max(r.rect[2] - r.rect[0], r.rect[3] - r.rect[1]))), far = Math.max(...at) - Math.min(...at);
    return at.length && far > reach + 20 ? [[h.id, `entrances ${Math.round(far)} ft apart on the map come down to one hall that reaches ${Math.round(reach)}`]] : []; // 20: as near as the map's points are
  }),
  'a vault is drawn as one, at its published size': ({ spec, facts }) => spec.shells.flatMap(s => {
    const v = facts.vault(stopOf(spec, s.line)); if (!v) return [];
    const w = Math.min(s.rect[2] - s.rect[0], s.rect[3] - s.rect[1]), h = s.ceil + (s.roof?.rise || 0) - s.floor, out = [];
    if (s.roof?.kind !== 'vault' || (s.roof.spans || 1) !== v.spans) out.push([s.id, `a ${s.roof?.kind} roof over a vaulted station`]);
    if (v.w && Math.abs(w - v.w) > 0.1 * v.w) out.push([s.id, `${Math.round(w)} ft wide, not ${v.w}`]);
    if (v.h && Math.abs(h - v.h) > 0.1 * v.h) out.push([s.id, `${Math.round(h)} ft high, not ${v.h}`]);
    return out;
  }),
  'a vault stays open: no floor covers more than a third of it': ({ spec, facts }) => spec.shells.flatMap(s => {
    if (!facts.vault(stopOf(spec, s.line))) return [];
    const [a, b, c, d] = s.rect, over = spec.rooms.filter(r => !r.ramp && r.kind !== 'platform' && r.z > s.floor && r.z < s.ceil + 6).reduce((n, { rect: [p, q, x, y] }) => n + Math.max(0, Math.min(c, x) - Math.max(a, p)) * Math.max(0, Math.min(d, y) - Math.max(b, q)), 0) / ((c - a) * (d - b));
    return over > 1 / 3 ? [[s.id, `${Math.round(over * 100)}% of it lies under a floor`]] : [];
  }),
  // never empty
  'plan opens on the station, not on bare ground': ({ spec, nav }) => {
    const cut = planCutOf(nav.rooms), flat = nav.rooms.filter(r => !r.ramp && !r.mate && r.kind !== 'street' && r.z !== undefined), by = new Map();
    for (const r of flat) by.set(Math.round(r.z), (by.get(Math.round(r.z)) || 0) + areaOf(r));
    const shown = planShows(flat, cut), most = Math.max(...by.values());
    return shown < SEEN * most ? [['plan', `cut at ${Math.round(cut)} ft shows ${Math.round(shown)} sq ft of floor; its largest level has ${Math.round(most)}`]] : [];
  },
  'a walk starts among things, not on bare ground': ({ spec, cx }) => {
    const { u, v, room } = spec.view.start, z = spec.rooms.find(r => r.id === room)?.z ?? 0, b = new THREE.Box3(), M = new THREE.Matrix4(), p = new THREE.Vector3(), at = cx.V(u, v, z); let n = 0;
    cx.root.updateMatrixWorld(true);
    cx.root.traverse(o => {
      if (!o.isMesh || o.isLineSegments2 || /street|land|lid|ghost/.test(o.userData.part?.id || '')) return;
      if (o.isInstancedMesh) { for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); if (p.setFromMatrixPosition(M).applyMatrix4(o.matrixWorld).distanceTo(at) < NEAR) n++; } return; }
      o.geometry.boundingBox || o.geometry.computeBoundingBox(); b.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); if (b.distanceToPoint(at) < NEAR && b.max.y > z - 4 && b.min.y < z + 14) n++;
    });
    return n < FEW ? [[spot([u, v, z]), `${n} things within ${NEAR} ft`]] : [];
  },
  // it works as a station
  'you buy your fare before the gates': ({ spec, cx }) => {
    const out = [];
    cx.root.traverse(o => { if (!o.userData.sells) return; const r = spec.rooms.find(r => inPart(o, r.id)); if (r?.fare?.length && unpaid(r, doorsOf(r, spec.rooms), ...o.userData.sells) === false) out.push([spot([...o.userData.sells, r.z]), `${o.userData.info?.t || 'machine'} stands past them`]); });
    return out;
  },
  'nobody in a wheelchair is put on a stair': ({ spec, cx }) => cx.npcs.filter(g => g.children[0].userData.look.seated && spec.rooms.find(r => r.id === g.userData.spot.room)?.ramp).map(g => [g.userData.spot.room, 'a wheelchair on its steps']),
  'a street stair comes down wholly outside the gates': ({ spec }) => spec.rooms.filter(r => r.fare?.length).flatMap(r => spec.rooms.filter(q => q.ramp && !q.turn).flatMap(q => {
    const [m] = doorsOf(r, [q]); if (!m) return [];
    const [u0, v0, u1, v1] = q.rect, ends = (q.ramp.axis === 'u' ? [v0, v1] : [u0, u1]).map(e => [e, e > (q.ramp.axis === 'u' ? m[1] : m[0]) ? -0.5 : 0.5]).map(([e, i]) => (q.ramp.axis === 'u' ? [m[0], e + i] : [e + i, m[1]]));
    return unpaid(r, [ends[0]], ...ends[1]) ? [] : [[q.id, `the gates of ${r.id} run into its foot`]];
  })),
  'every route on a sign has its own colour': ({ spec }) => Object.entries(spec.lines).flatMap(([id, l]) => (l.routes || []).filter(r => !l.colors?.[r]).map(r => [id, `${r} would take its line's colour`])),
  'no picture hangs again in a room until all of its kind have': ({ cx }) => [...cx.parts.rooms.values()].flatMap(p => {
    const sets = new Map(); p.group.traverse(o => { for (const [set, i] of o.userData.hung?.hung || []) { if (!sets.has(set)) sets.set(set, Array(o.userData.hung.of).fill(0)); sets.get(set)[i]++; } });
    return [...sets].filter(([, n]) => Math.max(...n) - Math.min(...n) > 1).map(([set]) => [p.id, `${set} repeats early`]);
  }),
  'an elevator to the street arrives at a landing on it': ({ spec, cx }) => { const n = (spec.equipment || []).filter(e => e.kind === 'elevator' && Math.abs(e.z1) < 2 && e.z1 - e.z0 >= 3).length; let up = 0, drawn = 0; cx.root.traverse(o => { if (o.userData.info?.t === 'Street landing') up++; if (o.userData.lift?.top > 0 && o.userData.lift.top < 2.5) drawn++; }); return n && up < drawn ? [['street', `${drawn - up} of ${drawn} stop short`]] : []; },
  'a station in the open has no tunnel round it': ({ spec, cx, facts }) => Object.keys(spec.lines).filter(l => facts.open(spec, l)).flatMap(l => {
    const own = spec.shells.filter(s => s.line === l), tile = cx.walls.some(m => own.some(s => s.id === m.userData.part.id) && !/^(retaining|windscreen)$/.test(m.userData.wall.finish));
    return [...own.filter(s => s.roof).map(s => [s.id, `a ${s.roof.kind} roof over it`]), ...(tile ? [[l, 'subway tile on its walls']] : [])];
  }),
  'station tile stops where the platform does': ({ spec, cx }) => cx.walls.flatMap(m => {
    const s = spec.shells.find(b => b.id === m.userData.part.id), w = m.userData.wall; if (!s || w.bare || Math.abs(w.n[0]) < 0.99 || spec.lines[s.line]?.structure !== 'subway') return [];
    const on = spec.rooms.filter(r => r.kind === 'platform' && r.line === s.line && r.z > s.floor && r.z < s.ceil && r.rect[3] - r.rect[1] > r.rect[2] - r.rect[0]), by = on.filter(r => Math.abs(w.n[0] < 0 ? r.rect[0] - s.rect[0] : r.rect[2] - s.rect[2]) < 3), use = by.length ? by : on; if (!use.length || spec.frame?.bend) return [];
    const mid = -m.position.z, half = m.geometry.parameters.depth / 2, past = Math.max(Math.min(...use.map(r => r.rect[1])) - (mid - half), mid + half - Math.max(...use.map(r => r.rect[3]))); return past > 3 ? [[s.id, `runs ${Math.round(past)} ft past it`]] : [];
  }),
  'a tunnel wall is whole where a stair only passes beneath it': ({ spec, cx }) => spec.shells.flatMap(s => [0, 2].flatMap(i => spec.rooms.filter(r => r.ramp?.axis === 'u' && !r.turn && !r.poly).flatMap(r => {
    const u = s.rect[i] + (i ? 0.6 : -0.6), v = (r.rect[1] + r.rect[3]) / 2; if (u < r.rect[0] || u > r.rect[2] || v < s.rect[1] || v > s.rect[3]) return [];
    const z = r.ramp.z0 + (r.ramp.z1 - r.ramp.z0) * (u - r.rect[0]) / (r.rect[2] - r.rect[0]); if (z > s.floor - 11) return []; // 7.5 ft of headroom, and the 2 ft a wall may reach below its bed
    if (spec.rooms.some(q => q !== r && q.kind !== 'street' && q.rect[0] <= u && q.rect[2] >= u && q.rect[1] <= v && q.rect[3] >= v && Math.max(q.z ?? -Infinity, q.ramp?.z0 ?? -Infinity, q.ramp?.z1 ?? -Infinity) > s.floor - 2)) return []; // something else comes through there
    return cx.walls.some(m => m.userData.part.id === s.id && Math.sign(m.userData.wall.n[0]) === (i ? 1 : -1) && Math.abs(-m.position.z - v) < m.geometry.parameters.depth / 2) ? [] : [[s.id, `open over ${r.id}, ${Math.round(s.floor - z)} ft beneath it`]];
  }))),
  'room to step off a stair before the first turnstile': ({ spec }) => spec.rooms.flatMap(r => approach(r, spec.types.fare_control || {}).flatMap(([a, b, c, d], i) => {
    const f = r.fare[i]; if (f.axis !== 'u' || c - a > r.rect[2] - r.rect[0] - 22) return []; // a row nearly as wide as the hall has nowhere else to be
    return spec.rooms.filter(q => q.entrance !== undefined && q.ramp?.axis === 'u' && !q.turn && [q.ramp.z0, q.ramp.z1].includes(r.z) && q.rect[1] < d && q.rect[3] > b && Math.min(Math.abs(q.rect[2] - r.rect[0]), Math.abs(q.rect[0] - r.rect[2])) < 1)
      .filter(q => (q.rect[0] < r.rect[0] ? a - q.rect[2] : q.rect[0] - c) < 8).map(q => [q.id, `lands ${Math.round(q.rect[0] < r.rect[0] ? a - q.rect[2] : q.rect[0] - c)} ft from the gates of ${r.id}`]);
  })),
  // a car is 12.5 ft over the rail with its roof (library/cars.json): under a flight there is either that much room, or no track
  'no stair crosses a track at train height': ({ spec }) => spec.rooms.filter(r => r.ramp).flatMap(r => spec.tracks.flatMap(t => {
    const k = r.ramp.axis === 'u' ? 0 : 1, a = t.axis === 'v' ? 0 : 1, half = 5, run = r.rect[k + 2] - r.rect[k];
    if (t.at + half <= r.rect[a] || t.at - half >= r.rect[a + 2] || r.rect[1 - a] > t.range[1] + 60 || r.rect[3 - a] < t.range[0] - 60) return [];
    const at = x => r.ramp.z0 + (r.ramp.z1 - r.ramp.z0) * Math.min(1, Math.max(0, (x - r.rect[k]) / run)) - t.rail, over = k === a ? [at(t.at - half), at(t.at + half)] : [at(r.rect[k]), at(r.rect[k + 2])], low = Math.min(...over) - 1, top = Math.max(...over) + 7;
    return low < 12 && top > 0 ? [[r.id, `${low.toFixed(1)} ft over the rail of ${t.id}`]] : [];
  })),
  // (pipeline/machines.py: a street elevator to a hall stands on its unpaid side, one on to the platforms on its paid side)
  'an elevator lands on its own side of the gates': ({ spec, cx }) => drawnLifts(cx, spec).flatMap(({ e, at }) => spec.rooms.filter(r => !r.ramp && r.fare?.length && (e.stops || []).some(z => Math.abs(z - r.z) < 1) && at.u > r.rect[0] && at.u < r.rect[2] && at.v > r.rect[1] && at.v < r.rect[3]).flatMap(r => {
    const out = unpaid(r, doorsOf(r, spec.rooms), at.u, at.v), street = e.stops.some(z => Math.abs(z) < 1), down = e.stops.some(z => spec.rooms.some(p => p.kind === 'platform' && Math.abs(p.z - z) < 1));
    return out === null || street === down ? [] : street && !out ? [[r.id, `${e.code} comes from the street to the paid side`]] : !street && out ? [[r.id, `${e.code} goes to the platforms from the unpaid side`]] : [];
  })),
  // riders step on, step off and wait there; measured where the shaft is drawn, at both ends of the flight
  'an elevator leaves both ends of a stair or an escalator clear': ({ spec, cx }) => drawnLifts(cx, spec).flatMap(({ e, box }) => (e.stops || [e.z0, e.z1]).filter(z => Math.abs(z) >= 1).flatMap(z =>
    landsOf(spec.rooms, z, WAIT - 0.1).filter(k => overlap(box, k, -0.01)).map(k => [k.of, `${e.code} stands within ${WAIT} ft of its end`]))),
  'an elevator stands clear of the turnstiles': ({ spec, cx }) => drawnLifts(cx, spec).flatMap(({ e, box }) => spec.rooms.filter(r => r.fare?.length && (e.stops || [e.z0, e.z1]).some(z => Math.abs(z - r.z) < 1) && overlap(box, r.rect, -0.01))
    .filter(r => approach(r, spec.types.fare_control || {}, RUN - 0.1).some(q => overlap(box, q, -0.01))).map(r => [r.id, `${e.code} stands within ${RUN} ft of its gates`])),
  'nobody stands about at a stair or an elevator\'s doors': ({ spec, cx }) => {
    const lifts = drawnLifts(cx, spec), ways = new Map(spec.rooms.filter(r => !r.ramp && r.kind !== 'street').map(r => [r.id, [...landsOf(spec.rooms, r.z, STAND, BESIDE), ...lifts.filter(l => (l.e.stops || []).some(z => Math.abs(z - r.z) < 1)).map(l => beforeDoors(l.at, l.side, l.half, STAND, WIDE + BESIDE))]]));
    return cx.npcs.filter(n => !n.userData.paying).map(n => n.userData.spot).filter(s => s && !s.aboard && !s.run && ways.get(s.room)?.some(q => overlap([s.u, s.v, s.u, s.v], q, -0.01))).map(s => [s.room, `somebody at ${spot([s.u, s.v])}`]);
  },
  'riders in a hall do not stand in a clump': ({ spec, cx }) => spec.rooms.filter(r => r.kind !== 'platform').flatMap(r => {
    const all = cx.npcs.filter(n => !n.userData.staged && n.userData.spot?.room === r.id && !n.userData.spot.run).map(n => n.userData.spot);
    return all.flatMap((a, i) => (all.slice(i + 1).filter(b => Math.hypot(a.u - b.u, a.v - b.v) < APART - 0.1).length > 1 ? [[r.id, `three within ${APART} ft at ${spot([a.u, a.v])}`]] : []));
  }),
  'a passage on to another station is not walled shut': ({ spec, cx }) => spec.rooms.filter(r => r.transfer && !r.ramp).flatMap(r => {
    const on = ['u0', 'v0', 'u1', 'v1'].filter(k => cx.walls.some(m => inPart(m, r.id) && m.userData.wall.n[k[0] === 'u' ? 0 : 1] === (k[1] === '1' ? 1 : -1))); return on.length > 2 ? [[r.id, 'walls on ' + on.join(', ')]] : [];
  }),
  'an elevator shows its doors where the floor allows': ({ spec, cx }) => drawnLifts(cx, spec).filter(({ e, at, side, half }) => !facing(spec).includes(side) && facing(spec).some(s => doorRun(spec, { ...e, ...at }, s, half) >= OPEN)).map(({ e }) => [e.code, 'its doors face away from the reader']),
  // the row and its wide gate at the end (place.js, approach)
  'nothing stands before the gates': ({ spec, cx }) => spec.rooms.filter(r => r.fare?.length).flatMap(r => {
    const out = [], lanes = approach(r, spec.types.fare_control || {}), hit = (k, what) => { if (lanes.some(q => overlap(q, k, -1))) out.push([r.id, `${what} stands before its gates`]); };
    cx.root.traverse(o => { if (o.userData.body && o.userData.part?.id === r.id) hit(o.userData.body, o.userData.info?.t); });
    for (const s of spec.rooms) if (s.ramp && Math.min(s.ramp.z0, s.ramp.z1) < r.z + 7 && Math.max(s.ramp.z0, s.ramp.z1) > r.z - 1) hit(s.rect, s.name);
    return out;
  }),
  'nothing stands before an elevator\'s doors': ({ spec, cx }) => {
    const lifts = drawnLifts(cx, spec), out = [];
    for (const { e, side, half, at } of lifts) for (const z of (e.stops || [e.z0, e.z1]).filter(z => Math.abs(z) >= 1)) {
      const q = beforeDoors(at, side, half, BEFORE - 0.1), hit = (k, what) => { if (overlap(q, k, -0.01)) out.push([e.code, `${what} ${BEFORE} ft or less before its doors, ${Math.round(z)} ft`]); };
      for (const r of spec.rooms) if (r.ramp && Math.min(r.ramp.z0, r.ramp.z1) < z + 7 && Math.max(r.ramp.z0, r.ramp.z1) > z - 1) hit(r.rect, r.kind);
      for (const o of lifts) if (o.e !== e && (o.e.stops || []).some(s => Math.abs(s - z) < 1)) hit(o.box, o.e.code);
      cx.root.traverse(o => { if (o.userData.body && Math.abs(spec.rooms.find(r => r.id === o.userData.part?.id)?.z - z) < 1) hit(o.userData.body, o.userData.info?.t); });
      const u = (q[0] + q[2]) / 2, v = (q[1] + q[3]) / 2; if (!spec.rooms.some(r => !r.ramp && Math.abs(r.z - z) < 1 && u > r.rect[0] && u < r.rect[2] && v > r.rect[1] && v < r.rect[3])) out.push([e.code, `its doors open on no floor, ${Math.round(z)} ft`]);
    }
    return out;
  },
  'a machine and a stall stand off the railing': ({ spec, cx }) => {
    const out = [], rails = new Map(spec.rooms.map(r => [r.id, railsOf(r)]));
    cx.root.traverse(o => { const [p, id, m] = o.userData.sells ? [o.userData.sells, o.userData.part?.id, 2.4] : o.userData.look?.stays ? [[o.parent.position.x, -o.parent.position.z], o.parent.userData.spot.room, 3] : []; if (p && rails.get(id)?.some(k => overlap([...p, ...p], k, m))) out.push([id, `${o.userData.look?.name || o.userData.info?.t} at ${spot(p)} is against the railing`]); });
    return out;
  },
  'the ground between two tunnels is solid': ({ spec, cx }) => {
    const { w, wall_t } = Object.values(spec.types.tunnel_box)[0].dims, fills = []; cx.root.traverse(o => { if (o.userData.between) { o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox; fills.push([b.min.x, -b.max.z, b.max.x, -b.min.z]); } });
    return spec.shells.filter(s => !spec.lines[s.line].el).flatMap(s => between(spec, spec.tracks.filter(t => t.line === s.line && t.rail > s.floor && t.rail < s.ceil), w / 2 + wall_t))
      .filter(([t, , c0, c1, x0, x1]) => !fills.some(f => overlap(f, t.axis === 'v' ? [c0 + 0.1, x0 + 0.1, c1 - 0.1, x1 - 0.1] : [x0 + 0.1, c0 + 0.1, x1 - 0.1, c1 - 0.1]))).map(([t, , c0, , x0]) => [t.line, `a hole beside its tunnel at ${spot(t.axis === 'v' ? [c0, x0] : [x0, c0])}`]);
  },
  'the ground between two tunnels is marked as earth': ({ cx }) => { const bare = []; cx.root.traverse(o => { if (o.userData.between && !o.children.some(l => l.isLineSegments2 && l.geometry.attributes.instanceStart?.count)) bare.push([o.userData.part.id, 'blank ground beside its tunnel']); }); return bare; },
  'no booth or machine stands at the foot of a street stair': ({ spec, cx }) => {
    const out = [], feet = new Map(spec.rooms.map(r => [r.id, doorsOf(r, spec.rooms)]));
    cx.root.traverse(o => { const { body, sells, part, info } = o.userData; if (body && feet.get(part?.id)?.some(([u, v]) => overlap(body, [u, v, u, v], LANDS))) out.push([part.id, `${info?.t} at ${spot(sells)}`]); });
    return out;
  },
  // a step off each one's own foot, where the hall has another place for one of them (pipeline/template.py stair)
  'two street stairs do not land on one corner': ({ spec }) => {
    const up = spec.rooms.filter(r => r.entrance !== undefined && r.ramp && !r.turn && r.kind === 'stair').map(r => { const k = r.ramp.axis === 'u' ? 0 : 1, low = r.ramp.z0 < r.ramp.z1, at = r.rect[low ? k : k + 2], f = [...r.rect]; f[k] = low ? at - 4 : at; f[k + 2] = low ? at : at + 4; return { r, k, f, z: Math.min(r.ramp.z0, r.ramp.z1) }; });
    return up.flatMap((a, i) => up.slice(i + 1).filter(b => a.k !== b.k && Math.abs(a.z - b.z) < 1 && overlap(a.f, b.f)).map(b => [a.r.id, `and ${b.r.id} land on one corner`]));
  },
  'a name can be read on its tablet': ({ spec }) => Object.entries(spec.lines).filter(([, l]) => l.paint?.tablet && contrast(l.paint.letters, l.paint.tablet) < 1.5).map(([k, l]) => [k, `${l.paint.letters} letters on ${l.paint.tablet}`]),
  // riders queue there and come through (pipeline/machines.py, GATES)
  'an elevator leaves the floor at the turnstiles clear': ({ spec }) => {
    const h = (spec.types.elevator?.elevator.dims.w || 7) / 2;
    return spec.rooms.flatMap(r => approach(r, spec.types.fare_control || {}).flatMap(([a, b, c, d], i) => {
      const f = r.fare[i], [u, v] = f.axis === 'u' ? [0, 1] : [1, 0], q = [u ? f.at - 5 : a, v ? f.at - 5 : b, u ? f.at + 5 : c, v ? f.at + 5 : d];
      return (spec.equipment || []).filter(e => e.kind === 'elevator' && (e.stops || [e.z0, e.z1]).some(z => Math.abs(z - r.z) < 1) && e.u > r.rect[0] && e.u < r.rect[2] && e.v > r.rect[1] && e.v < r.rect[3] && e.u + h > q[0] && e.u - h < q[2] && e.v + h > q[1] && e.v - h < q[3])
        .map(e => [r.id, `${e.code} stands ${(Math.abs(e[v ? 'v' : 'u'] - f.at) - h).toFixed(1)} ft from the turnstiles`]);
    }));
  },
  'no column of a hall stands before its gates or at the foot of a flight': ctx => {
    const { spec } = ctx, M = new THREE.Matrix4(), p = new THREE.Vector3(), rooms = spec.rooms, out = [];
    for (const o of cols(ctx)) {
      const r = rooms.find(q => inPart(o, q.id) && q.kind !== 'platform'); if (!r) continue;
      const feet = feetOf(r, rooms), ways = [...approach(r, spec.types.fare_control || {}, RUN), ...drawnLifts(ctx.cx, spec).filter(l => (l.e.stops || []).some(z => Math.abs(z - r.z) < 1)).map(l => beforeDoors(l.at, l.side, l.half, STAND, WIDE))];
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); p.setFromMatrixPosition(M); const [u, v] = [p.x, -p.z]; if (feet.some(([a, b]) => Math.max(Math.abs(u - a), Math.abs(v - b)) < FOOT - 0.1) || ways.some(([a, b, c, d]) => u > a && u < c && v > b && v < d)) out.push([r.id, `a column at ${spot([u, v])}`]); }
    }
    return out;
  },
  'nothing hangs half hidden behind a booth or a machine': ({ cx }) => {
    const art = [], hides = []; cx.root.traverse(o => { const { hung, hides: h, part } = o.userData; if (hung) for (const p of hung) art.push([part?.id, p]); if (h) hides.push([part?.id, h]); });
    return hides.flatMap(([id, [a, b, c, d]]) => art.filter(([on, [u, v]]) => on === id && u > a && u < c && v > b && v < d).map(([, p]) => [id, `a poster at ${spot(p)}`]));
  },
  'whoever buys a fare stands clear of the gates': ({ spec, cx }) => {
    const out = [], ways = new Map(spec.rooms.map(r => [r.id, approach(r, spec.types.fare_control || {})]));
    cx.root.traverse(o => { const q = o.userData.queue; if (q && ways.get(o.userData.part?.id)?.some(([a, b, c, d]) => q[0] < c && q[2] > a && q[1] < d && q[3] > b)) out.push([o.userData.part.id, `${o.userData.info?.t} at ${spot(o.userData.sells)}`]); });
    return out;
  },
  'nothing stands in the way to the turnstiles': ({ spec, cx }) => {
    const out = [], ways = spec.rooms.flatMap(r => approach(r, spec.types.fare_control || {}, RUN).map(w => [r, w])), add = (what, u, v, z) => { for (const [r, [a, b, c, d]] of ways) if (Math.abs(r.z - z) < 1 && u > a && u < c && v > b && v < d) out.push([r.id, `${what} at ${spot([u, v])}`]); };
    for (const n of cx.npcs) { const s = n.userData.spot; if (s && !n.userData.staged && !s.aboard && !s.run) add('somebody', s.u, s.v, n.position.y); }
    for (const n of cx.npcs) if (n.userData.staged && n.children[0].userData.look?.stays) out.push([n.children[0].userData.look.id, 'at work, and going through the gates or up a stair']);
    return out;
  },
  'a wheelchair only where there is a step-free way': ({ spec, cx }) => cx.npcs.filter(n => n.children[0].userData.look?.seated).flatMap(n => { const r = spec.rooms.find(q => q.id === n.userData.spot?.room); return r && !r.ramp && !stepFree(spec, r) ? [[r.id, 'a rider in a wheelchair, and stairs the only way in']] : []; }),
  'nobody stands in a wall': ({ spec, cx }) => cx.npcs.flatMap(n => { const { u, v, room } = n.userData.spot || {}, r = spec.rooms.find(q => q.id === room); return !r || r.ramp || n.userData.staged || u > r.rect[0] + 0.5 && u < r.rect[2] - 0.5 && v > r.rect[1] + 0.5 && v < r.rect[3] - 0.5 ? [] : [[room, `someone at ${spot([u, v])}`]]; }),
  'a stair the MTA files as inside a building has no street railing': ({ spec }) => (spec.entrances || []).filter(e => /Easement/.test(e.type)).flatMap(e => { const r = spec.rooms.find(q => q.id === e.room); return r?.around && r.around !== 'in_building' ? [[r.id, `${r.around} round a stair inside a building`]] : []; }),
  'no street stair stands inside a building': ({ cx }) => { const out = new Set(); cx.root.traverse(o => { if (o.userData.ground === 'wall') for (const r of o.userData.ways || []) if (r.around && r.around !== 'in_building') out.add(r.id); }); return [...out].map(id => [id, 'an outdoor stair, within the walls of a lobby']); },
  'sidewalk pieces lie apart, and what stands on one stays on it': ({ cx }) => {
    const all = []; cx.root.traverse(o => { if (o.userData.ground) { const a = o.geometry.attributes.position; all.push({ id: o.userData.part.id, kind: o.userData.ground, pts: Array.from({ length: a.count }, (_, i) => [a.getX(i), a.getZ(i)]) }); } });
    const span = (pts, n) => { let lo = Infinity, hi = -Infinity; for (const p of pts) { const d = p[0] * n[0] + p[1] * n[1]; lo = Math.min(lo, d); hi = Math.max(hi, d); } return [lo, hi]; };
    // a piece is a rectangle: its two ways are those of its longest edge and the one across it
    const ways = p => { let best = null, c = p.pts[0]; for (const q of p.pts) { const d = Math.hypot(q[0] - c[0], q[1] - c[1]); if (d > (best?.d || 0)) best = { d, q }; } c = best.q; const near = p.pts.map(q => [q[0] - c[0], q[1] - c[1]]).filter(q => Math.hypot(...q) > 0.1), l = (x => [x[0] / Math.hypot(...x), x[1] / Math.hypot(...x)]), rim = near.map(l).filter(n => { const [lo, hi] = span(p.pts, [-n[1], n[0]]), at = -n[1] * c[0] + n[0] * c[1]; return at - lo < 0.05 || hi - at < 0.05; }); return rim.length ? [rim[0], [-rim[0][1], rim[0][0]]] : [[1, 0], [0, 1]]; };
    const walks = all.filter(p => p.kind === 'walk').map(p => ({ ...p, n: ways(p) })), out = [];
    for (let i = 0; i < walks.length; i++) for (let j = i + 1; j < walks.length; j++) { const [a, b] = [walks[i], walks[j]]; if ([...a.n, ...b.n].every(n => { const [p, q] = [span(a.pts, n), span(b.pts, n)]; return Math.min(p[1], q[1]) - Math.max(p[0], q[0]) > 0.1; })) out.push([a.id, `lies through ${b.id}'s`]); }
    for (const w of all) if (w.kind === 'wall' && !walks.some(p => p.id === w.id && p.n.every(n => { const [a, b] = [span(p.pts, n), span(w.pts, n)]; return b[0] > a[0] - 0.1 && b[1] < a[1] + 0.1; }))) out.push([w.id, 'its walls stand off the sidewalk']);
    return out;
  },
  // gates that stand along a room's side are the way out of it there: what they open onto is a floor, not a wall
  'gates open onto a floor': ({ spec }) => spec.rooms.flatMap(r => (r.fare || []).filter(f => f.axis && f.through != null).flatMap(f => {
    const i = f.axis === 'v' ? 0 : 1, side = [r.rect[i], r.rect[i + 2]].find(e => Math.abs(e - f.at) < 1.6); if (side === undefined) return [];
    const onto = spec.rooms.some(q => q !== r && !q.ramp && q.kind !== 'street' && Math.abs(q.z - r.z) < 4 && q.rect[1 - i] <= f.through && q.rect[3 - i] >= f.through && q.rect[i] - 1 <= side && q.rect[i + 2] + 1 >= side);
    return onto ? [] : [[r.id, 'its gates open onto a wall']];
  })),
  'nothing on a platform comes up through its canopy': ({ spec, cx }) => {
    const roofs = [], out = new Set(), names = new Set([...kind(spec, 'sign'), ...Object.values(spec.types.amenity || {}).filter(t => t.place.where === 'hang').map(t => t.name)]), p = new THREE.Vector3(); cx.root.updateMatrixWorld(true);
    cx.root.traverse(o => roofs.push(...(o.userData.canopies || [])));
    if (roofs.length) cx.root.traverse(o => { const t = o.userData.info?.t, P = names.has(t) && o.isMesh && o.geometry.attributes.position; if (!P) return;
      for (let i = 0; i < P.count; i++) { cx.root.worldToLocal(p.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld)); if (roofs.some(({ rect: r, z, top }) => p.y > top + 0.05 && p.y < z + 4 && p.x > r[0] && p.x < r[2] && -p.z > r[1] && -p.z < r[3])) { out.add(`${t} at ${spot([p.x, -p.z])}`); break; } } });
    return [...out].map(x => ['canopy', x]);
  },
  'an elevator ends at the top of its shaft': ({ cx }) => {
    const out = []; cx.root.traverse(o => { const t = o.userData.info?.t; if (!o.isMesh || !o.userData.lift) return; const { top } = o.userData.lift; o.geometry.computeBoundingBox(); if (o.geometry.boundingBox.max.y > top + 0.7) out.push([t, `rises ${(o.geometry.boundingBox.max.y - top).toFixed(1)} ft past it`]); }); return out;
  },
  // corners and joints
  'walls of different rooms that meet close the corner': ({ cx, wallsOf }) => {
    const W = wallsOf(cx).filter(w => w.ends.flat().every(Boolean)), out = new Set(), d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const to = (p, a, b) => { const l = d(a, b) || 1, t = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l / l, k = Math.min(1, Math.max(0, t)); return Math.hypot(a[0] + (b[0] - a[0]) * k - p[0], a[1] + (b[1] - a[1]) * k - p[1]); };
    const within = (p, q) => { const n = q.length, s = q.map((a, i) => { const b = q[(i + 1) % n]; return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]); }); return s.every(x => x >= 0) || s.every(x => x <= 0); };
    const on = (p, { ends: [[i0, o0], [i1, o1]] }) => (within(p, [i0, i1, o1, o0]) ? 0 : Math.min(to(p, i0, i1), to(p, o0, o1))); // inside its thickness is closed
    for (const w of W) for (const x of W) if (w.part !== x.part && Math.min(w.z[1], x.z[1]) - Math.max(w.z[0], x.z[0]) > 3) for (const [i, o] of w.ends) {
      const g = Math.min(on(i, x), on(o, x)); if (g > 0.35 && g < 0.75 // wider is a doorway's jamb
         && !W.some(y => y !== w && y !== x && Math.min(on(i, y), on(o, y)) < 0.35 && Math.min(w.z[1], y.z[1]) - Math.max(w.z[0], y.z[0]) > 3)) out.add(`${w.part}|${x.part}|${spot([...i, w.z[0]])}|${g.toFixed(1)}`);
    }
    return [...out].map(s => { const [a, b, at, g] = s.split('|'); return [at, `${a} stops ${g} ft short of ${b}`]; });
  },
  'no two walls or floors share a face, which would flicker': ({ cx }) => {
    const F = new Map(), v = new THREE.Vector3(), out = new Map(), solid = [...cx.walls]; cx.root.traverse(o => { if (o.userData.deck) solid.push(o); });
    for (const m of solid) {
      m.updateMatrix(); const p = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : p.count, mine = new Map();
      for (let i = 0; i < n; i += 3) {
        const t = [0, 1, 2].map(k => v.fromBufferAttribute(p, ix ? ix.getX(i + k) : i + k).applyMatrix4(m.matrix).toArray()), a = [0, 1, 2].find(k => Math.abs(t[0][k] - t[1][k]) < 1e-3 && Math.abs(t[0][k] - t[2][k]) < 1e-3); if (a === undefined) continue;
        const [b, c] = [0, 1, 2].filter(k => k !== a), turn = (t[1][b] - t[0][b]) * (t[2][c] - t[0][c]) - (t[1][c] - t[0][c]) * (t[2][b] - t[0][b]); if (Math.abs(turn) < 1e-3) continue;
        const key = `${a}|${turn > 0}|${t[0][a].toFixed(2)}`, q = mine.get(key) || [Infinity, Infinity, -Infinity, -Infinity]; mine.set(key, q);
        for (const x of t) { q[0] = Math.min(q[0], x[b]); q[1] = Math.min(q[1], x[c]); q[2] = Math.max(q[2], x[b]); q[3] = Math.max(q[3], x[c]); }
      }
      for (const [k, q] of mine) if (!m.userData.deck || !k.startsWith('1')) F.set(k, [...(F.get(k) || []), { q, id: m.userData.part.id }]); // a floor's top is cut round its openings: its bounds say nothing
    }
    for (const [k, list] of F) for (const [i, x] of list.entries()) for (const y of list.slice(i + 1)) if (x.id !== y.id) {
      const w = Math.min(x.q[2], y.q[2]) - Math.max(x.q[0], y.q[0]), h = Math.min(x.q[3], y.q[3]) - Math.max(x.q[1], y.q[1]);
      if (w > 0.1 && h > 0.1 && w * h > 0.5) out.set(`${[x.id, y.id].sort()}`, [`${'xyz'[k[0]]} ${k.split('|')[2]}`, `${x.id} and ${y.id} share ${Math.round(w * h)} sq ft`]);
    }
    return [...out.values()];
  },
  // solid and standing
  'every column stands on a floor and reaches what it carries': ctx => {
    const { spec } = ctx, out = [], b = new THREE.Box3(), M = new THREE.Matrix4();
    for (const o of cols(ctx)) {
      const r = spec.rooms.find(r => inPart(o, r.id)), s = spec.shells.find(s => inPart(o, s.id)), lo = r ? r.z : s?.floor; if (lo === undefined) continue;
      o.geometry.boundingBox || o.geometry.computeBoundingBox(); o.getMatrixAt(0, M); b.copy(o.geometry.boundingBox).applyMatrix4(M);
      if (Math.abs(b.min.y - lo) > 0.3) out.push([o.userData.part.id, `feet at ${b.min.y.toFixed(1)}, floor at ${lo}`]);
    }
    return out;
  },
};
