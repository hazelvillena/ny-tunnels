"""Build web/public/data/system.json from MTA GTFS + station list + borough outlines.

Usage:
  python3 pipeline/build_system.py <raw_dir> <out_json>

raw_dir must contain (python3 pipeline/fetch/fetch.py downloads them into data_raw/):
  gtfs/shapes.txt, gtfs/trips.txt, gtfs/routes.txt  (MTA subway static GTFS)
  mta_stations.csv                                    (MTA Stations.csv: structure + routes per stop)
  boroughs.geojson                                    (NYC borough outlines, shoreline-clipped)

Coordinates are written in feet in a local frame centred on Fulton St:
  x = east, y = north, z = up (0 = street level).

Depth along each track is estimated:
  1. every station gets a depth: a documented figure, else its platform level summed from the MTA elevator and
     escalator rises (pipeline/rules.py), else a curated estimate, else a default by structure/division
  1b. where nothing is published, lines of a complex that cross pass one under the other (rules.settle)
  2. depth is linearly interpolated along the track between stations
  3. points over water become river tunnels (or bridge decks) at a fixed depth
  4. the track climbs or dives into a crossing no steeper than max_grade from the stops either side, whose depths hold
"""
import csv, json, math, sys, os
from collections import defaultdict
from shapely.geometry import shape, Point
from shapely.prepared import prep
from shapely.ops import unary_union

RAW, OUT = sys.argv[1], sys.argv[2]
HERE = os.path.dirname(os.path.abspath(__file__))
CFG = json.load(open(os.path.join(HERE, "depth_overrides.json")))

LAT0, LON0 = 40.7100, -74.0080
FT_PER_DEG_LAT = 364_000.0
FT_PER_DEG_LON = FT_PER_DEG_LAT * math.cos(math.radians(LAT0))


def to_xy(lat, lon):
    return ((lon - LON0) * FT_PER_DEG_LON, (lat - LAT0) * FT_PER_DEG_LAT)


# ---------- land ----------
boro = json.load(open(os.path.join(RAW, "boroughs.geojson")))
land = unary_union([shape(f["geometry"]) for f in boro["features"]])
land_p = prep(land)


def on_land(lat, lon):
    return land_p.contains(Point(lon, lat))


from build_land import land_lines as _land_lines  # one coast for every build
import interior, rules
from template import share
land_lines = _land_lines(boro)

# ---------- routes ----------
routes = {}
for r in csv.DictReader(open(os.path.join(RAW, "gtfs/routes.txt"))):
    routes[r["route_id"]] = {"name": r["route_short_name"], "long": r["route_long_name"], "color": "#" + (r["route_color"] or "808183")}

shapes = defaultdict(list)
for r in csv.DictReader(open(os.path.join(RAW, "gtfs/shapes.txt"))):
    shapes[r["shape_id"]].append((int(r["shape_pt_sequence"]), float(r["shape_pt_lat"]), float(r["shape_pt_lon"])))
for k in shapes:
    shapes[k] = [(lat, lon) for _, lat, lon in sorted(shapes[k])]

ROUTE_ALIASES = {"GS": "S", "FS": "S", "H": "S", "FX": "F", "6X": "6", "7X": "7", "SI": "SIR"}

# ---------- stations ----------
import library
SURVEY_URL = library.load()["sources"]["usgs-lidar-2017"]["url"]
SURVEY = rules.surveyed({s["gtfs_stop_id"]: s["division"] for s in rules.station_rows(RAW)})  # heights above the street from the laser survey (library/heights.json)
RISES = rules.rises_by_stop()  # platform levels summed from MTA elevator and escalator rises (pipeline/rules.py)
stations = []
for s in rules.station_rows(RAW):
    sid = s["gtfs_stop_id"]
    lat, lon = float(s["gtfs_latitude"]), float(s["gtfs_longitude"])
    struct = s["structure"]
    div = s["division"]
    ov = CFG["stations"].get(sid)
    if sid in RISES and (not ov or ov["src"] != "documented"):  # MTA records beat a guess, not a published figure
        z, note = RISES[sid]
        z = -z if sid in SURVEY and z * SURVEY[sid][0] < 0 else z  # a bank filed as a cut: the survey says which way its records climb
        ov, src = {"note": note}, "rises"
    elif sid in SURVEY and (not ov or ov["src"] != "documented"):
        z, levels, note = SURVEY[sid]
        ov, src = {"note": note, "url": SURVEY_URL, **({"levels": levels} if levels else {})}, "survey"
    elif ov:
        z, src = ov["z"], ov["src"]
    else:
        d = CFG["defaults"][struct]
        z = d.get(div, -30) if isinstance(d, dict) else d
        src = "default"
    x, y = to_xy(lat, lon)
    stations.append({
        "id": sid, "complex": s["complex_id"], "name": s["stop_name"], "line": s["line"],
        "routes": s["daytime_routes"].split(), "structure": struct, "division": div,
        "boro": s["borough"], "lat": lat, "lon": lon, "x": round(x), "y": round(y), "z": z,
        "depth_src": src, "depth_note": (ov or {}).get("note", ""), "depth_url": (ov or {}).get("url", ""), "ada": s["ada"] != "0",
        **{k: ov[k] for k in ("levels", "halls") if ov and k in ov},  # its platforms' levels, and its halls' as its plan has them, upper first
    })
