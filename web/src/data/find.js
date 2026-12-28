// Finding a station by what people type: "42nd st", "union sq", "fulton 4", "barclays". No DOM.
const SAME = { street: 'st', saint: 'st', avenue: 'av', ave: 'av', square: 'sq', road: 'rd', boulevard: 'blvd', parkway: 'pkwy', place: 'pl', center: 'ctr', centre: 'ctr', heights: 'hts', junction: 'jct', east: 'e', west: 'w', and: '' };
export const words = t => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ']/g, '').replace(/(\d+)(st|nd|rd|th)\b/g, '$1').split(/[^a-z0-9]+/).map(w => SAME[w] ?? w).filter(Boolean);
const BORO = { M: 'Manhattan', Bk: 'Brooklyn', Q: 'Queens', Bx: 'Bronx', SI: 'Staten Island' };

// drawn stations counted and named as riders do: the stations of a transfer complex are one place
export const placesOf = complexes => [...new Map(complexes.map(c => [c.hub?.id || c.id, { ...c, short: c.hub?.name || c.short }])).values()];

// one entry per station complex: its names, every route that stops there, and where it is
export function stationIndex(data, mapped = {}, drawn = []) {
  const by = new Map();
  for (const s of data.stations) { if (!by.has(s.complex)) by.set(s.complex, []); by.get(s.complex).push(s); }
  return [...by.values()].map(stops => {
    const id = stops.map(s => mapped[s.id]).find(Boolean) || null, own = drawn.find(c => c.id === id);
    const names = [...new Set([...(own ? [own.hub?.name || own.short || own.name] : []), ...stops.map(s => s.name)])];
    const routes = [...new Set(stops.flatMap(s => s.routes))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
    return { id, name: names[0], also: names.slice(1), routes, boro: BORO[stops[0].boro] || stops[0].boro, stops,
      x: stops.reduce((a, s) => a + s.x, 0) / stops.length, y: stops.reduce((a, s) => a + s.y, 0) / stops.length,
      keys: [...names, own?.name || ''].map(words).filter(k => k.length), lines: routes.map(r => r.toLowerCase()) };
  });
}

// every typed word starts a word of the name, or is a route that stops there; best first
export function findStations(index, query, limit = 8) {
  const q = words(query); if (!q.length) return [];
  const score = e => {
    let best = 0;
    for (const k of e.keys) {
      let s = 0, ok = true;
      for (const [i, w] of q.entries()) {
        const at = k.findIndex(x => x === w), pre = at < 0 ? k.findIndex(x => x.startsWith(w)) : at;
        if (pre >= 0) s += (at >= 0 ? 6 : 4) + (pre === i ? 3 : 0);
        else if (e.lines.includes(w)) s += 5;
        else { ok = false; break; }
      }
      if (ok) best = Math.max(best, s - 0.2 * Math.abs(k.length - q.length));
    }
    return best && best + Math.min(2, e.routes.length * 0.25) + (e.id ? 1.5 : 0); // among equals, the drawn one
  };
  return index.map(e => ({ e, s: score(e) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s || a.e.name.localeCompare(b.e.name, 'en', { numeric: true })).slice(0, limit).map(x => x.e);
}
