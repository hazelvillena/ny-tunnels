"""Where every line runs in a tunnel, in the open or on a viaduct, and its height to match: web/public/data/system.json.

    python3 pipeline/open_air.py <osm_tracks.json> [system.json]     (build_system.py ends with it; the file is fetch.py's)

build_system.py knows heights at stations and draws a straight line between them, which puts portals in the wrong place:
a train would climb into the air while it is still in its tunnel. OpenStreetMap maps every track with what carries it, so:

  1. each 100 ft of a line takes what the nearest running track there is on: a tunnel, a bridge or viaduct, or open ground
  2. in a tunnel the rail is at least COVER under the street, on a viaduct at least DECK over it, easing to street level at
     a portal no steeper than the steepest grade; a station's height always holds
  3. a line that runs over another line's viaduct stations (the 4 to New Lots Av at night) takes their heights

Each route gains `ways`, one list per line: [feet along it, "tunnel" | "bridge" | "open"], where each stretch starts.
"""
import json, math, os, sys
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
LAT0, LON0 = 40.7100, -74.0080  # same frame as build_system.py
KY = 364_000.0
KX = KY * math.cos(math.radians(LAT0))
STEP = 100.0           # ft between samples
NEAR = 120.0           # ft: how near a line a mapped track must lie to speak for it
STOP = 100.0           # ft: a station the line passes this close holds its height
COVER, DECK = 14.0, 14.0  # ft: a tunnel's rail under the street, a viaduct's over it, at least: a train (12 ft) and its roof, or a lorry's headroom
SHORT = 400.0          # ft: a shorter bridge only crosses a street, a shorter gap in a tunnel is a vent: neither sets the height
GRADE = 0.045          # the steepest a line climbs between two known heights: steeper than build_system.py's river crossings, for portals

ALIAS = {"GS": "S", "FS": "S", "H": "S", "SI": "SIR"}  # as in web/src/data/routes.js


def carried(tags):
    """What a mapped track is on. A train shed or a building over the line is not a tunnel."""
    if tags.get("bridge", "no") != "no":
        return "bridge"
    return "tunnel" if tags.get("tunnel") == "yes" and tags.get("cutting", "no") == "no" else "open"


def stretches(kinds, s):
    """[(first, last + 1, kind)] of samples at `s` ft, with stretches shorter than SHORT given to what surrounds them."""
    def merge(rs):
        out = []
        for a, b, k in rs:
            if out and out[-1][2] == k:
                out[-1][1] = b
            else:
                out.append([a, b, k])
        return out
    long = lambda r: s[min(r[1], len(s) - 1)] - s[r[0]]
    out = merge([i, i + 1, k] for i, k in enumerate(kinds))
    while len(out) > 1:
        i = min(range(len(out)), key=lambda i: long(out[i]))
        if long(out[i]) >= SHORT:
            break
        out[i][2] = max((out[j] for j in (i - 1, i + 1) if 0 <= j < len(out)), key=long)[2]
        out = merge(out)
    return [tuple(r) for r in out]


def fit(z, s, spans, held):
    """Heights `z` at `s` ft along, moved as little as the spans and the held heights {index: z} allow, with no step in them:
    what a span or a stop asks for is approached at GRADE from both sides."""
    low, high = [-math.inf] * len(z), [math.inf] * len(z)
    for a, b, k in spans:
        for i in range(a, b) if k != "open" else ():
            end = min(s[i] - s[a] if a else math.inf, s[b - 1] - s[i] if b < len(s) else math.inf)  # ft from its portal
            if k == "tunnel":
                high[i] = -min(COVER, GRADE * end)
            else:
                low[i] = min(DECK, GRADE * end)
    for i, h in held.items():
        low[i] = high[i] = h
    for order in (range(1, len(z)), range(len(z) - 2, -1, -1)):
        for i in order:
            j = i - 1 if order.step > 0 else i + 1
            if i not in held:
                r = GRADE * abs(s[i] - s[j])
                low[i], high[i] = max(low[i], low[j] - r), min(high[i], high[j] + r)
    z = [min(max(q, a), b) for q, a, b in zip(z, low, high)]
    for order in (range(1, len(z)), range(len(z) - 2, -1, -1)):  # and climbs out of a river crossing no faster
        for i in order:
            j = i - 1 if order.step > 0 else i + 1
            if z[j] < 0:
                z[i] = max(low[i], min(z[i], z[j] + GRADE * abs(s[i] - s[j])))
    ks = sorted(held)
    for a, b in zip(ks, ks[1:]):  # heights are from the street, so a hill can ask for more than GRADE between two stops: straight
        if any(low[i] > high[i] + 1e-6 for i in range(a, b)):
            z[a:b] = [held[a] + (held[b] - held[a]) * (s[i] - s[a]) / (s[b] - s[a]) for i in range(a, b)]
    return z


