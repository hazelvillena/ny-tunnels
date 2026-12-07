// Where fittings go in a room, as plain data (no meshes), so placement can be tested. Order matters: the column grid
// is structure with a sourced spacing, so it goes first; everything estimated (fare arrays, bins, people) is placed
// in the bays between columns and clear of stair openings, never through something else.

// footprints are [u0, v0, u1, v1] in ft
export const overlap = (a, b, m = 0) => a[0] < b[2] + m && b[0] < a[2] + m && a[1] < b[3] + m && b[1] < a[3] + m;
const rectAt = (u, v, r) => [u - r, v - r, u + r, v + r];

// platform columns: a row `back` ft in from each edge, one every `pitch` ft along the platform, none in an opening
export function columnGrid(r, pitch) {
  const [u0, v0, u1, v1] = r.rect, along = v1 - v0 > u1 - u0;
  const back = Math.min(4.5, (along ? u1 - u0 : v1 - v0) / 2 - 0.5);
  const a0 = along ? v0 : u0, a1 = along ? v1 : u1, pts = [];
  for (const e of r.edge || []) {
    const c = { u0: u0 + back, u1: u1 - back, v0: v0 + back, v1: v1 - back }[e];
    for (let s = a0 + pitch / 2; s < a1; s += pitch) {
      const [cu, cv] = along ? [c, s] : [s, c];
      if (!r.holes.some(h => overlap(rectAt(cu, cv, 0), h, 1))) pts.push([cu, cv]);
    }
  }
  // bay centres lie halfway between column lines
  const bay = s => a0 + Math.round((s - a0) / pitch) * pitch;
  return { along, back, pitch, a0, a1, pts, bay };
}

// a fare array line `at` that crosses the platform moves to the nearest bay centre, so no column stands in it;
// its position is estimated (the record has counts, never positions), the columns are not
export function fareInBay(fc, grid) {
  const crosses = grid && (fc.axis === 'u') === grid.along;
  return crosses ? { ...fc, at: grid.bay(fc.at), moved: grid.bay(fc.at) !== fc.at } : fc;
}

// estimated fittings at bay centres every `pitch` ft, starting `first` ft in, skipping openings and fare lines
export function inBays(grid, mid, pitch, first, keep) {
  const out = [];
  for (let s = grid.a0 + first; s < grid.a1 - first / 2; s += pitch) {
    const b = grid.bay(s), [u, v] = grid.along ? [mid, b] : [b, mid];
    if (!keep.some(k => overlap(rectAt(u, v, 0), k, 2))) out.push([u, v]);
  }
  return out;
}

// the nearest offset along `axis` ('u' | 'v') that moves footprint `fp` clear of everything in `keep` (0 if clear),
// within `max` ft; null if there is none
export function clearShift(fp, keep, axis, max = 30, step = 0.5) {
  const at = d => axis === 'u' ? [fp[0] + d, fp[1], fp[2] + d, fp[3]] : [fp[0], fp[1] + d, fp[2], fp[3] + d];
  for (let k = 0; k * step <= max; k++) for (const d of k ? [k * step, -k * step] : [0]) if (!keep.some(o => overlap(at(d), o))) return d;
  return null;
}
