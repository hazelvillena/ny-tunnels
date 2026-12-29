// A minimal GTFS-realtime reader: just the fields the trains need, with no protobuf library.
// FeedMessage{1 header{3 timestamp}, 2 entity{1 id, 3 trip_update{1 trip{1 trip_id, 5 route_id},
// 2 stop_time_update{4 stop_id, 2 arrival{2 time}, 3 departure{2 time}}}, 4 vehicle{1 trip, 4 current_status, 5 timestamp,
// 7 stop_id}}}. The MTA sends a vehicle only for a train that is running: `at` says what it last did, and where.
// Spec: https://gtfs.org/realtime/reference/ (MTA feeds also carry NYCT extensions, which are skipped).

function reader(buf, start = 0, end = buf.length) {
  let p = start;
  const varint = () => {
    let x = 0, m = 1, b;
    do { b = buf[p++]; x += (b & 0x7f) * m; m *= 128; } while (b & 0x80 && p < end);
    return x; // exact up to 2^53, enough for epoch seconds
  };
  return {
    more: () => p < end,
    // next field: [field number, wire type, value]; length-delimited values come back as [from, to]
    next() {
      const key = varint(), f = Math.floor(key / 8), w = key % 8;
      if (w === 0) return [f, w, varint()];
      if (w === 2) { const n = varint(), a = p; p += n; return [f, w, [a, p]]; }
      if (w === 1) { p += 8; return [f, w, null]; }
      if (w === 5) { p += 4; return [f, w, null]; }
      throw new Error(`gtfs-rt: wire type ${w} at ${p}`);
    },
  };
}
const dec = new TextDecoder();
const str = (buf, [a, b]) => dec.decode(buf.subarray(a, b));
function each(buf, [a, b], fn) { const r = reader(buf, a, b); while (r.more()) fn(...r.next()); }
function time(buf, span) { let t = 0; each(buf, span, (f, w, v) => { if (f === 2 && w === 0) t = v; }); return t || null; }

// -> { ts, trips: [{ trip, route, stops: [{ stop, arr, dep }], seen }] }; times are epoch seconds. `seen`, for a train
// that is running: { status, stop, ts }, `status` 0 coming in, 1 standing, 2 on its way to `stop`
export function decodeFeed(bytes) {
  const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const out = { ts: 0, trips: [] };
  each(buf, [0, buf.length], (f, w, v) => {
    if (f === 1 && w === 2) each(buf, v, (g, w2, x) => { if (g === 3 && w2 === 0) out.ts = x; });
    if (f !== 2 || w !== 2) return;
    each(buf, v, (g, w2, ent) => {
      if (g === 4 && w2 === 2) {
        const at = { status: 2, stop: '', ts: 0 }; let trip = ''; // 2 is the field's default
        each(buf, ent, (h, w3, x) => {
          if (h === 1 && w3 === 2) each(buf, x, (k, w4, y) => { if (k === 1 && w4 === 2) trip = str(buf, y); });
          if (h === 4 && w3 === 0) at.status = x; if (h === 5 && w3 === 0) at.ts = x; if (h === 7 && w3 === 2) at.stop = str(buf, x);
        });
        const tu = out.trips.findLast(t => t.trip === trip); if (tu && !tu.seen) tu.seen = at; return; // it follows its own trip: ids repeat
      }
      if (g !== 3 || w2 !== 2) return; // alerts are skipped
      const tu = { trip: '', route: '', stops: [] };
      each(buf, ent, (h, w3, x) => {
        if (w3 !== 2) return;
        if (h === 1) each(buf, x, (k, w4, y) => { if (w4 !== 2) return; if (k === 1) tu.trip = str(buf, y); if (k === 5) tu.route = str(buf, y); });
        if (h === 2) {
          const s = { stop: '', arr: null, dep: null };
          each(buf, x, (k, w4, y) => { if (w4 !== 2) return; if (k === 4) s.stop = str(buf, y); if (k === 2) s.arr = time(buf, y); if (k === 3) s.dep = time(buf, y); });
          tu.stops.push(s);
        }
      });
      out.trips.push(tu);
    });
  });
  return out;
}
