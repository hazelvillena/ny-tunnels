// The cars in service and what runs where: library/cars.json, as the drawings and the Library use it. No three.js.
import LIB from '../../library/cars.json' with { type: 'json' };
import { ROUTE_ALIAS } from './data/routes.js';

export const DIV = { A: { w: 8.75, h: 11.9 }, B: { w: 10, h: 12.1 } };
export const CARS = Object.entries(LIB.classes).filter(([, c]) => !c.status).map(([id, c]) => ({ id, ...c }));
export const TRAIN_SOURCES = [...new Set(['wp-stock', ...CARS.flatMap(c => c.src)])];

// a route's key in the library: the three shuttles share a bullet, not a train (as pipeline/library.py car_key)
const SHUTTLE = { 9: 'GS', S: 'FS', H: 'H' };
export const routeKey = (route, stop = '') => (LIB.routes[route] ? route : route === 'S' ? SHUTTLE[stop[0]] || 'GS' : ROUTE_ALIAS[route] || route);
// the train a route usually runs: its class, how many cars, and that class's size and look; null for a line not in the library
export function consistOn(route, stop) {
  const r = LIB.routes[routeKey(route, stop)]; if (!r) return null;
  const { cls, cars, conf = 'source' } = r, { src, ...c } = LIB.classes[cls];
  return { ...c, cls, cars, conf, route: ROUTE_ALIAS[route] || route, src: [...new Set([...r.src, ...src])] };
}
