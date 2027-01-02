// What a composed illustration (tools/frame.mjs `piece`) is measured against, once everybody is in place. Each check is a
// rule a picture broke once; test/picture.test.js plants each fault. Runs inside the page, so it stands on its own.
export function pictureFaults({ rooms, people, piece, cars = [], lifts = [], flights = [], reach = null, left = [], bare = [], open = [], astray = [], sliced = [], loose = [], cut = null, ink, shapes = [], pits = [] }) {
  const out = [], in4 = ([a, b, c, d], u, v, m = 0) => u > a + m && u < c - m && v > b + m && v < d - m, met = new Map();
  for (const { id, u, v, z, seated, stays, moving, flight, outside } of people) {
    const at = `${id} at ${Math.round(u)}, ${Math.round(v)}`, r = rooms.find(r => !r.ramp && Math.abs(r.z - z) < 0.5 && in4(r.rect, u, v));
    if (outside) { if (pits.some(([x, y]) => Math.hypot(u - x, v - y) < 2.8)) out.push([at, "in a tree's pit"]); continue; } // the street is not cut
    if (!in4(piece, u, v, 1.4)) out.push([at, 'sliced by the cut']);
    if (!r) { if (!flight) out.push([at, 'off every floor']); continue; }
    const key = `${id} ${r.id}`; if (met.has(key)) out.push([at, 'on one floor twice']); met.set(key, 1);
    if (r.kind === 'platform' && !stays && !moving) for (const e of r.edge || []) { const k = e[0] === 'u' ? 0 : 1, line = r.rect[k + (e[1] === '1' ? 2 : 0)]; if (Math.abs([u, v][k] - line) < 3.9) out.push([at, 'over the yellow edge']); }
    if (!seated && !stays) for (const f of r.fare || []) { if (f.line) continue; let a = f.from; const [x, y] = f.axis === 'u' ? [u, v] : [v, u];
      for (const [kind, n] of f.devices) { if (!/turnstile/.test(kind) && Math.abs(y - f.at) < 14 && x > a - 6 && x < a + n * 3 + 6) out.push([at, 'in the way to the wide gate']); a += n * 3; } }
  }
  // somebody waits for the train: on the platform, not only in the hall over it
  if (people.length && !people.some(({ u, v, z }) => rooms.some(r => r.kind === 'platform' && Math.abs(r.z - z) < 0.5 && in4(r.rect, u, v)))) out.push(['the platform', 'with nobody on it']);
  if (pits.length && !people.some(p => p.outside)) out.push(['the street', 'with nobody on it']);
  // `cars` [{ id, a, b, edge }]: the cut on the eye's side of each, which shows a car whole or not at all (give or take a joint)
  for (const { id, a, b, edge } of cars) if (edge - a >= 14 && b - edge >= 14) out.push([id, 'a train cut open']);
  // nor a slice of one, at that cut or at the back (`back`: the one on the far side)
  for (const { id, a, b, back, edge } of cars) for (const shown of edge > back ? [b - back, edge - a] : [back - a, b - edge]) if (shown > 0 && shown < 14) out.push([id, 'a slice of a car', `${a.toFixed(1)} to ${b.toFixed(1)}, cut ${back} to ${edge}`]);
  // nor one shaved along its side by the cut (`side` [lo, hi] ft across the track, `cut` [lo, hi])
  for (const { id, side, cut } of cars) if (side && cut.some(c => c > side[0] - 0.2 && c < side[1] + 0.2)) out.push([id, 'a train shaved along its side']);
  // a row of gates the cut goes through shows its wide gate: whoever cannot use a turnstile goes that way
  for (const r of rooms) for (const f of r.fare || []) if (!f.line && f.devices.length) { const k = f.axis === 'u' ? 0 : 1, all = f.devices.reduce((n, d) => n + d[1], 0); let a = f.from; if (f.at < piece[1 - k] || f.at > piece[3 - k] || a > piece[k + 2] || a + all * 3 < piece[k]) continue;
    if (!f.devices.some(([id, n]) => { const at = a + 1; a += n * 3; return !/turnstile/.test(id) && at > piece[k] && at + 2 < piece[k + 2]; })) out.push([r.id, 'a row of gates with no wide gate in sight']); }
  // `lifts` [{ id, ground }]: an elevator that comes up to the street stands on a sidewalk
  for (const { id, ground } of lifts) if (!ground) out.push([id, 'an elevator with no sidewalk']);
  // (`step` [u0, v0, u1, v1]): and nobody on that sidewalk is before its doors
  for (const { step } of lifts) for (const { id, u, v, outside } of people) if (step && outside && in4(step, u, v)) out.push([id, "before an elevator's doors on the street"]);
  // `reach` [z]: the floors the picture's elevators reach from the street; a rider in a wheelchair is on no other
  if (reach) for (const { id, z, seated } of people) if (seated && !reach.some(x => Math.abs(x - z) < 1)) out.push([id, 'in a wheelchair where no elevator goes']);
  // `flights` [{ id, rail }]: a stair to the street has its handrails
  for (const { id, rail } of flights) if (!rail) out.push([id, 'a street stair with no handrail']);
  // a stair down from the platform is shown whole or not at all
  const floors = rooms.filter(r => r.kind === 'platform' && [0, 1].every(k => r.rect[k] < piece[k + 2] && r.rect[k + 2] > piece[k]));
  for (const { id, rect, ramp } of rooms) if (ramp && floors.some(f => Math.abs(Math.max(ramp.z0, ramp.z1) - f.z) < 1)) for (const k of [0, 1]) if ([piece[k], piece[k + 2]].some(at => at > rect[k] + 1 && at < rect[k + 2] - 1) && rect[1 - k] < piece[3 - k] && rect[3 - k] > piece[1 - k]) out.push([id, 'a stair cut in half']);
  // a street stair is shown to its top: the cut takes none of it (one left out, or beside the picture, is no matter)
  for (const { id, rect, ramp } of rooms) if (ramp && Math.max(ramp.z0, ramp.z1) === 0) { const k = ramp.axis === 'u' ? 0 : 1, top = rect[ramp.z0 === 0 ? k : k + 2], mid = (rect[1 - k] + rect[3 - k]) / 2;
    if (mid > piece[1 - k] && mid < piece[3 - k] && rect[k] < piece[k + 2] && rect[k + 2] > piece[k] && (top < piece[k] || top > piece[k + 2])) out.push([id, 'a street stair with its top cut off']); }
  // `sliced` [id]: the cut passes between two turnstiles, not through one
  for (const id of sliced) out.push([id, 'a turnstile cut open']);
  // `astray` [id]: what holds up a roof over a way in stands on the sidewalk
  for (const id of astray) out.push([id, 'standing off the sidewalk']);
  // `cut`: the height the drawing is cut at, where it shows the street: over the heads on the sidewalk, or they and the way in are gone
  if (cut !== null && cut < 8) out.push(['the street', 'cut off at the sidewalk']);
  // `loose` [id]: a floor's face with no floor in the picture is a stray line beside it
  for (const id of loose) out.push([id, 'a face with no floor behind it']);
  // `bare` [id]: a floor's edge toward the eye has its face, wherever the cut falls
  for (const id of bare) out.push([id, 'a floor edge with no face']);
  // `open` [id]: the wall closes over a way in that is left out
  for (const id of open) out.push([id, 'a doorway with no stair behind it']);
  // nor is one left out (`left`) of a floor that shows its opening
  for (const { id, rect, ramp } of left) if (rooms.some(r => !r.ramp && r.kind !== 'street' && Math.abs(r.z - Math.max(ramp.z0, ramp.z1)) < 1 && [0, 1].every(k => r.rect[k] < rect[k + 2] && r.rect[k + 2] > rect[k])) && [0, 1].every(k => piece[k] < rect[k + 2] - 1 && piece[k + 2] > rect[k] + 1)) out.push([id, 'a stair left out of its opening']);
  // `ink` [x0, y0, x1, y1], shares of the frame: the drawing fills it, in the middle of it; a stray line far off shows here too
  if (ink) { const [a, b, c, d] = ink, full = Math.max(c - a, d - b); if (full < 0.88 || full > 0.97) out.push(['the frame', `filled ${Math.round(full * 100)}%`]); if (Math.max(Math.abs(a + c - 1), Math.abs(b + d - 1)) > 0.06) out.push(['the frame', 'off its middle']); }
  // `shapes` [[dots, x, y]]: a picture is one drawing, with nothing left floating beside it
  for (const [n, x, y] of [...shapes].sort((a, b) => b[0] - a[0]).slice(1)) out.push([`${n} dots at ${x.toFixed(2)},${y.toFixed(2)}`, 'apart from the rest']);
  return out;
}