st_by_route = defaultdict(list)
for s in stations:
    for r in s["routes"]:
        st_by_route[r].append(s)

COLOR = defaultdict(set)  # bullet -> its trunk colours
for rid, meta in routes.items():
    COLOR[ROUTE_ALIASES.get(rid, rid)].add(meta["color"])


def densify(pts, step=100.0):
    out = [pts[0]]
    for (x0, y0, la0, lo0), (x1, y1, la1, lo1) in zip(pts, pts[1:]):
        d = math.hypot(x1 - x0, y1 - y0)
        n = max(1, int(d // step))
        for i in range(1, n + 1):
            t = i / n
            out.append((x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, la0 + (la1 - la0) * t, lo0 + (lo1 - lo0) * t))
    return out


def in_bbox(lat, lon, b):
    return b[0] <= lon <= b[2] and b[1] <= lat <= b[3]


def profile(route_key, latlon):
    pts = densify([(*to_xy(la, lo), la, lo) for la, lo in latlon])
    n = len(pts)
    cum = [0.0]
    for a, b in zip(pts, pts[1:]):
        cum.append(cum[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    # 1. anchor stations
    anchors = {}
    own = {s["id"] for s in st_by_route.get(route_key, [])}
    trunk = [s for s in stations if s["id"] not in own and COLOR[route_key] & {c for r in s["routes"] for c in COLOR[r]}]
    for s in [*trunk, *st_by_route.get(route_key, [])]:  # a stop it runs past on its own trunk (same colour) holds its depth too
        best, bi = 1e18, -1
        for i, p in enumerate(pts):
            d = (p[0] - s["x"]) ** 2 + (p[1] - s["y"]) ** 2
            if d < best:
                best, bi = d, i
        if best < (600 if s["id"] in own else 100) ** 2:
            anchors[bi] = s["z"]
    if not anchors:
        z = [0.0] * n
    else:
        ks = sorted(anchors)
        z = []
        for i in range(n):
            if i <= ks[0]:
                z.append(anchors[ks[0]])
            elif i >= ks[-1]:
                z.append(anchors[ks[-1]])
            else:
                j = next(k for k in ks if k >= i)
                h = ks[ks.index(j) - 1]
                t = (cum[i] - cum[h]) / max(1e-6, cum[j] - cum[h])
                z.append(anchors[h] + (anchors[j] - anchors[h]) * t)
    # 2. water: tunnels or bridges
    g = CFG["max_grade"]
    low, high = [None] * n, [None] * n
    for i, (x, y, la, lo) in enumerate(pts):
        if on_land(la, lo):
            continue
        br = next((b for b in CFG["bridges"] if route_key in b["routes"] and in_bbox(la, lo, b["bbox"])), None)
        if br:
            high[i] = br["z"]
        elif z[i] >= 0:
            high[i] = max(z[i], 15)  # trestle / viaduct over water
        else:
            low[i] = CFG["underwater_tunnel_z"]
    # 3. a crossing climbs or dives as far as max_grade allows from the stops either side: a stop's depth is better known
    #    than a grade, so it never moves
    knots = dict(anchors)
    for i in range(n):
        want = high[i] if high[i] is not None else low[i]
        if want is None or i in anchors:
            continue
        for k, zk in anchors.items():
            r = g * abs(cum[i] - cum[k])
            want = min(max(want, zk - r), zk + r)
        knots[i] = want
    if knots:
        ks = sorted(knots)
        j = 0
        for i in range(n):
            while j < len(ks) - 1 and ks[j + 1] <= i:
                j += 1
            a, b = ks[j], ks[min(j + 1, len(ks) - 1)]
            t = 0 if i <= a or a == b else (cum[i] - cum[a]) / max(1e-6, cum[b] - cum[a])
            z[i] = knots[a] + (knots[b] - knots[a]) * t
    return [(p[0], p[1], zz) for p, zz in zip(pts, z)]


def simplify3d(pts, tol=12.0):
    if len(pts) < 3:
        return pts
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        A, B = pts[a], pts[b]
        AB = [B[k] - A[k] for k in range(3)]
        L2 = sum(c * c for c in AB) or 1e-9
        best, bi = -1, -1
        for i in range(a + 1, b):
            P = pts[i]
            t = max(0, min(1, sum((P[k] - A[k]) * AB[k] for k in range(3)) / L2))
            d = math.sqrt(sum((P[k] - A[k] - t * AB[k]) ** 2 for k in range(3)))
            if d > best:
                best, bi = d, i
        if best > tol:
            keep[bi] = True
            stack += [(a, bi), (bi, b)]
    return [p for p, k in zip(pts, keep) if k]


BRANCH, OVERLAP, ASIDE = 2500, 3000, 400  # ft: the shortest run that counts as a branch; how much trunk it keeps, so its first stop has a neighbour; how far off the trunk it must be


def branches(latlon, ref):
    """The runs of a shape that no line of its route covers yet; the whole shape when it is the first."""
    if not ref:
        return [latlon]
    grid = defaultdict(list)
    for (x0, y0), (x1, y1) in zip(ref, ref[1:]):
        n = max(1, int(math.hypot(x1 - x0, y1 - y0) // 200)) if math.hypot(x1 - x0, y1 - y0) < 20000 else 1
        for i in range(n + 1):
            x, y = x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n
            grid[int(x // ASIDE), int(y // ASIDE)].append((x, y))
    xy = [to_xy(la, lo) for la, lo in latlon]
    off = [not any(math.dist((x, y), q) < ASIDE for i in (-1, 0, 1) for j in (-1, 0, 1) for q in grid.get((int(x // ASIDE) + i, int(y // ASIDE) + j), ())) for x, y in xy]
    cum = [0.0]
    for a, b in zip(xy, xy[1:]):
        cum.append(cum[-1] + math.dist(a, b))
    out, i = [], 0
    while i < len(off):
        j = i
        while j < len(off) and off[j]:
            j += 1
        if j > i and cum[j - 1] - cum[i] > BRANCH:
            out.append([p for p, s in zip(latlon, cum) if cum[i] - OVERLAP <= s <= cum[j - 1] + OVERLAP])
        i = max(j, i + 1)
    return out


PARTS = []  # (route, its runs): the longest, then every branch it misses, from the trunk outwards
for rid, meta in routes.items():
    cand = [k for k in shapes if k.split(".")[0] == rid and ".N" in k] or [k for k in shapes if k.split(".")[0] == rid]
    runs, ref = [], []
    for k in sorted(cand, key=lambda k: -len(shapes[k])):
        for part in branches(shapes[k], ref):
            ref += [to_xy(la, lo) for la, lo in part]
            runs.append(part)
    if runs:
        PARTS.append((rid, runs))


def trace():
    """Every route's runs, at the depths the stations have now."""
    return [{"id": rid, "name": routes[rid]["name"], "long": routes[rid]["long"], "color": routes[rid]["color"],
             "lines": [[[round(x), round(y), round(z, 1)] for x, y, z in simplify3d(profile(ROUTE_ALIASES.get(rid, rid), part))] for part in runs]}
            for rid, runs in PARTS]


def bearing(s, out_routes):
    """The bearing of a station's track (degrees clockwise from north), for platform orientation."""
    best = None
    for r in out_routes:
        if ROUTE_ALIASES.get(r["id"], r["id"]) not in s["routes"]:
            continue
        for ln in r["lines"]:
            for a, b in zip(ln, ln[1:]):
                mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
                d = (mx - s["x"]) ** 2 + (my - s["y"]) ** 2
                if (best is None or d < best[0]) and math.hypot(b[0] - a[0], b[1] - a[1]) > 1:
                    best = (d, math.degrees(math.atan2(b[0] - a[0], b[1] - a[1])) % 180)
    return round(best[1], 1) if best else 0


out_routes = trace()
for s in stations:
    s["bearing"] = bearing(s, out_routes)
interior.depths(stations)  # platforms drawn from a plan or mapped stairs lie where those put them
rules.settle(stations, rules.open_complexes(), share)  # which platforms cross is known once each has its bearing
rules.halls_over(stations, rules.station_facts(rules.open_complexes()))
out_routes = trace()
old = json.load(open(OUT)) if os.path.exists(OUT) else {}

json.dump({
    "frame": {"lat0": LAT0, "lon0": LON0, "units": "ft", "axes": "x=east y=north z=up"},
    "routes": out_routes, "stations": stations, "land": land_lines,
    **{k: old[k] for k in ("neighbors",) if k in old},  # build_land.py
}, open(OUT, "w"), separators=(",", ":"))
print("routes", len(out_routes), "lines", sum(len(r["lines"]) for r in out_routes),
      "pts", sum(len(l) for r in out_routes for l in r["lines"]), "stations", len(stations),
      "bytes", os.path.getsize(OUT))

if os.path.exists(tracks := os.path.join(RAW, "osm_tracks.json")):  # tunnels, viaducts and portals, where the tracks are mapped
    import open_air
    open_air.main(tracks, OUT)
