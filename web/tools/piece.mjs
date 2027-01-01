// Where to cut a station's illustration out, by one rule: a way in from the street, the hall it comes down to, the platform
// on that side with its stair, and the track beyond it. Prints an entry for library/illustrations.json; a person looks, and may change it.
//   node tools/piece.mjs <id>,<id>     [--turn 90] the corner it is seen from: the way in climbs away from the eye, the platform runs towards it
import fs from 'fs';

const read = f => JSON.parse(fs.readFileSync(f)), arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const EYE = { 0: [1, -1], 90: [1, 1], 180: [-1, 1], 270: [-1, -1] }; // which way the eye lies, [u, v]
const GAP = { walk: 5.5, lobby: 17.5, wall: 2, foot: 18, long: 130, beside: 5.5, train: 0.42, edge: 1.1 }; // ft: what is kept past a street stair, an indoor one, a wall, a platform stair's foot; a picture's length; past a track's middle: a car's side, short of any columns; where the leaving train ends (share); paper round it all

export function pieceOf(spec, { look, turn }) {
  const inside = (r, b) => r[0] >= b[0] && r[1] >= b[1] && r[2] <= b[2] && r[3] <= b[3]; let e = EYE[turn]; const street = r => r.ramp && Math.max(r.ramp.z0, r.ramp.z1) === 0, low = r => Math.min(r.ramp.z0, r.ramp.z1), hit = (a, b, m = 1) => a[0] < b[2] + m && b[0] < a[2] + m && a[1] < b[3] + m && b[1] < a[3] + m;
  const mid = r => [(r.rect[0] + r.rect[2]) / 2, (r.rect[1] + r.rect[3]) / 2], far = (r, k, s) => r.rect[s > 0 ? k + 2 : k], away = r => Math.hypot(mid(r)[0] - look[0], mid(r)[1] - look[1]);
  const halls = spec.rooms.filter(r => !r.ramp && !['platform', 'street'].includes(r.kind) && !r.poly && spec.rooms.some(q => street(q) && Math.abs(low(q) - r.z) < 1 && hit(q.rect, r.rect))), hall = halls.sort((a, b) => away(a) - away(b))[0];
  const climbs = r => { const k = r.ramp.axis === 'u' ? 0 : 1; return [k, r.ramp.z1 > r.ramp.z0 ? 1 : -1]; }; // the way it goes up: [axis, sign]
  const line = spec.tracks.find(t => t.line === hall.line) || spec.tracks[0], a = line.axis === 'v' ? 1 : 0, c = 1 - a; // along the tracks, and across them
  const all = spec.rooms.filter(r => street(r) && Math.abs(low(r) - hall.z) < 1 && hit(r.rect, hall.rect)), up = all.filter(r => (([k, s]) => s * e[k] < 0)(climbs(r))).sort((p, q) => away(p) - away(q)), ways = up.filter(r => `${climbs(r)}` === `${climbs(up[0])}`); // those that climb one way, side by side
  const side = -e[c], plats = spec.rooms.filter(r => r.kind === 'platform' && r.rect[a] < hall.rect[a + 2] + 80 && r.rect[a + 2] > hall.rect[a] - 80), top = Math.max(...plats.map(p => p.z)), plat = plats.filter(p => p.z === top).sort((p, q) => (mid(q)[c] - mid(p)[c]) * side)[0];
  // a way in across the tracks leaves the other way free: towards the platform stair, or the longer stretch of platform
  if (ways.length && climbs(ways[0])[0] === c) { const d = spec.rooms.find(r => r.ramp && !street(r) && hit(r.rect, hall.rect) && hit(r.rect, plat.rect, -1) && climbs(r)[0] === a), s = Math.sign((d ? mid(d)[a] : mid(plat)[a]) - mid(hall)[a]); e = e.slice(); e[a] = s; turn = +Object.keys(EYE).find(k => `${EYE[k]}` === `${e}`); }
  const shell = spec.shells.filter(s => hit(s.rect, plat.rect) && plat.z > s.floor && plat.z < s.ceil)[0];
  const indoors = r => r.around === 'in_building' || (!r.around && r.ramp), past = r => (climbs(r)[1] * side > 0 && climbs(r)[0] === c && indoors(r) ? GAP.lobby : GAP.walk);
  // across: from past the way in to the track beyond the platform
  const outer = Math.max(...[hall, shell].map(r => far(r, c, side) * side + GAP.wall), ...ways.map(r => far(r, c, side) * side + past(r))) * side, next = spec.tracks.filter(t => (far(plat, c, -side) - t.at) * side > 0).sort((p, q) => (q.at - p.at) * side)[0], near = (next ? Math.min(...spec.tracks.filter(t => Math.abs(t.at - next.at) < 4).map(t => t.at * side)) * side : far(plat, c, -side)) - side * GAP.beside, lim = far(shell, c, -side) + side * 0.3, inner = side > 0 ? Math.max(near, lim) : Math.min(near, lim);
  // along: from behind the hall to past the foot of the platform's stair
  const s = e[a], down = spec.rooms.filter(r => r.ramp && !street(r) && hit(r.rect, hall.rect) && hit(r.rect, plat.rect, -1) && climbs(r)[0] === a), on = spec.rooms.filter(r => r.ramp && !street(r) && !down.includes(r) && climbs(r)[0] === a && Math.abs(low(r) - plat.z) < 1 && hit(r.rect, plat.rect, -1) && spec.rooms.some(q => !q.ramp && Math.abs(q.z - Math.max(r.ramp.z0, r.ramp.z1)) < 1 && q.id !== hall.id && hit(q.rect, r.rect) && down.some(d => hit(d.rect, q.rect) && Math.abs(low(d) - q.z) < 1))), foot = Math.max(-1e9, ...[...down, ...on.filter(r => far(r, a, s) * s > Math.max(...down.map(d => far(d, a, s) * s)))].map(r => far(r, a, s) * s + GAP.foot)); // by way of a second hall where there is one
  const end = far(shell, a, -s), back = Math.min(far(hall, a, -s) * s - GAP.wall, ...ways.map(r => far(r, a, -s) * s - past(r))), start = back - end * s < 20 && back - end * s > 0 ? end * s - GAP.wall : back, whole = Math.min(far(shell, a, s) * s + GAP.wall, Math.max(foot, start + GAP.long));
  // a stair that front would slice is left out, where that still clears the foot; else it is shown whole
  const split = spec.rooms.find(r => r.ramp && !down.includes(r) && !street(r) && Math.abs(Math.max(r.ramp.z0, r.ramp.z1) - plat.z) < 1 && hit(r.rect, plat.rect, -1) && far(r, a, s) * s > whole && far(r, a, -s) * s < whole), front = !split ? whole : far(split, a, -s) * s - 1.5 > foot - GAP.foot + 8 ? far(split, a, -s) * s - 1.5 : far(split, a, s) * s + GAP.wall;
  const box = []; box[c] = Math.min(outer, inner); box[c + 2] = Math.max(outer, inner); box[a] = Math.min(start * s, front * s); box[a + 2] = Math.max(start * s, front * s);
  // the train on the near track is leaving, so the platform shows
  const beyond = spec.tracks.filter(t => Math.abs(t.range[0] - plat.rect[a]) < 30 && (far(plat, c, -side) - t.at) * side > 0).sort((p, q) => Math.abs(p.at - mid(plat)[c]) - Math.abs(q.at - mid(plat)[c]))[0], clear = [...spec.shells.map(s => `${s.id}-tunnel`), ...all.filter(r => !ways.includes(r)).map(r => r.id)];
  clear.push(...spec.rooms.filter(r => r.kind === 'passage' && hit(r.rect, box, -1) && !inside(r.rect, box)).map(r => r.id)); // nor a passage the cut would leave a stump of
 // (where the hall stands beside the platform it would hide the gates: there it comes in at the front)
  const beside = Math.abs(hall.z - plat.z) < 1 && climbs(ways[0])[0] === c, out = beyond ? [[beyond.id, beside ? 'in' : +((start + (front - start) * GAP.train) * s).toFixed(1)]] : [];
  // centred: everything in it, as the eye sees it (isometric)
  const pts = []; const add = ([u0, v0, u1, v1], z) => { for (const u of [u0, u1]) for (const v of [v0, v1]) pts.push([u, v, z]); }; add(box, shell.floor); add([0, 1, 2, 3].map(i => (i < 2 ? Math.max : Math.min)(hall.rect[i], box[i])), hall.z + 9); for (const r of ways) add([0, 1, 2, 3].map(i => (i < 2 ? Math.max(r.rect[i] - past(r), box[i]) : Math.min(r.rect[i] + past(r), box[i]))), 9);
  const A = Math.SQRT1_2, H = Math.sqrt(2 / 3), V = Math.sqrt(1 / 3), x = ([u, v]) => A * (e[0] === e[1] ? e[0] * (v - u) : e[0] * (u + v)), y = ([u, v, z]) => z * H - V * A * (u * e[0] + v * e[1]), X = pts.map(x), Y = pts.map(y), cx = (Math.min(...X) + Math.max(...X)) / 2, cy = (Math.min(...Y) + Math.max(...Y)) / 2, ft = Math.max(Math.max(...X) - Math.min(...X), Math.max(...Y) - Math.min(...Y)) * GAP.edge;
  const m = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2, 0], dx = (cx - x(m)) * A, l = e[0] === e[1] ? [m[0] - e[0] * dx, m[1] + e[0] * dx] : [m[0] + e[0] * dx, m[1] + e[0] * dx]; // slid across to the middle, then up or down
  for (const r of spec.rooms) if (street(r) && !ways.includes(r) && !clear.includes(r.id) && `${climbs(r)}` === `${climbs(ways[0])}` && inside(r.rect, box)) ways.push(r); // a second hall's, within the cut
  return { look: [...l, (cy - y([...l, 0])) / H].map(q => +q.toFixed(1)), ft: Math.round(ft), cut: 'street', turn, clear, piece: box.map(q => +q.toFixed(1)), out, ways: ways.map(r => r.id), hall: hall.id, plat: plat.id };
}

if (process.argv[1].endsWith('piece.mjs')) for (const id of process.argv[2].split(',')) try {
  const was = read('../library/illustrations.json').pictures.find(p => p.id === id); console.log(JSON.stringify({ id, ...pieceOf(read(`public/data/complexes/${id}.json`), { ...was, turn: +(arg('--turn') ?? was.turn) }) }));
} catch (x) { console.log(JSON.stringify({ id, failed: x.message })); }
