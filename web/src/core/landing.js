// What an address opens onto: a drawn station's own link opens it, #ride opens the ride, and everything else, a page
// that lies over the drawing (#library) or a name nobody knows included, lands on the city map.
export const landing = (hash, ids) => { const at = hash.replace(/^#/, ''); return at === 'station' || ids.includes(at) ? 'station' : at === 'ride' ? 'ride' : 'map'; };

// The first picture: `dots` ([right, up] in ft, in the picture's plane) fill `free` ([l, t, r, b] px of a w by h screen), with
// `pad` px round them for their lenses. { span: ft of view height, at: [right, up] of the middle of the screen }
export function opening(dots, { w, h, free: [l, t, r, b], pad, least = 16000 }) {
  const lo = i => Math.min(...dots.map(d => d[i])), hi = i => Math.max(...dots.map(d => d[i]));
  const ft = Math.max((hi(0) - lo(0)) / Math.max(60, r - l - 2 * pad), (hi(1) - lo(1)) / Math.max(60, b - t - 2 * pad), least / h);
  return { span: ft * h, at: [(lo(0) + hi(0)) / 2 - ((l + r) / 2 - w / 2) * ft, (lo(1) + hi(1)) / 2 + ((t + b) / 2 - h / 2) * ft] };
}
