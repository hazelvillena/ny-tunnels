// A station's ways out, in words: what the MTA record calls each one, the street it is on and which way, and how far, it
// lies from the middle of the ways out. No three.js.
const KIND = [[/elevator/i, 'Elevator'], [/escalator/i, 'Escalator'], [/ramp/i, 'Ramp'], [/station house/i, 'Station house'], [/passage/i, 'Passage from a building'], [/easement/i, 'Door in a building'], [/stair/i, 'Stair']];
const WAY = ['North', 'Northeast', 'East', 'Southeast', 'South', 'Southwest', 'West', 'Northwest'];
const ON = 60; // ft: an exit this close to a street's edge is on that street

export function exitsOf(spec) {
  const E = spec.entrances || []; if (!E.length) return [];
  const mid = k => E.reduce((a, e) => a + e[k], 0) / E.length, u0 = mid('u'), v0 = mid('v'), turn = spec.frame?.bearing_deg || 0;
  const off = (s, e) => Math.hypot(Math.max(s.rect[0] - e.u, 0, e.u - s.rect[2]), Math.max(s.rect[1] - e.v, 0, e.v - s.rect[3]));
  return E.map(e => {
    const on = (spec.streets || []).map(s => ({ n: s.name, d: off(s, e) })).filter(s => s.d <= ON).sort((a, b) => a.d - b.d).slice(0, 2).map(s => s.n);
    // v runs at the frame's bearing, u a quarter turn clockwise of it
    const du = e.u - u0, dv = e.v - v0, deg = (Math.atan2(du, dv) * 180 / Math.PI + turn + 720) % 360;
    return { e, kind: (KIND.find(([re]) => re.test(e.type)) || [0, e.type])[1], street: on.join(' and '), way: Math.hypot(du, dv) < 40 ? 'Middle' : `${WAY[Math.round(deg / 45) % 8]}, ${Math.round(Math.hypot(du, dv) / 10) * 10} ft` };
  }).sort((a, b) => !a.street - !b.street || a.street.localeCompare(b.street) || a.way.localeCompare(b.way));
}
