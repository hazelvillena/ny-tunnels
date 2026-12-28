// Live trains: MTA subway GTFS-realtime, read straight from the browser.
// The MTA feeds need no API key and send `Access-Control-Allow-Origin: *` (checked Dec 2026), so there is no
// secret to hide and no proxy to run. If that ever changes, point LIVE.base at a proxy with the same paths.
// When the feed can't be reached (offline, blocked, sandboxed preview), trains fall back to the simulation.
import { decodeFeed } from './gtfsrt.js';

export const LIVE = {
  base: 'https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/',
  every: 30, // seconds between polls; the MTA updates about every 30 s
  dwell: 30, // the feed gives one time per stop (arrival = departure): a train stands this long around it
  wait: 12, // seconds a poll may take before it counts as failed
  stale: 180, // seconds without a good poll before the trains go back to the simulation
};
// route -> feed (https://api.mta.info/#/subwayRealTimeFeeds)
const FEED = { 1: 'gtfs', 2: 'gtfs', 3: 'gtfs', 4: 'gtfs', 5: 'gtfs', 6: 'gtfs', 7: 'gtfs', S: 'gtfs', GS: 'gtfs',
  A: 'gtfs-ace', C: 'gtfs-ace', E: 'gtfs-ace', H: 'gtfs-ace', FS: 'gtfs-ace', SR: 'gtfs-ace',
  B: 'gtfs-bdfm', D: 'gtfs-bdfm', F: 'gtfs-bdfm', M: 'gtfs-bdfm', G: 'gtfs-g', J: 'gtfs-jz', Z: 'gtfs-jz',
  L: 'gtfs-l', N: 'gtfs-nqrw', Q: 'gtfs-nqrw', R: 'gtfs-nqrw', W: 'gtfs-nqrw', SI: 'gtfs-si' };
export const feedsFor = routes => [...new Set(routes.map(r => FEED[r]).filter(Boolean))];

// Which GTFS direction a drawn track serves. Tracks along v (Broadway, Nassau, Church...) run north with +v;
// tracks along u (Fulton St, Park Pl) run toward Brooklyn, MTA "S", with +u.
export const dirOf = t => (t.axis === 'v') === (t.dir > 0) ? 'N' : 'S';

const hash = s => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

// stop+dir -> arrivals, from decoded feeds. Keeps what's from a minute ago to two hours out.
export function boardFrom(feeds, stops, now) {
  const want = new Set(stops), board = new Map();
  for (const f of feeds) for (const t of f.trips) {
    const last = t.stops.at(-1)?.stop;
    for (const s of t.stops) {
      if (!want.has(s.stop.slice(0, -1))) continue;
      const at = s.arr ?? s.dep;
      if (!at || at < now - 60 - LIVE.dwell || at > now + 7200) continue;
      const k = s.stop; if (!board.has(k)) board.set(k, []);
      board.get(k).push({ trip: t.trip, route: t.route, at, dep: Math.max(s.dep ?? at, at + LIVE.dwell), to: last, end: last === s.stop });
    }
  }
  for (const l of board.values()) l.sort((a, b) => a.at - b.at);
  // a train that ends its trip here turns: it stands until the next trip leaves the stop the other way
  // (up to 15 minutes), then runs out as that trip
  for (const [k, l] of board) for (const e of l) if (e.end) {
    const back = (board.get(k.slice(0, -1) + (k.endsWith('N') ? 'S' : 'N')) || []).find(x => !x.end && x.at >= e.at + 60 && x.at <= e.at + 900);
    e.dep = back ? back.at : e.at + 300; if (back) e.next = back;
  }
  return board;
}

// Polls the feeds the complex needs while the page is visible. status: 'connecting' | 'live' | 'sim'.
export function createLive(stops, routes, { fetchFn = (...a) => fetch(...a), onChange = () => {} } = {}) {
  const feeds = feedsFor(routes), cache = new Map();
  const live = { board: new Map(), status: 'connecting', updated: 0, error: '' };
  let timer = 0, stopped = false;
  const set = (status, error = '') => { const ch = status !== live.status; live.status = status; live.error = error; if (ch) onChange(live); };
  async function poll() {
    if (stopped) return;
    if (typeof document !== 'undefined' && document.hidden) { timer = setTimeout(poll, 5000); return; }
    const got = await Promise.allSettled(feeds.map(async f => {
      const r = await fetchFn(LIVE.base + encodeURIComponent('nyct/' + f), { cache: 'no-store', signal: AbortSignal.timeout(LIVE.wait * 1000) });
      if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`);
      cache.set(f, decodeFeed(new Uint8Array(await r.arrayBuffer())));
    }));
    const now = Date.now() / 1000, bad = got.filter(g => g.status === 'rejected');
    if (bad.length < feeds.length) { live.board = boardFrom([...cache.values()], stops, now); live.updated = now; }
    if (bad.length && bad.length === feeds.length && now - live.updated > LIVE.stale) set('sim', String(bad[0].reason?.message || bad[0].reason));
    else if (live.updated) set('live', bad.length ? `${bad.length} of ${feeds.length} feeds failed` : '');
    timer = setTimeout(poll, LIVE.every * 1000);
  }
  live.start = () => { poll(); return live; };
  live.stop = () => { stopped = true; clearTimeout(timer); };
  live.feeds = () => [...cache.values()]; // whole, for the Ride (live/where.js)
  live.active = () => live.status === 'live' && Date.now() / 1000 - live.updated < LIVE.stale;
  // the arrivals one drawn track shows. Tracks that share a stop and direction (a terminal's two tracks) split
  // the trips by trip id, so a train never jumps track when the board changes. A terminal track takes the
  // trips that end there, from either direction.
  live.forTrack = ({ stop, dir, slot = 0, of = 1 }) => {
    const l = dir ? live.board.get(stop + dir) || [] : [...(live.board.get(stop + 'N') || []), ...(live.board.get(stop + 'S') || [])].filter(e => e.end).sort((a, b) => a.at - b.at);
    return of > 1 ? l.filter(e => hash(e.trip) % of === slot) : l;
  };
  return live;
}
