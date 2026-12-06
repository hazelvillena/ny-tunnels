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
