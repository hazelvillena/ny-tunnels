// Where a train is and what it does next: the arrive / dwell / leave cycle of every drawn train, kept free of
// three.js so it can be tested. `live` (src/live/feed.js), when it has a fresh board, decides when a train comes
// and goes, and which line it is (`wear`): it berths at the time the MTA predicts and leaves after the dwell. Without it, trains run on a
// simulated timetable.
import { dirOf } from '../live/feed.js';

// which live arrivals a track shows (src/live/feed.js): its line's GTFS stop and direction. A terminal (one end
// shut) shows the trips that end there, split between its tracks.
export function feedOf(spec, t, T) {
  const line = spec.lines[t.line]; if (!line.stop) return null; // PATH is not in the MTA feeds
  const terminal = T[0] === 0 || T[1] === 0, mine = spec.tracks.filter(x => x.line === t.line);
  const peers = terminal ? mine : mine.filter(x => dirOf(x) === dirOf(t));
  return { stop: line.stop, dir: terminal ? null : dirOf(t), slot: peers.indexOf(t), of: peers.length };
}
const clock = d => d.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' });
// the train's card while it runs a live trip
function liveInfo(part, e, names) {
  const tr = part.train;
  if (!e) { part.info.t = tr.base.t; part.info.s = tr.base.s; return; }
  const to = names?.get(e.to?.slice(0, -1));
  const here = e.end ? `ends here at ${clock(new Date(e.at * 1000))}${e.next ? `, then leaves at ${clock(new Date(e.next.at * 1000))}` : ''}` : `due ${clock(new Date(e.at * 1000))}`;
  part.info.t = `${e.route} train${to && !e.end ? ` to ${to}` : ''}`;
  part.info.s = `Live from the MTA real-time feed: trip ${e.trip}, ${here}. ${tr.base.s}`;
}

export function runTrain(part, dt, live = null, names = null) {
  const tr = part.train, { t, L, T, din, dout, stop } = tr, [r0, r1] = t.range, a = r0 - T[0], b = r1 + T[1];
  // run from beyond the far tunnel mouth (or 260 ft off when the box has no tunnel) to the stop, and back out
  const from = din > 0 ? Math.min(a, r0 - 260) - L - 10 : Math.max(b, r1 + 260) + 10, inD = Math.abs(stop - from);
  const outD = dout > 0 ? Math.max(b, r1 + 260) + 10 - stop : stop + L - Math.min(a, r0 - 260) + 10;
  const ease = x => 1 - (1 - x) * (1 - x), secs = d => Math.min(18, 9 * Math.sqrt(d / 260));
  tr.timer -= dt;
  const on = !!(tr.feed && live?.active()), now = Date.now() / 1000;
  if (on) {
    const evs = live.forTrack(tr.feed);
    if (tr.phase === 'gone') {
      const e = evs.find(x => !tr.done.includes(x.trip) && x.dep > now + 2);
      const lead = e ? e.at - now : Infinity;
      if (lead <= 0) { tr.wear?.(e.route); tr.phase = 'dwell'; tr.low = tr.stop; tr.cur = e; liveInfo(part, e, names); } // already in: standing at the platform
      else if (lead <= secs(inD)) { tr.wear?.(e.route); tr.phase = 'in'; tr.t0 = 1 - lead / secs(inD); tr.cur = e; liveInfo(part, e, names); }
    } else if (tr.phase === 'dwell') {
      if (tr.cur) { tr.cur = evs.find(x => x.trip === tr.cur.trip) || tr.cur; if (now >= tr.cur.dep) { tr.phase = 'out'; tr.t0 = 0; } }
      else tr.timer = Math.min(tr.timer, 3); // a simulated train still standing when the feed arrives: it leaves
    }
  } else if (tr.cur && tr.phase === 'gone') { tr.cur = null; liveInfo(part, null); }
  if (tr.phase === 'gone' && !on && tr.timer <= 0) { tr.wear?.(); tr.phase = 'in'; tr.t0 = 0; }
  if (tr.phase === 'in') { tr.t0 += dt / secs(inD); tr.low = stop - din * inD * (1 - ease(Math.min(1, tr.t0))); if (tr.t0 >= 1) { tr.phase = 'dwell'; tr.timer = 18 + Math.random() * 17; } }
  else if (tr.phase === 'dwell' && tr.timer <= 0 && !(on && tr.cur)) { tr.phase = 'out'; tr.t0 = 0; }
  else if (tr.phase === 'out') {
    tr.t0 += dt / secs(outD); tr.low = stop + dout * outD * tr.t0 * tr.t0;
    if (tr.t0 >= 1) { tr.phase = 'gone'; tr.timer = 4 + Math.random() * 14; if (tr.cur) { tr.done = [tr.cur.trip, ...tr.done].slice(0, 30); tr.cur = null; liveInfo(part, null); } }
  }
}
