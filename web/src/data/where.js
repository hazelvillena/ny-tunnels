// Latitude and longitude to the city's own frame (ft east and north), and back out to the nearest station. No DOM.
// The scale comes from the stations themselves, which carry both, so it can't drift from the pipeline's.
export function projector(data) {
  const { lat0, lon0 } = data.frame, far = k => data.stations.reduce((a, s) => (Math.abs(s[k]) > Math.abs(a[k]) ? s : a));
  const e = far('x'), n = far('y'), kx = e.x / (e.lon - lon0), ky = n.y / (n.lat - lat0);
  return (lat, lon) => [(lon - lon0) * kx, (lat - lat0) * ky];
}
// the nearest stop, and the complex it belongs to (an entry of data/find.js stationIndex)
export function nearest(index, x, y) {
  let best = null;
  for (const e of index) for (const s of e.stops) { const d = Math.hypot(s.x - x, s.y - y); if (!best || d < best.d) best = { d, e, s }; }
  return best;
}
export const far = ft => (ft < 1000 ? `${Math.max(10, Math.round(ft / 10) * 10)} ft` : ft < 52800 ? `${(ft / 5280).toFixed(1)} mi` : `${Math.round(ft / 5280).toLocaleString('en-US')} mi`);
