import { own, runOf } from '../core/shape.js';
import { typeOf } from './types.js';
// NYC subway stair: 7 in risers and 11 in treads ("Rapid Transit Station Design", 1920), flights of at most
// 14 risers with landings at least 5 ft long (NYC Zoning Resolution 37-41). If the drawn run is shorter than
// that needs, treads and landings shrink to fit and the stair says so. Escalators stay a smooth incline.
export const RISE = 7 / 12, TREAD = 11 / 12, MAX_RISERS = 14, LANDING = 5;
export function stairPlan(drop, len) {
  const risers = Math.max(1, Math.round(Math.abs(drop) / RISE)), flights = Math.ceil(risers / MAX_RISERS);
  const need = risers * TREAD + (flights - 1) * LANDING, k = Math.min(1, len / need);
  const per = Math.ceil(risers / flights), steps = [];
  let at = (len - need * k) / 2, done = 0; // centre the stair in its run
  for (let f = 0; f < flights; f++) {
    const n = Math.min(per, risers - done);
    for (let i = 0; i < n; i++) { steps.push({ a: at, b: at + TREAD * k, k: done + i + 1 }); at += TREAD * k; }
    done += n;
    if (f < flights - 1) { steps.push({ a: at, b: at + LANDING * k, k: done, landing: true }); at += LANDING * k; }
  }
  return { risers, flights, steps, fit: k, length: need };
}
// how far up a stair of `rise` ft the tread at `s` stands, for a run of `len` ft measured from its low end
export function treadAt(plan, rise, s, len) {
  if (s >= len - 0.01) return rise;
  let k = 0; for (const st of plan.steps) if (s >= st.a - 1e-6) k = st.k;
  return k * rise / plan.risers;
}
// how far along that run, 0 to 1, a level cut `h` ft over its foot leaves treads standing
export const cutShort = (plan, rise, len, h) => { if (h < 0) return 0; const over = plan.steps.find(st => st.k * rise / plan.risers > h + 1e-6); return over ? Math.max(0, over.a / len) : rise > h + 1e-6 ? plan.steps.at(-1).b / len : 1; };
// where a foot stands on a ramp room at (u, v): on the drawn tread, or on an escalator's incline between its flat ends
export function footZ(r, u, v, flat = 0) {
  const { axis, z0, z1 } = r.ramp, run = runOf(r), [a, b] = axis === 'u' ? [run[0], run[2]] : [run[1], run[3]], len = b - a;
  [u, v] = own(r, u, v);
  const x = Math.min(len, Math.max(0, (axis === 'u' ? u : v) - a)), s = z1 > z0 ? x : len - x, low = Math.min(z0, z1), rise = Math.abs(z1 - z0);
  if (r.kind === 'ramp') return low + rise * s / len;
  if (r.kind !== 'escalator') return low + treadAt(stairPlan(rise, len), rise, s, len);
  const f = Math.min(flat, len * 0.2);
  return low + rise * Math.min(1, Math.max(0, (s - f) / (len - 2 * f)));
}
// headroom kept over a tread: what stands higher than this over a stair is left whole
export const STAIR_HEAD = 7.5;
// the part of a stair's floor plan, from its high end, where it or the headroom over it comes up to z
export function reaches(r, z) {
  const { axis, z0, z1 } = r.ramp, k = axis === 'u' ? 0 : 1, high = Math.max(z0, z1), to = Math.min(1, (high + STAIR_HEAD - z) / (Math.abs(z1 - z0) || 1)), at = [...r.rect];
  if (to <= 0) return null; if (r.turn || to === 1) return at;
  const cut = (at[k + 2] - at[k]) * (1 - to); if (z1 > z0) at[k] += cut; else at[k + 2] -= cut; return at;
}
// the handrail types a stair type names, up its sides and down its middle
export const railsOf = (spec, t) => Object.fromEntries(Object.entries(t.rails).map(([k, id]) => [k, typeOf(spec, 'handrail', id)]));
