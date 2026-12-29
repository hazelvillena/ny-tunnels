// The next trains at a set of stops, soonest first, from the live board (live/feed.js). No DOM.
import { ROUTE_ALIAS } from '../data/routes.js';

export const minutes = (at, now) => (at <= now ? 'now' : `${Math.max(1, Math.round((at - now) / 60))} min`);

// -> [{ route, express, to, at }]; a train that calls at two of the stops is listed once, at the first. `names`: stop id -> name.
// Trains that end here are left out: nobody boards them
export function soonest(board, stops, names, now, n = 6) {
  const seen = new Set();
  return [...new Set(stops)].flatMap(s => ['N', 'S'].flatMap(d => board.get(s + d) || [])).filter(e => !e.end && e.dep > now).sort((a, b) => a.at - b.at)
    .filter(e => !seen.has(e.trip) && seen.add(e.trip)).slice(0, n)
    .map(e => ({ route: ROUTE_ALIAS[e.route] || e.route, express: /^.X$/.test(e.route), to: names.get(e.to.slice(0, -1)) || '', at: e.at }));
}
