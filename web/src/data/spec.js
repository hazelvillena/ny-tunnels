// Station spec checks shared by the loader and tests (ADR 0004).
import { areaOf, inRect, inside, runOf, turnedOut } from '../core/shape.js';
import { bent } from '../core/bend.js';
const STEP = 6; // ft: from a stair's foot to where a walk starts
const HALL = 10, LOW = 6, FLOOR = 1.5; // ft: a hall's headroom where the data gives none, the least one can have, a floor's thickness
const CLASSES = new Set(['sourced', 'derived', 'estimated', 'artistic']);
export function validateSpec(spec) {
  const errs = [];
  const ids = new Set();
  for (const r of spec.rooms || []) {
    if (ids.has(r.id)) errs.push(`duplicate room ${r.id}`);
    ids.add(r.id);
    if (!Array.isArray(r.rect) || r.rect.length !== 4 || !(r.rect[0] < r.rect[2] && r.rect[1] < r.rect[3])) errs.push(`room ${r.id} has a bad rect`);
    if (r.z === undefined && !r.ramp) errs.push(`room ${r.id} needs z or ramp`);
    if (!r.src || !CLASSES.has(r.src.class)) errs.push(`room ${r.id} has no provenance`);
  }
  for (const e of spec.entrances || []) if (e.room && !ids.has(e.room)) errs.push(`entrance ${e.id} points at missing room ${e.room}`);
  for (const t of spec.tracks || []) if (!spec.lines?.[t.line]) errs.push(`track ${t.id} has unknown line ${t.line}`);
  for (const s of spec.shells || []) if (!s.src || !CLASSES.has(s.src.class)) errs.push(`shell ${s.id} has no provenance`);
  return errs;
}

