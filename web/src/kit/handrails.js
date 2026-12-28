// Handrails (library/typology.json, family `handrail`), each drawn from its type along any stair. `nodes` is the line
// of the nosings, [[s, z], ...] up the run; `foot(s)` the tread under it; `at(s, c, z)` a spec point `s` ft up the run and
// `c` ft across it; `out` (+1 or -1) the way across to the stair's own edge, `edge` ft off.
import { bar } from './geom.js';

const lerp = (nodes, s) => {
  for (let i = 1; i < nodes.length; i++) { const [a, za] = nodes[i - 1], [b, zb] = nodes[i]; if (s <= b + 1e-6) return b - a < 1e-6 ? zb : za + (zb - za) * (s - a) / (b - a); }
  return nodes.at(-1)[1];
};
const spread = (a, b, max) => { const n = Math.max(1, Math.ceil((b - a) / max - 1e-6)); return Array.from({ length: n + 1 }, (_, k) => a + (b - a) * k / n); };

const DRAW = {
  // one tube: on brackets from the wall beside it, or on posts
  tube({ h, r_in, post_max }, t, { nodes, at, foot, out, edge }) {
    const p = [], r = r_in / 12, a = nodes[0][0], b = nodes.at(-1)[0], up = s => lerp(nodes, s) + h;
    p.push(...along(nodes, at, 0, h, r, t.color));
    for (const s of spread(a, b, post_max)) p.push([t.fixed === 'wall' ? bar(at(s, 0, up(s)), at(s, out * edge, up(s) - 0.25), r * 0.7) : bar(at(s, 0, foot(s)), at(s, 0, up(s)), r * 0.8), t.color]);
    return p;
  },
  // two tubes side by side on one row of posts, joined by a bend at each end: a hand for each direction
  double({ h, r_in, gap_in, post_max }, t, { nodes, at, foot }) {
    const p = [], r = r_in / 12, g = gap_in / 24, a = nodes[0][0], b = nodes.at(-1)[0], up = s => lerp(nodes, s) + h;
    for (const c of [-g, g]) p.push(...along(nodes, at, c, h, r, t.color));
    for (const s of [a, b]) p.push([bar(at(s, -g, up(s)), at(s, g, up(s)), r), t.color]);
    for (const s of spread(a, b, post_max)) for (const c of [-g, g]) p.push([bar(at(s, c, foot(s)), at(s, c, up(s)), r * 0.8), t.color]);
    return p;
  },
  // an open steel screen of pickets up the side of a free-standing stair, with a tube to hold inside it
  picket({ h, r_in, screen_h, picket, post_max }, t, { nodes, at, foot, out }) {
    const p = [], a = nodes[0][0], b = nodes.at(-1)[0], z = s => lerp(nodes, s), low = 0.35;
    p.push(...along(nodes, at, 0, screen_h, 0.08, t.color), ...along(nodes, at, 0, low, 0.05, t.color));
    p.push(...along(nodes, at, -out * 0.22, h, r_in / 12, t.color_grip));
    for (const s of spread(a, b, post_max)) p.push([bar(at(s, 0, foot(s)), at(s, 0, z(s) + screen_h), 0.08, 4), t.color]);
    for (const s of spread(a, b, picket).slice(1, -1)) p.push([bar(at(s, 0, z(s) + low), at(s, 0, z(s) + screen_h), 0.03, 4), t.color]);
    return p;
  },
};
const along = (nodes, at, c, h, r, color) => nodes.slice(1).flatMap(([s, z], i) => { const [s0, z0] = nodes[i]; return s - s0 < 0.01 ? [] : [[bar(at(s0, c, z0 + h), at(s, c, z + h), r), color]]; });

export const handrail = (t, line) => DRAW[t.look](t.dims, t, line);
// where a stair `wid` ft wide has its rails: one `inset` ft in from each side, and as many between as leave no lane
// wider than `over` ft
export function railLines(wid, inset, over) {
  const lanes = Math.max(1, Math.ceil(wid / over - 1e-6));
  return [{ c: inset, out: -1 }, ...Array.from({ length: lanes - 1 }, (_, i) => ({ c: wid * (i + 1) / lanes, centre: true, out: 1 })), { c: wid - inset, out: 1 }];
}