def simplify(pts, tol=6.0):
    """Fewest points that keep the line within `tol` ft on the ground and a foot in height, which counts more."""
    keep, stack = {0, len(pts) - 1}, [(0, len(pts) - 1)]
    W = (1, 1, tol)
    while stack:
        a, b = stack.pop()
        A, AB = pts[a], [pts[b][k] - pts[a][k] for k in range(2)]
        L2, best, at = sum(c * c for c in AB) or 1e-9, tol, None
        for i in range(a + 1, b):
            t = max(0, min(1, sum((pts[i][k] - A[k]) * AB[k] for k in range(2)) / L2))
            d = math.sqrt(sum(((pts[i][k] - A[k] - t * (pts[b][k] - A[k])) * W[k]) ** 2 for k in range(3)))
            if d > best:
                best, at = d, i
        if at is not None:
            keep.add(at)
            stack += [(a, at), (at, b)]
    return [pts[i] for i in sorted(keep)]


def settle(line, stations, kind_at, route=None):
    """One line [[x, y, z]...] of `route` and its `ways`; `kind_at(x, y)` is what carries a track there, None where none is mapped."""
    cum = [0.0]
    for a, b in zip(line, line[1:]):
        cum.append(cum[-1] + math.dist(a[:2], b[:2]))
    s = sorted({*cum, *(i * STEP for i in range(int(cum[-1] // STEP) + 1))})
    pts, j = [], 0
    for x in s:
        while j < len(cum) - 2 and cum[j + 1] < x:
            j += 1
        t = (x - cum[j]) / max(1e-9, cum[j + 1] - cum[j])
        pts.append([line[j][k] + (line[j + 1][k] - line[j][k]) * t for k in range(3)])
    kinds = [kind_at(p[0], p[1]) for p in pts]
    for i, k in enumerate(kinds):  # what no track speaks for goes on as it was
        kinds[i] = k or (kinds[i - 1] if i else next((q for q in kinds if q), "open"))
    spans = stretches(kinds, s)
    held = {}
    for st in sorted(stations, key=lambda st: route not in st.get("routes", ())):  # its own stops first
        d, i = min((math.dist(p[:2], (st["x"], st["y"])), i) for i, p in enumerate(pts))
        if d > STOP:
            continue
        own = route in st.get("routes", ()) or abs(pts[i][2] - st["z"]) < 1.5
        over = st["z"] > DECK and next(k for a, b, k in spans if a <= i < b) == "bridge"
        if (own or over) and (route in st.get("routes", ()) or all(abs(s[i] - s[j]) > SHORT for j in held)):
            held[i] = st["z"]
    # a "bridge" with a stop under the street is a track laid over another in a cut (Wilson Av)
    spans = [(a, b, "open" if k == "bridge" and any(a <= i < b and h < -DECK for i, h in held.items()) else k) for a, b, k in spans]
    z = [p[2] for p in pts]
    ks, gain = sorted(held), {i: h - z[i] for i, h in held.items()}
    for i in range(len(z)) if ks else ():  # a height it gains carries over to the stops either side
        a, b = max((k for k in ks if k <= i), default=ks[0]), min((k for k in ks if k >= i), default=ks[-1])
        z[i] += gain[a] + (gain[b] - gain[a]) * ((s[i] - s[a]) / (s[b] - s[a]) if a != b else 0)
    z = fit(z, s, spans, held)
    return ([[round(x), round(y), round(q, 1)] for x, y, q in simplify([[p[0], p[1], q] for p, q in zip(pts, z)])],
            [[round(s[a]), k] for a, b, k in spans])


def carrier(ways):
    """`kind_at` over the mapped running tracks: [(points in ft, kind)]."""
    import shapely
    lines = [shapely.LineString(p) for p, _ in ways]
    tree = shapely.STRtree(lines)

    def at(x, y):
        q = shapely.Point(x, y)
        near = [j for j in tree.query(q.buffer(NEAR)) if lines[j].distance(q) <= NEAR]
        if not near:
            return None
        d = min(lines[j].distance(q) for j in near)  # the tracks beside the nearest one have a say: lines are drawn mid-way
        return Counter(ways[j][1] for j in near if lines[j].distance(q) <= d + 15).most_common(1)[0][0]
    return at


def main(osm, path=os.path.join(HERE, "..", "web", "public", "data", "system.json")):
    with open(osm) as f:
        found = json.load(f)["elements"]
    ways = [([((p["lon"] - LON0) * KX, (p["lat"] - LAT0) * KY) for p in w["geometry"]], carried(w["tags"]))
            for w in found if w.get("geometry") and not w["tags"].get("service")]
    data, at = json.load(open(path)), carrier(ways)
    for r in data["routes"]:
        done = [settle(line, data["stations"], at, ALIAS.get(r["id"], r["id"])) for line in r["lines"]]
        r["lines"], r["ways"] = [d[0] for d in done], [d[1] for d in done]
    json.dump(data, open(path, "w"), separators=(",", ":"))
    print("pts", sum(len(l) for r in data["routes"] for l in r["lines"]), "bytes", os.path.getsize(path))


if __name__ == "__main__":
    main(*sys.argv[1:])
