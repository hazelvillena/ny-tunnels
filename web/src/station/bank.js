// A line on an embankment (library typology: elevated.embankment): earth held between two retaining walls from the
// street up to the deck, open where a room stands under the tracks. The station, its section and its walkable street all
// read it from here. Pure data, no three.js.
import { tunnelOf } from './tunnels.js';
const DECK = 1.5; // ft: the track bed over it (build.js)

// { u: [from, to], top, wall, runs: [[v0, v1]...] } for a shell; `ranges` are its tracks' [from, to], tunnels included
export function bank(shell, ranges, { dims: { wall_t: wall } }, rooms) {
  const [u0, , u1] = shell.rect, top = shell.floor - DECK;
  let runs = [[Math.min(...ranges.map(r => r[0])), Math.max(...ranges.map(r => r[1]))]];
  for (const r of rooms) if (r.kind !== 'street' && r.kind !== 'platform' && (r.ramp ? Math.min(r.ramp.z0, r.ramp.z1) : r.z) < top - 1 && r.rect[0] < u1 && r.rect[2] > u0)
    runs = runs.flatMap(([a, b]) => [[a, Math.min(b, r.rect[1] - wall)], [Math.max(a, r.rect[3] + wall), b]].filter(([p, q]) => q - p > wall));
  return { u: [u0, u1], top, wall, runs };
}

// every bank of a station
export function banks(spec, rooms) {
  return spec.shells.flatMap(s => {
    const el = spec.types?.elevated?.[spec.lines[s.line]?.el]; if (!el?.dims.wall_t) return [];
    return [bank(s, spec.tracks.filter(t => t.line === s.line && t.rail > s.floor && t.rail < s.ceil).map(t => { const T = tunnelOf(spec, t); return [t.range[0] - T[0], t.range[1] + T[1]]; }), el, rooms)].map(b => ({ ...b, shell: s }));
  });
}
