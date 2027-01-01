// cut ground carries the draftsman's mark for earth: threes of short strokes, turned this way and that, never in rows.
// Stroke ends [across, along] over that rectangle
const MARK = { apart: 7, strokes: [1.8, 1.3, 0.8], gap: 0.55 }; // ft from one three to the next, how long its strokes are, and between them
export const earthMarks = ([c0, c1, x0, x1], rnd) => {
  const half = MARK.strokes[0] / 2, n = [c1 - c0, x1 - x0].map(l => Math.max(1, Math.round(l / MARK.apart))), out = [];
  for (let i = 0; i < n[0]; i++) for (let k = 0; k < n[1]; k++) {
    const mid = [[c0, c1, i, n[0]], [x0, x1, k, n[1]]].map(([a, b, j, m]) => { const p = a + (b - a) * (j + 0.5 + (rnd() - 0.5) * 0.6) / m; return Math.min(b - half, Math.max(a + half, p)); });
    const turn = ((i + k) % 2 ? 1 : 0) * Math.PI / 2 + (rnd() - 0.5) * 0.5, [x, y] = [Math.cos(turn), Math.sin(turn)];
    MARK.strokes.forEach((l, q) => { const o = (q - 1) * MARK.gap, [a, b] = [mid[0] - y * o, mid[1] + x * o]; out.push([[a - x * l / 2, b - y * l / 2], [a + x * l / 2, b + y * l / 2]]); });
  }
  return out;
};
// running tunnel beyond each end of a station box: [low end, high end] in ft along the track axis. A line's
// `tunnel` in the layout overrides the default (0 = the track ends here, e.g. a terminal bumper). Trimmed where
// it would run into another box at the same depth.
export const TUNNEL = 300;
export function tunnelOf(spec, t) {
  if (t.stub) return t.stub; // the ends that meet the surveyed track (station/approach.js)
  const line = spec.lines[t.line], [lo, hi] = line.tunnel || [TUNNEL, TUNNEL], z0 = t.rail - 1.5, z1 = t.rail + 15;
  const ax = t.axis === 'v' ? [1, 3] : [0, 2], cr = t.axis === 'v' ? [0, 2] : [1, 3];
  const own = spec.shells.find(s => s.line === t.line && t.rail > s.floor && t.rail < s.ceil);
  const out = [lo, hi];
  for (const s of spec.shells) {
    if (s === own || s.ceil < z0 || s.floor > z1 || s.rect[cr[0]] > t.at + 6 || s.rect[cr[1]] < t.at - 6) continue;
    if (s.rect[ax[1]] <= t.range[0]) out[0] = Math.min(out[0], Math.max(0, t.range[0] - s.rect[ax[1]]));
    if (s.rect[ax[0]] >= t.range[1]) out[1] = Math.min(out[1], Math.max(0, s.rect[ax[0]] - t.range[1]));
  }
  return out;
}

// is a point [u, v, z] of a track, laid straight, inside one of the station's boxes? There the box has the walls
export const inBox = (spec, [u, v, z]) => spec.shells.some(s => z > s.floor - 1 && z < s.ceil && u > s.rect[0] + 1 && u < s.rect[2] - 1 && v > s.rect[1] + 1 && v < s.rect[3] - 1);

// the ground left between two tunnels that run side by side past a station's end, as wide as a platform or less: cut with them, not left as a hole in
// the paper. [track, the one beside it, from, to across, from, to along]
const BETWEEN = 45;
export const between = (spec, own, half) => [...own].sort((a, b) => a.at - b.at).flatMap((t, i, all) => {
  const o = all[i + 1]; if (!o || o.axis !== t.axis || Math.abs(o.rail - t.rail) > 1) return [];
  const c0 = t.at + half, c1 = o.at - half, [T, S] = [tunnelOf(spec, t), tunnelOf(spec, o)]; if (c1 - c0 < 0.5 || c1 - c0 > BETWEEN) return [];
  return [[Math.max(t.range[0] - T[0], o.range[0] - S[0]), Math.min(t.range[0], o.range[0])], [Math.max(t.range[1], o.range[1]), Math.min(t.range[1] + T[1], o.range[1] + S[1])]]
    .filter(([x0, x1]) => x1 - x0 > 1).map(([x0, x1]) => [t, o, c0, c1, x0, x1]);
});