const EDGE = 0.5; // ft: past a platform's edge, short of its trains
// Fill what a sparse spec leaves out, so a station with only GTFS and entrances still loads, and derive the view
// defaults (start, overview, section cuts, depth range) from the data. A layout's `view` block overrides any of them.
export function normalizeSpec(spec) {
  const s = { streets: [], entrances: [], equipment: [], tracks: [], shells: [], rooms: [], lines: {}, view: {}, ...spec };
  // a hall or a box ends under the floor of what is built over it
  const meets = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3], floors = [...s.shells.map(x => [x.rect, x.floor]), ...s.rooms.filter(r => !r.ramp && r.kind !== 'street' && !r.poly).map(r => [r.rect, r.z])];
  const under = (rect, z, top) => floors.reduce((t, [over, f]) => (f > z + LOW && meets(rect, over) ? Math.min(t, f - FLOOR) : t), top);
  s.shells = s.shells.map(x => (x.roof?.kind === 'vault' ? x : { ...x, ceil: under(x.rect, x.floor, x.ceil) })); // (a vault goes over the bridges inside it)
  s.rooms = s.rooms.map(r => (r.ramp || r.kind === 'street' || r.kind === 'platform' ? r : { ...r, ceil: under(r.rect, r.z, r.z + (r.ceil || HALL)) - r.z }));
  const ext = [Infinity, Infinity, -Infinity, -Infinity], grow = ([a, b, c, d]) => { ext[0] = Math.min(ext[0], a); ext[1] = Math.min(ext[1], b); ext[2] = Math.max(ext[2], c); ext[3] = Math.max(ext[3], d); };
  for (const r of s.rooms) if (r.kind !== 'street' && !r.mate) grow(r.rect);
  for (const sh of s.shells) grow(sh.rect);
  for (const e of s.entrances) grow([e.u, e.v, e.u, e.v]);
  if (!isFinite(ext[0])) ext.splice(0, 4, -100, -100, 100, 100);
  const zs = [0];
  for (const r of s.rooms) if (!r.mate) zs.push(...(r.ramp ? [r.ramp.z0, r.ramp.z1] : [r.z]));
  for (const sh of s.shells) zs.push(sh.floor, sh.ceil);
  const zRange = [Math.min(...zs), Math.max(...zs)];
  if (!s.rooms.some(r => r.kind === 'street'))
    s.rooms = [{ id: 'street', name: 'Street level', kind: 'street', rect: [ext[0] - 60, ext[1] - 60, ext[2] + 60, ext[3] + 60], z: 0, src: { class: 'derived', refs: [] } }, ...s.rooms];
  const street = s.rooms.find(r => r.kind === 'street');
  // door: on the pavement at the top of the first street stair, else the middle of the street room
  const st = s.rooms.find(r => r.ramp && r.entrance !== undefined && Math.max(r.ramp.z0, r.ramp.z1) >= 0);
  let door = { u: (street.rect[0] + street.rect[2]) / 2, v: (street.rect[1] + street.rect[3]) / 2, room: 'street' }, start = door;
  if (st) {
    const hi = st.ramp.z1 > st.ramp.z0, [u0, v0, u1, v1] = runOf(st), [u, v] = turnedOut(st, ...(st.ramp.axis === 'u' ? [hi ? u1 + 3 : u0 - 3, (v0 + v1) / 2] : [(u0 + u1) / 2, hi ? v1 + 3 : v0 - 3]));
    start = door = { u, v, room: 'street' };
    // a walk starts past the turn of the first stair that lands in a room of the station: the pavement has nothing on it yet
    for (const q of s.rooms.filter(r => r.ramp && r.entrance !== undefined)) {
      const { axis, z0, z1 } = q.ramp, far = Math.abs(z1) > Math.abs(z0), [a, b, c, d] = runOf(q), z = far ? z1 : z0, at = turnedOut(q, ...(axis === 'u' ? [far ? c + STEP : a - STEP, (b + d) / 2] : [(a + c) / 2, far ? d + STEP : b - STEP]));
      const hall = s.rooms.find(r => !r.ramp && !r.mate && r.kind !== 'street' && Math.abs(r.z - z) < 1 && inside(r, ...at));
      if (hall) { start = { u: at[0], v: at[1], room: hall.id }; break; }
    }
  }
  if (start.room === 'street') { // no such stair: in the widest hall it has, clear of what opens through its floor
    const hall = s.rooms.filter(r => !r.ramp && !r.mate && !['street', 'platform'].includes(r.kind)).sort((a, b) => areaOf(b) - areaOf(a))[0], shut = (u, v) => s.rooms.some(r => r.ramp && inRect(r.rect, u, v, STEP / 2));
    const [a, b, c, d] = hall?.rect || [], at = hall && [0.5, 0.3, 0.7, 0.15, 0.85].flatMap(i => [0.5, 0.25, 0.75].map(j => [a + (c - a) * i, b + (d - b) * j])).find(p => inside(hall, ...p) && !shut(...p));
    if (at) start = { u: at[0], v: at[1], room: hall.id };
  }
  // section cuts: every street that crosses a station box, cut down its middle, longest first
  let sections = s.streets.filter(t => s.shells.some(sh => meets(t.rect, sh.rect))).map(t => {
    const [u0, v0, u1, v1] = t.rect, along = u1 - u0 > v1 - v0;
    return { name: t.name, axis: along ? 'v' : 'u', at: Math.round(along ? (v0 + v1) / 2 : (u0 + u1) / 2), len: Math.max(u1 - u0, v1 - v0) };
  }).sort((a, b) => b.len - a.len).slice(0, 4).map(({ len, ...c }) => c);
  if (!sections.length) {
    const len = r => Math.max(r.rect[2] - r.rect[0], r.rect[3] - r.rect[1]), plats = s.rooms.filter(r => r.kind === 'platform' && !r.mate);
    const longest = plats.sort((a, b) => len(b) - len(a))[0], lAlong = longest && longest.rect[2] - longest.rect[0] > longest.rect[3] - longest.rect[1];
    // of the platforms that long, the rearmost one for the viewer (who looks toward +v, or -u), so its tracks are in front
    const back = q => (lAlong ? -(q.rect[1] + q.rect[3]) : q.rect[0] + q.rect[2]);
    const p = plats.filter(q => len(q) > 0.9 * len(longest)).sort((a, b) => back(b) - back(a))[0];
    const r = p?.rect || ext, along = r[2] - r[0] > r[3] - r[1], axis = along ? 'v' : 'u';
    // with no street to cut down: along the longest platform, and across the line at its middle. Where its tracks all
    // lie behind the viewer, the cut goes down the platform's edge: the whole platform and its wall, and no train before them
    let at = Math.round(along ? (r[1] + r[3]) / 2 : (r[0] + r[2]) / 2);
    const ahead = s.tracks.some(t => t.line === p?.line && t.axis !== axis && (along ? t.at > at : t.at < at));
    if (p && !ahead) at = along ? r[1] - EDGE : r[2] + EDGE;
    sections = [{ name: 'Along the line', axis, at },
      { name: 'Across the line', axis: along ? 'u' : 'v', at: Math.round(along ? (r[0] + r[2]) / 2 : (r[1] + r[3]) / 2) }];
  }
  for (const h of s.hills || []) sections.push({ name: 'Through the hill', axis: 'v', at: Math.round(h.from[1]) });
  // a cut is a flat plane: it goes where the curve has carried the box's middle, and is looked at there, not midway along a shared hall
  let section_focus;
  if (s.shells.length && (s.frame?.bend || s.rooms.some(r => r.shared))) {
    const sp = s.frame?.bend, long = s.shells.reduce((a, b) => (b.rect[3] - b.rect[1] > a.rect[3] - a.rect[1] ? b : a)).rect, mu = (long[0] + long[2]) / 2, mv = (long[1] + long[3]) / 2;
    const [U, V] = bent(sp, mu, mv);
    section_focus = { u: V, v: U };
    sections = sections.map(c => ({ ...c, at: Math.round(c.axis === 'u' ? bent(sp, c.at, mv)[0] : bent(sp, mu, c.at)[1]) }));
  }
  const span = Math.max(300, Math.max(ext[2] - ext[0], ext[3] - ext[1]) * 1.1);
  const derived = {
    start, door, sections, section_focus, zRange,
    overview: { u: (ext[0] + ext[2]) / 2, v: (ext[1] + ext[3]) / 2, z: (zRange[0] + zRange[1]) / 2, span }, // halfway from the street to the far level
    // section: the street-to-deepest range fills about two thirds of the screen height
    spans: { axon: span * 1.5, plan: span * 2, section: Math.round((zRange[1] - zRange[0]) * 1.5), walk: 130 },
  };
  s.view = { ...derived, ...s.view, spans: { ...derived.spans, ...s.view?.spans }, zRange };
  s.bounds = ext;
  return s;
}
