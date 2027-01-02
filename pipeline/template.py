"""Draft a station layout from open data by template, for stations that need no hand drawing.

    python3 pipeline/template.py <open complex id> <layout id>
        writes pipeline/complexes/<layout id>.layout.json; build it like any layout:
        python3 pipeline/build_complex.py <layout id> web/public/data/system.json web/public/data/complexes/<layout id>.json

Inputs (all refreshed by pipeline/fetch): the stop in web/public/data/system.json (position, track bearing, depth),
the complex in web/public/data/open/complexes/<id>.json (OpenStreetMap platform outlines and levels, MTA entrances,
fare counts) and the car library. The template follows from the outlines:

    one outline                     island platform, a track each side
    two outlines on one level       side platforms, the tracks between them: as many as the gap holds, and two
                                    express tracks where routes pass without stopping
      ... at an express stop        express: two islands, the express tracks between them, the locals outside
    three on one level              local-express: a side platform for each local, an island between the expresses
    two on each of two levels       stacked-side: locals over expresses
    two outlines on two levels      stacked: one level per direction, a track beside each platform
    structure Elevated / Viaduct    the same, on a deck over the street with a station house below it

Outlines that overlap or are wider than WIDE are mis-mapped: a hand layout. Where the tracks need more room than the
outlines leave, the platforms move apart about their middle (OpenStreetMap places them only roughly).
Entrances (MTA points) closer than GROUP along the line share one landing and fare array, centred on them:
a street-level station house where the entrance is one; else a mezzanine over the platforms (under the deck of an
elevated line) where there is cover for one; else a fare room beside the top platform. Turnstiles stand between the
street stairs and the trains, with railing to the walls (pipeline/fare.py). Escalators and elevators are the MTA's own,
and none where it lists none (pipeline/machines.py); a deep station whose records name two halls gets both. From a deep house riders go by elevator alone, to a hall over the platforms. Stacked levels are joined
by stairs either side of the landing. Routes that pass within NEAR without stopping get an express track (no train).
Stair runs follow the builder's steps (library/circulation.json). Everything the data does not give is estimated
and says so; pipeline/test_template.py checks each template against what Wikipedia says of a real station.
A transfer complex is drafted one stop at a time, each at its own angle (pipeline/hub.py).
"""
import copy
import functools, glob, json, math, os, re, statistics, sys
import bend, library, read, rules
from build_complex import frame

HERE = os.path.dirname(os.path.abspath(__file__))
OPEN = os.path.join(HERE, "..", "web", "public", "data", "open")

# estimated dimensions, ft: what a template assumes where no record gives a number
SPACING = 13.0        # track centre to track centre (as drawn at Cortlandt St, R W)
EDGE = 1.6            # platform edge to car side
LEVEL_DROP = 18.0     # stacked levels: platform to platform (Nassau St J Z: 19)
BOX_HEAD = 12.5       # platform to roof of a subway box
MEZZ_OVER = 13.0      # subway: platform to mezzanine floor
MEZZ_UNDER = 16.0     # elevated: station house floor to platform,
MEZZ_SNUG = 14.0      # ... or as little as this where a lower deck would leave no clearance over the street
MEZZ_MIN = 14.0       # cover a mezzanine needs (9 ft headroom, roof, 3 ft of ground), or the street clearance under it (elevated)
MEZZ_LOW = 12.0       # ... or this much under an island on a low elevated line: a stair to it from beside would cross a track
MEZZ_DEPTH = 36.0     # mezzanine length along the tracks
GATE = 2.5  # ft a stair's foot keeps from the wall the turnstiles stand along
STAIR_W = 6.0
# MTA entrance types a template draws: an easement is a stair inside a building; a ramp or passage is drawn as the way in it is
ENTRY = ("Stair", "Station House", "Easement - Street", "Easement - Passage", "Stair/Escalator", "Stair/Ramp", "Stair/Ramp/Walkway")
GROW = 140            # as much longer as a landing gets to hold its street stairs
GROUP = 160.0         # entrances closer than this along the line share one landing and fare array
HOUSE = 30.0          # a street-level station house: width round its entrance
HOUSE_HEAD = 12.0
RAMP = 0.12           # the steepest a passage is drawn as a ramp; past it the heights do not agree, and it stays level
HOUSE_LOW = 7.0       # ... or as little as this in an embankment, whose street may dip to pass under the tracks
FARE_W = 16.0         # a fare room beside a shallow platform
RUNOFF = 10.0          # clear floor from a street stair's foot to the first turnstile
LANDING = 4.0         # clear floor between a landing and the next stair
DEEP = 45.0           # platforms deeper than this hang their mezzanine under the street, not over the box, and ...
SHALLOW = 18.0        # ... this far under it (Grand Central: ES255, 42 St to the main mezzanine)
HALLS = 24.0          # a deep station's two halls are at least this far apart
CLIMB = 60.0          # a stair higher than this is for emergencies: riders take the elevators or escalators beside it
INCLINE = 3 ** 0.5    # an escalator's run for its rise: 30 degrees
ESC_FLAT = 6.0        # and the flat steps at its two ends, together
FAR = 200.0           # an entrance further from the platforms than this is a passage or a misfiled record: not drawn
NEAR = 60.0           # a route passing this close without stopping runs on an express track here
WIDE = 40.0           # an outline wider than this across the tracks is mis-mapped (islands run 20 to 30 ft)
SKEW = 3.0            # degrees between the GTFS bearing and the mapped platforms worth turning the drawing for
SIDE_W = 12.0         # a side platform where only its track is known
TAIL = 150.0          # track past the platforms shorter than this is the end of the line
ISLAND_MIN = 8.0      # no island is narrower between its edges
UNDERPASS = 14.0      # width of a passage under (or beside) the tracks
WIDEST = 60.0         # but one platform alone may be a joined pair (the shuttle at Grand Central: 56 ft)
ROUND = 0.5


def q(x):
    return round(x / ROUND) * ROUND


def overlap(a, b):
    return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]


FACT_KIND = {"1 side": "one-side", "3 island": "islands", "4 island": "islands", "5 island": "islands", "6 island": "islands", "1 island": "island", "2 side": "side", "2 island": "express", "2 side, stacked": "stacked", "2 island, stacked": "stacked",
             "1 island, 1 side": "island-side", "2 side, 1 island": "local-express", "4 side, stacked": "stacked-side"}


def station_file(slug):
    return json.load(open(os.path.join(library.ROOT, "stations", f"{slug}.json")))


def station_fact(lid, *keys):
    """The sourced facts of this station (platform type, track count) from library/stations/<id>.json, if any: under its
    MTA station id, or its GTFS stop where one id covers two (W 4 St)."""
    path = os.path.join(library.ROOT, "stations", f"{lid}.json")
    got = json.load(open(path))["stations"] if os.path.exists(path) else {}
    return next(((k, got[str(k)]) for k in keys if str(k) in got), (keys[-1], None))


@functools.cache
def station_files():
    """{open complex id: (slug, name)} of every station file."""
    files = {f: json.load(open(f)) for f in glob.glob(os.path.join(library.ROOT, "stations", "*.json"))}
    return {str(d["complex"]): (os.path.basename(f)[:-5], d["name"]) for f, d in files.items() if "complex" in d}


def hub_file(open_id):
    """(slug, name) of a complex's station file, whatever its layouts are called; None without one."""
    return station_files().get(open_id)


def lie(pts):
    """An outline's long axis as a bearing, 0 to 180."""
    from shapely.geometry import MultiPoint
    b = list(MultiPoint(pts).minimum_rotated_rectangle.exterior.coords)
    a, c = max(((b[i], b[i + 1]) for i in range(2)), key=lambda e: math.dist(*e))
    return math.degrees(math.atan2(c[0] - a[0], c[1] - a[1])) % 180


def askew(a, b):
    """The angle between two lines, by bearing, -90 to 90."""
    return (a - b + 90) % 180 - 90


def north(bearing, st, system):
    """The bearing the way its routes' northbound trains run (system.json traces them that way), so +v is GTFS "N"."""
    best = min(((math.dist((st["x"], st["y"]), ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)), b[0] - a[0], b[1] - a[1])
                for r in system["routes"] if r["name"] in st["routes"] for ln in r["lines"] for a, b in zip(ln, ln[1:]) if a[:2] != b[:2]), default=None)
    b = math.radians(bearing)
    return round((bearing + 180) % 360, 1) if best and best[1] * math.sin(b) + best[2] * math.cos(b) < 0 else bearing


def unframe(origin, bearing_deg):
    b = math.radians(bearing_deg)
    return lambda u, v: (origin[0] + u * math.cos(b) + v * math.sin(b), origin[1] - u * math.sin(b) + v * math.cos(b))


def crossings(st, system, to_uv, spare=False):
    """Where the MTA's surveyed tracks (tracks.json) of the station's lines pass its middle at its level: their u's.
    `spare` counts every track laid there: another line's, ones no route runs on, and at any depth, as a station's own may be a guess;
    but never one a level away from the line's own."""
    path = os.path.join(OPEN, "..", "tracks.json")
    if not os.path.exists(path):
        return []
    colors, at = {r["color"] for r in system["routes"] if r["name"] in st["routes"]}, []
    for t in track_survey(path):
        if not (spare or t.get("color") in colors):
            continue
        uv, hit = [(*to_uv(x, y), z) for x, y, z in t["pts"]], []
        for a, b in zip(uv, uv[1:]):
            for v in (-120, 0, 120):
                if (a[1] - v) * (b[1] - v) <= 0 and a[1] != b[1]:
                    k = (v - a[1]) / (b[1] - a[1])
                    u, z = a[0] + (b[0] - a[0]) * k, a[2] + (b[2] - a[2]) * k
                    if abs(u) < 90 and (spare or abs(z - st["z"]) < 18): # a long line meets the same v again miles off
                        hit.append((u, z))
        if hit:
            at.append((sum(h[0] for h in hit) / len(hit), hit[0][1], t.get("color") in colors))
    own = [z for _, z, ours in at if ours]
    at = sorted(u for u, z, ours in at if ours or not own or min(abs(z - o) for o in own) < 10)
    return [u for i, u in enumerate(at) if not i or u - at[i - 1] > 4]


@functools.cache
def track_survey(path):
    return json.load(open(path))["tracks"]


def surveyed(st, system, to_uv, fact, car, off):
    """Platforms from the MTA's track survey (tracks.json) and the station file, where the mapped outlines can't be
    used: the tracks lie where the survey has them, and the platforms the file names fill the room beside them."""
    if not fact:
        return None
    at = crossings(st, system, to_uv)
    pairs = {("1 island", 2): [(0, 1)], ("2 island", 3): [(0, 1), (1, 2)], ("2 island", 4): [(0, 1), (2, 3)], ("2 side", 2): [], ("2 side", 4): [],
             ("2 side", 3): [], ("2 side, 1 island", 4): [(1, 2)]}.get((fact["platform"], fact["tracks"]))
    if pairs is None or len(at) != fact["tracks"]:
        return None
    ln = rules.platform_length(car["len"] * car["cars"])[0]
    rects = [(at[i] + off, at[j] - off) for i, j in pairs]
    if "side" in fact["platform"]:
        rects += [(at[0] - off - SIDE_W, at[0] - off), (at[-1] + off, at[-1] + off + SIDE_W)]
    if any(b - a < ISLAND_MIN for a, b in rects):
        return None
    return [{"rect": [q(a), q(-ln / 2), q(b), q(ln / 2)], "z": st["z"], "len": ln} for a, b in sorted(rects)]


def ends(st, system, to_uv, lo, hi):
    """Whether the line's real tracks run on past each end of the platforms; at a terminal they may not."""
    path = os.path.join(OPEN, "..", "tracks.json")
    if not os.path.exists(path):
        return True, True
    colors, past = {r["color"] for r in system["routes"] if r["name"] in st["routes"]}, [False, False]
    for t in track_survey(path):
        if t.get("color") in colors:
            uv = [to_uv(x, y) for x, y, _ in t["pts"]]
            for a, b in zip(uv, uv[1:]):
                for k, v in enumerate((lo - TAIL, hi + TAIL)):
                    past[k] |= (a[1] - v) * (b[1] - v) <= 0 and a[1] != b[1] and abs(a[0] + (b[0] - a[0]) * (v - a[1]) / (b[1] - a[1])) < 200
    return tuple(past)


def share(cx, stations):
    """What of a complex belongs to each of its stops: {stop: (outlines, entrances)}. An outline goes to the stop it
    lies nearest and most in line with, among those whose routes its name gives; an entrance to the nearest outline."""
    from shapely.geometry import Point, Polygon
    stops = [stations[s["gtfs_stop_id"]] for s in cx["stops"] if s["gtfs_stop_id"] in stations]
    out = {s["id"]: ([], []) for s in stops}
    polys = []
    for p in cx.get("osm_platforms", []):
        if len(p.get("pts", [])) < 3 or "PATH" in p.get("name", ""):
            continue
        g, a = Polygon(p["pts"]).buffer(0), lie(p["pts"])
        named = set(re.findall(r"\b([1-7A-Z])\b", p.get("name", "").partition("(")[2]))
        off = lambda s: g.distance(Point(s["x"], s["y"])) + 3 * abs(askew(a, s["bearing"])) + 300 * bool(named and not named & set(s["routes"]))
        polys.append([min(stops, key=off)["id"], p, g])
    # two stops on one spot (W 4 St): a level each, the first stop's routes on the level its outlines name, else the lower
    for a in stops:
        for b in stops:
            if a["id"] < b["id"] and math.dist((a["x"], a["y"]), (b["x"], b["y"])) < 5:
                mine = [x for x in polys if x[0] in (a["id"], b["id"])]
                levels = sorted({x[1].get("level", "0") for x in mine}, key=lambda l: -float(l))
                for x in mine:
                    x[0] = (a if x[1].get("level", "0") == levels[0] else b)["id"]
    for sid, p, _ in polys:
        out[sid][0].append(p)
    for e in cx.get("entrances", []):
        if e.get("xy") and polys:
            out[min(polys, key=lambda x: x[2].distance(Point(*e["xy"])))[0]][1].append(e)
    return out


def band(pts, bent=False):
    """A platform outline as a rect along the track: its true width (the short side of its smallest rotated rectangle,
    so a slight skew to the GTFS bearing does not widen it) about its centre, its full run along v. At a `bent`
    station, whose rectangles are far wider than its platforms, area over length and the centroid. None when it runs more
    across the track than along."""
    from shapely.geometry import MultiPoint, Polygon
    box = list(MultiPoint(pts).minimum_rotated_rectangle.exterior.coords)[:4]
    sides = [(box[i], box[(i + 1) % 4]) for i in range(2)]
    (a, b), (c, d) = sorted(sides, key=lambda e: math.dist(*e))
    if abs(d[1] - c[1]) < abs(d[0] - c[0]):
        return None
    w, cu = math.dist(a, b), sum(p[0] for p in box) / 4
    g = Polygon(pts).buffer(0)
    if bent:
        w, cu = g.area / math.dist(c, d), g.centroid.x
    vs = [p[1] for p in pts]
    return [q(cu - w / 2), q(min(vs)), q(cu + w / 2), q(max(vs))]


def whole(outlines, to_uv):
    """Outlines with a platform mapped in pieces put back together: pieces in one line along the track."""
    from shapely.geometry import MultiPoint
    out = []
    for p in sorted(outlines, key=lambda p: -p["length_ft"]):
        r = band([to_uv(*c) for c in p["pts"]])
        for o in out:
            s = band([to_uv(*c) for c in o["pts"]])
            if r and s and min(r[2], s[2]) - max(r[0], s[0]) > 0:
                o["pts"] = [list(c) for c in MultiPoint(o["pts"] + p["pts"]).convex_hull.exterior.coords]
                break
        else:
            out.append(dict(p))
    return out


def curve(st, system, to_uv, outlines):
    """The spine (pipeline/bend.py) a station's mapped platforms follow: of the line's surveyed tracks, the one along
    which their outlines come out straightest. None where they are straight already."""
    if max((bend.off_straight(p["pts"]) for p in outlines), default=0) < bend.BENT:
        return None
    uv = [[to_uv(*c) for c in p["pts"]] for p in outlines]
    lo, hi = (f(v for pts in uv for _, v in pts) for f in (min, max))
    colors, best = {r["color"] for r in system["routes"] if r["name"] in st["routes"]}, None
    for t in track_survey(os.path.join(OPEN, "..", "tracks.json")):
        line = [to_uv(x, y) for x, y, _ in t["pts"]]
        near = [p for p in line if abs(p[0]) < 300 and lo - 400 < p[1] < hi + 400]
        if t.get("color") not in colors or len(near) < 4 or near[0][1] > lo and near[-1][1] > lo:
            continue
        sp = bend.spine(near if near[0][1] < near[-1][1] else near[::-1], lo, hi)
        off = max(bend.off_straight([bend.unbend(sp, *c) for c in pts]) for pts in uv)
        if not best or off < best[0]:
            best = (off, sp)
    return bend.settle(best[1], uv) if best else None


def draft(open_id, lid, stop=None, hub=None, meet=None, others=(), shared=None, inside=None, group=GROUP):
    """meet: for a stop of a transfer complex, the point (x, y) its transfer comes from. others: what the complex's
    stops drafted before it fill, [(footprint, z0, z1)] in system.json's frame, which this one keeps clear of.
    shared: the stops of two lines that share each platform, a side each (Queensboro Plaza); the first gives the frame.
    group: how close along the line entrances share a landing.
    inside: for a complex whose inside is known (pipeline/interior.py), its platform levels {stop: z}: only the platforms,
    tracks and boxes are drafted, on their true curve, and the ways between are left to it."""
    again = lambda: draft(open_id, lid, stop, hub, meet, others, shared, inside, group * 1.5)  # with fewer landings, each for more entrances
    cx = json.load(open(os.path.join(OPEN, "complexes", f"{open_id}.json")))
    system = json.load(open(os.path.join(HERE, "..", "web", "public", "data", "system.json")))
    stations = {s["id"]: s for s in system["stations"]}
    stops = [s for s in cx["stops"] if s["gtfs_stop_id"] in stations and stop in (None, s["gtfs_stop_id"])]
    if len(stops) != 1 and not shared:
        raise SystemExit(f"{cx['name']}: {len(stops)} stops; draft each stop of a transfer complex (pipeline/hub.py)")
    if shared:
        stops.sort(key=lambda s: shared.index(s["gtfs_stop_id"]))
    st, mrn, name = stations[stops[0]["gtfs_stop_id"]], stops[0]["station_mrn"], stops[0]["name"]
    if shared:
        st = {**st, "routes": [r for s in shared for r in stations[s]["routes"]]}
    cx_all = cx
    if stop:
        ours, doors = share(cx, stations)[stop]
        cx = {**cx, "osm_platforms": ours, "entrances": doors}
    lib = library.load()
    routes = [r for r in st["routes"] if library.car_key(r, st["id"]) in lib["cars"]["routes"]]
    if not routes:
        raise SystemExit(f"{cx['name']}: no route of {st['routes']} in library/cars.json")
    car = max((library.consist(lib, library.car_key(r, st["id"])) for r in routes), key=lambda c: c["len"] * c["cars"])
    up, el = rules.raised(st), "embankment" if rules.banked(st) else "steel_el"
    # the drawing lines up with the platforms: their mapped axis, where the GTFS shape bends past them
    long = max((p for p in cx.get("osm_platforms", []) if len(p.get("pts", [])) > 2), key=lambda p: p["length_ft"], default=None)
    skew = askew(lie(long["pts"]), st["bearing"]) if long else 0
    bearing = round((st["bearing"] + skew) % 360, 1) if SKEW < abs(skew) < 60 else st["bearing"]
    bearing = north(bearing, st, system)
    to_uv, to_xy = frame((st["x"], st["y"]), bearing), unframe((st["x"], st["y"]), bearing)
    sp = curve(st, system, to_uv, [p for p in cx.get("osm_platforms", []) if len(p.get("pts", [])) > 2]) if inside else None
    if sp:
        straight, back = to_uv, to_xy
        to_uv, to_xy = lambda x, y: bend.unbend(sp, *straight(x, y)), lambda u, v: back(*bend.bent(sp, u, v))
    if inside:
        st = {**st, "z": inside[st["id"]], "levels": [inside[st["id"]]]}
    height = library.v(lib, "platform", f"height.{car['div']}")
    canopy = library.typ(lib, "elevated", "steel_el")["dims"]["canopy_h"]
    # platform to mezzanine: the usual, or as the stop's own machines climb it where that would leave the hall no cover
    climbs = [e["rise_ft"] for e in rules.machines(cx_all).get(st["id"], []) if e.get("rise_ft") and set(rules.landings(e)) in ({"mezzanine_1", "platform"}, {"mezzanine_2", "platform"})]
    over = min(MEZZ_OVER, statistics.median(climbs)) if climbs and not up and -MEZZ_OVER - MEZZ_MIN < st["z"] < -MEZZ_MIN else MEZZ_OVER
    # stair runs as the builder steps them (web/src/station/stairs.js): 7 in risers, 11 in treads, a 5 ft landing
    # every 14 risers (library/circulation.json)
    rule = library.v(lib, "circulation", "stair.rule_1920")
    rise, tread = rule["riser_in"] / 12, rule["tread_in"] / 12
    per, landing = library.v(lib, "circulation", "stair.risers_per_run_max"), library.v(lib, "circulation", "stair.landing_min")
    def stair_run(drop):
        n = max(1, round(drop / rise))
        return math.ceil(n * tread + (math.ceil(n / per) - 1) * landing + 0.49)
    off = car["w"] / 2 + EDGE

    # platforms from the OpenStreetMap outlines, levels from their level tags (higher first)
    outlines = [p for p in cx.get("osm_platforms", []) if len(p.get("pts", [])) > 2 and "PATH" not in p.get("name", "")]
    guests = [p for p in cx.get("osm_platforms", []) if len(p.get("pts", [])) > 2 and "PATH" in p.get("name", "")]
    mrn, fact = station_fact(hub["id"] if hub else lid, st["id"], mrn)
    if fact and FACT_KIND.get(fact["platform"]) == "islands":
        outlines = whole(outlines, to_uv)
    # an outline with no level tag is on the level the others name, where they name one
    tagged = {p["level"] for p in outlines if p.get("level")}
    level = lambda p: p.get("level") or (next(iter(tagged)) if len(tagged) == 1 else "0")
    levels = sorted({level(p) for p in outlines}, key=lambda l: -float(l))
    per_level = [sum(level(p) == l for p in outlines) for l in levels]
    stacked = len(levels) == 2
    shape = [[to_uv(x, y) for x, y, _ in ln] for r in system["routes"] if r["name"] in routes for ln in r["lines"]]
    centre = min((p for ln in shape for p in ln), key=lambda p: abs(p[1]))[0] if shape else 0.0  # the line's u here
    plats, bands = [], [band([to_uv(x, y) for x, y in p["pts"]]) for p in outlines]
    bent = bool(sp) or any(r and r[2] - r[0] > (WIDE if len(bands) > 1 else WIDEST) for r in bands)
    for p, r in zip(outlines, bands):
        r = band([to_uv(x, y) for x, y in p["pts"]], True) if r and bent else r
        k = levels.index(level(p)) if stacked else 0
        z = st["levels"][k] if "levels" in st else st["z"] + LEVEL_DROP * (1 - k if up else -k) * stacked
        plats.append({"rect": r, "z": round(z, 2), "len": p["length_ft"]})
    plats.sort(key=lambda p: (-p["z"], (p["rect"] or [0])[0]))
    def usable():
        many = fact and FACT_KIND.get(fact["platform"]) == "islands" and per_level == [int(fact["platform"][0])]
        if not many and per_level not in ([1], [2], [3], [1, 1], [2, 2]):
            return f"platform outlines per level {per_level}; the templates take one to three, or a pair of levels alike"
        if any(p["rect"] is None for p in plats):
            return "an OpenStreetMap outline runs across the GTFS track bearing"
        if any(p["rect"][2] - p["rect"][0] > (WIDE if len(plats) > 1 else WIDEST) for p in plats) or \
                any(a["z"] == b["z"] and b["rect"][0] < a["rect"][2] for a, b in zip(plats, plats[1:])):
            return f"OpenStreetMap outlines overlap or run wider than {WIDE:.0f} ft"
    why = usable()
    if why:
        plats, stacked = surveyed(st, system, to_uv, fact, car, off), False
        if not plats:
            raise SystemExit(f"{name}: {why}; needs a hand layout")
    rows_ = [[p for p in plats if p["z"] == z] for z in sorted({p["z"] for p in plats}, reverse=True)]  # by level, west to east
    # what kind of station: the station file's sourced facts where there is one (library/stations/<id>.json),
    # else read from the outlines and the service
    passing = rules.passing_routes(st, system, NEAR)
    express_stop = rules.express_stop(st, system, lambda x, y: to_uv(x, y)[1], library.v(lib, "track", "service.skip_stop"))
    if fact:
        kind = FACT_KIND.get(fact["platform"])
        want = {"one-side": (1,), "islands": (len(plats),), "island": (1, 2), "side": (2,), "express": (2,), "island-side": (2,), "stacked": (2,), "local-express": (3,), "stacked-side": (4,)}.get(kind, ())
        if ((kind or "").startswith("stacked") != stacked or len(plats) not in want) and not why:
            again = surveyed(st, system, to_uv, fact, car, off)
            plats, stacked = again or plats, stacked and not again
        if (kind or "").startswith("stacked") != stacked or len(plats) not in want:
            raise SystemExit(f"{name}: the station file says {fact['platform']} and OpenStreetMap maps {len(plats)} outline(s) "
                             f"on {len(levels)} level(s); needs a hand layout")
        if kind == "island" and len(plats) == 2:  # one island mapped as two edges
            plats = [{"rect": [min(p["rect"][i] for p in plats) if i < 2 else max(p["rect"][i] for p in plats) for i in range(4)],
                      "z": plats[0]["z"], "len": max(p["len"] for p in plats)}]
        islands = fact["platform"] == "2 island, stacked"
    else:
        kind = {1: "island", 3: "local-express", 4: "stacked-side"}.get(len(plats)) or ("stacked" if stacked else "express" if express_stop else "side")
        islands = kind == "stacked" and express_stop
    # tracks between two platforms: the station file's count (less any it counts out of service that the MTA no longer
    # surveys), else as many as the gap holds, and two more where
    # routes pass without stopping
    beyond, laid = {"express": 2, "island-side": 1}.get(kind, 0), len(crossings(st, system, to_uv, spare=True))
    between = lambda a, b, least: (max(1, min(fact["tracks"], laid) - beyond) if laid else fact["tracks"] - beyond) if fact else \
        max(least + 2 * bool(passing), round((b["rect"][0] - a["rect"][2] - 2 * off) / SPACING) + 1)

    def spread(a, b, need):
        # move two platforms apart about their middle until the gap holds what runs between them
        d = max(0.0, need - (b["rect"][0] - a["rect"][2])) / 2
        a["rect"][0], a["rect"][2], b["rect"][0], b["rect"][2] = q(a["rect"][0] - d), q(a["rect"][2] - d), q(b["rect"][0] + d), q(b["rect"][2] + d)

    # tracks: beside each platform on the side(s) facing the line. A track no platform serves is an express track
    # (no train, no stop), noted with the routes that pass
    tracks = []
    def track(u, p, d, thru=False):
        tracks.append({"at": q(u), "range": [p["rect"][1], p["rect"][3]], "rail": round(p["z"] - height, 2), "dir": d,
                       **({"express": passing} if thru else {})})
    if kind == "island":
        p = plats[0]
        track(p["rect"][0] - off, p, -1)
        track(p["rect"][2] + off, p, 1)
    elif kind == "one-side":
        # one side platform: every track lies off the edge the survey has them on, and only the nearest stops
        p, at = plats[0], crossings(st, system, to_uv, spare=True) or [0.0]
        s = 1 if sum(at) / len(at) > (p["rect"][0] + p["rect"][2]) / 2 else -1
        for k in range(min(fact["tracks"], laid) or fact["tracks"]):
            track((p["rect"][2] if s > 0 else p["rect"][0]) + s * (off + k * SPACING), p, s, k > 0)
    elif kind == "islands":
        # a terminal of many islands, a track on each face of each
        for a, b in zip(plats, plats[1:]):
            d = max(0.0, 2 * off + SPACING - (b["rect"][0] - a["rect"][2]))
            b["rect"][0], b["rect"][2] = q(b["rect"][0] + d), q(b["rect"][2] + d)
        if not up:  # at grade or in a cut the platforms run on to one concourse across their heads, on the entrances' side
            at = [to_uv(*e["xy"])[1] for e in cx.get("entrances", []) if e.get("xy") and e["type"] in ENTRY]
            head = 3 if sum(at) > 0 else 1
            for p in plats:
                p["rect"][head] = (max if head == 3 else min)(p["rect"][head] for p in plats)
        for p in plats:
            track(p["rect"][0] - off, p, -1)
            track(p["rect"][2] + off, p, 1)
        if not up:  # every track runs the length of the yard, and its train pulls up to the concourse
            for t in tracks:
                t["range"], t["dir"] = [f(p["rect"][i] for p in plats) for f, i in ((min, 1), (max, 3))], 1 if head == 3 else -1
    elif kind in ("side", "express", "island-side"):
        a, b = plats
        wide = lambda p, o: kind == "express" or kind == "island-side" and p["rect"][2] - p["rect"][0] > o["rect"][2] - o["rect"][0]  # an island
        n = between(a, b, 2)
        spread(a, b, 2 * off + (n - 1) * SPACING)
        step = (b["rect"][0] - a["rect"][2] - 2 * off) / max(1, n - 1)
        if wide(a, b):
            track(a["rect"][0] - off, a, -1)
        for k in range(n):
            # side: the outer two stop; express: the islands' inner faces stop too, so only the middle runs through
            tail = k in (0, n - 1)
            track(a["rect"][2] + off + k * step if n > 1 else (a["rect"][2] + b["rect"][0]) / 2, a if k < n / 2 else b, (-1 if k < n / 2 else 1) if kind == "express" else 1 if k == 0 else -1 if k == n - 1 else 0, not tail)
        if wide(b, a):
            track(b["rect"][2] + off, b, 1)
    elif kind == "local-express":
        # a side platform for the local each way, one island between the express tracks
        a, mid, b = plats
        w, c = mid["rect"][2] - mid["rect"][0], (mid["rect"][0] + mid["rect"][2]) / 2
        # three tracks: on the side where the survey lays one, the island and the side platform share it
        at = crossings(st, system, to_uv, spare=True)
        lone = (1 if sum(u > c for u in at) < sum(u < c for u in at) else -1) if fact and fact["tracks"] == 3 else 0
        for p, s in ((a, -1), (b, 1)):  # the sides stand clear of the island
            wide, start = p["rect"][2] - p["rect"][0], c + s * (w / 2 + 2 * off + SPACING * (s != lone))
            if s == lone or s * ((p["rect"][0] if s > 0 else p["rect"][2]) - start) < 0:
                p["rect"][0], p["rect"][2] = (q(start), q(start + wide)) if s > 0 else (q(start - wide), q(start))
        track(a["rect"][2] + off, a, -1)
        if lone != -1:
            track(mid["rect"][0] - off, mid, -1)
        if lone != 1:
            track(mid["rect"][2] + off, mid, 1)
        track(b["rect"][0] - off, b, 1)
    elif kind == "stacked-side":
        # the same two side platforms on each level: locals over expresses, and the tracks the station file counts between
        counts = (fact or {}).get("per_level", (2, 2))
        for (a, b), n in zip(rows_, counts):
            spread(a, b, 2 * off + (n - 1) * SPACING)
        # a lower platform stands far enough under its upper one for the stair between them
        for a, b in zip(*rows_):
            for s in (1, -1):
                i, j = (0, 2) if s > 0 else (2, 0)
                short = STAIR_W + 2 - s * (b["rect"][j] - a["rect"][i])
                if 0 < short <= STAIR_W + 2:
                    b["rect"][0], b["rect"][2] = q(b["rect"][0] + s * short), q(b["rect"][2] + s * short)
        for (a, b), n in zip(rows_, counts):
            step = (b["rect"][0] - a["rect"][2] - 2 * off) / (n - 1)
            for k in range(n):
                track(a["rect"][2] + off + k * step, a if k < n / 2 else b, -1 if k < n / 2 else 1, k not in (0, n - 1))
    else:
        # stacked: one direction per level, a track beside each platform (each side of an island); routes that pass
        # without stopping get an express track beyond the local
        for k, p in enumerate(plats):
            facing = 1 if (p["rect"][0] + p["rect"][2]) / 2 < centre else -1
            u = p["rect"][2] + off if facing > 0 else p["rect"][0] - off
            track(u, p, 1 - 2 * k)
            if islands:
                track(p["rect"][0] - off if facing > 0 else p["rect"][2] + off, p, 1 - 2 * k)
            elif passing and not (fact and fact["tracks"] <= len(plats)):  # (the station file counts every track there)
                track(u + facing * SPACING, p, 1 - 2 * k, True)
    served = {i for i, t in enumerate(tracks) if "express" not in t}

    key = "".join(routes).lower()
    color = next((r["color"] for r in system["routes"] if r["name"] == routes[0]), "#808183")
    layout = {"one-side": "one side platform", "islands": f"{len(plats)} island platforms", "island": "island platform", "side": "side platforms", "express": "two island platforms",
              "stacked": f"stacked levels, {'an island' if islands else 'one platform'} each",
              "island-side": "an island and a side platform",
              "local-express": "side platforms for the locals, an island for the expresses",
              "stacked-side": "side platforms on two levels, locals over expresses"}[kind]
    line = {"name": " ".join(st["routes"]), "routes": routes, "stop": st["id"], "street": name, "station": name,
            "layout": f"{len(tracks)} tracks, {layout}{', elevated' if up else ''}", "color": color, "mrn": mrn,
            "structure": "elevated" if up else "subway", **({"el": el} if up and el != "steel_el" else {})}
    vault = (r := rules.roof(line, lib["tunnel"])) and r["kind"] == "vault" and r
    if vault and "w" in vault.get("size", {}) and len(plats) == 2:  # its walls stand where the published width puts them, about the tracks
        mid, half = (tracks[0]["at"] + tracks[-1]["at"]) / 2, vault["size"]["w"] / 2
        plats[0]["rect"][0], plats[1]["rect"][2] = q(mid - half), q(mid + half)
    on = ends(st, system, to_uv, min(p["rect"][1] for p in plats), max(p["rect"][3] for p in plats))
    if not all(on):
        line["tunnel"] = [300 if k else 0 for k in on]
    src = {
        "gtfs": {"id": "mta-gtfs", "class": "derived", "note": "Placed on the GTFS stop, aligned to its track"},
        "osm": {"id": "osm-platforms", "class": "derived", "note": "Platform outline and level from OpenStreetMap"},
        "est": {"id": "estimate", "class": "estimated", "note": "Drafted by template (pipeline/template.py); not checked against a drawing"},
        "ent": {"id": "mta-entrances", "class": "sourced"},
        "amen": {"id": "mta-amenities", "class": "derived"},
        "ene": {"id": "mta-equipment", "class": "sourced", "note": "MTA Subway Elevator and Escalator Asset Inventory: code, what it links, rise, approximate position"},
    }

    # boxes: one per level, round the platforms and tracks of that level
    shells, rooms = [], []
    for zi, z in enumerate(sorted({p["z"] for p in plats}, reverse=True)):
        on = [p for p in plats if p["z"] == z]
        ts = [t for t in tracks if t["rail"] == round(z - height, 2)]
        us = [c for p in on for c in (p["rect"][0], p["rect"][2])] + [t["at"] + s * (car["w"] / 2 + 1.5) for t in ts for s in (-1, 1)]
        vs = [c for p in on for c in (p["rect"][1], p["rect"][3])]
        shells.append({"id": f"{key}-box{zi or ''}", "line": key, "rect": [q(min(us)), q(min(vs)), q(max(us)), q(max(vs))],
                       "floor": round(z - height - 1.75, 2), "ceil": round(z + (canopy if up else min(BOX_HEAD, over - 1)), 2), "src": ["gtfs", "osm", "est"]})
    for i, p in enumerate(plats):
        edges = ["u0"] * any(t["at"] < p["rect"][0] and abs(t["rail"] - (p["z"] - height)) < 0.01 for t in tracks) + \
                ["u1"] * any(t["at"] > p["rect"][2] and abs(t["rail"] - (p["z"] - height)) < 0.01 for t in tracks)
        rooms.append({"id": f"{key}-p{i}", "name": f"{line['name']} platform" + (f" {i + 1}" if len(plats) > 1 else ""), "line": key,
                      "kind": "platform", "rect": p["rect"], "z": p["z"], "edge": edges, "src": ["gtfs", "osm", "est"]})

    def layout(blurb, entrances, **more):
        family = f"{kind}{', elevated' if up else ''}"
        return {
            "_note": f"Drafted by pipeline/template.py from open complex {open_id} ({family}); edit by hand only to art-direct",
            "template": family,
            "id": lid, "name": name, "blurb": f"{' '.join(st['routes'])} · {st['line']} line, {st['structure'].lower()}. {blurb}",
            "anchor_stop": st["id"], "bearing_deg": bearing, **({"bend": sp} if sp else {}), **({"hub": hub} if hub else {}),
            "frame_note": f"v runs along the track (bearing {bearing}{', and its curve' if sp else ''}). Origin: GTFS stop {st['id']}. Feet.",
            "streets": [], "lines": {key: line, **extra}, "src": src, "shells": shells,
            "rooms": rooms,
            "tracks": [{"id": f"{key}-t{i}", "line": key, "axis": "v", **t, **({} if i in served else {"through": True})} for i, t in enumerate(tracks)] + extra_tracks,
            "equipment": [], "entrances": {"url": "https://data.ny.gov/d/i9wp-a4ja", "retrieved": cx.get("_fetched", ""), "rows": entrances},
            "view": {"short": name}, **more,
        }

    # another railway's platforms inside our box (PATH at 23 St), with a track at each: its own line, its own ways in
    near = [r for r in (band([to_uv(*c) for c in p["pts"]]) for p in guests) if r and any(a["rect"][2] < r[0] and r[2] < b["rect"][0] for a, b in zip(plats, plats[1:]))]
    extra, extra_tracks = {}, []
    if len(near) == 2:
        a, b = sorted(near)
        z, half = plats[0]["z"], car["w"] / 2 + 1.5
        extra["path"] = {"name": "PATH", "routes": [], "street": name, "station": "23rd Street" if name == "23 St" else name, "layout": "2 tracks, side platforms", "color": library.v(lib, "track", "path.color"), "structure": "subway"}
        for i, (r, u, d) in enumerate(((a, a[2] + off, -1), (b, b[0] - off, 1))):
            extra_tracks.append({"id": f"path-t{i}", "line": "path", "axis": "v", "at": q(u), "range": [r[1], r[3]], "rail": round(z - height, 2), "dir": d})
            rooms.append({"id": f"path-p{i}", "name": f"PATH platform {i + 1}", "line": "path", "kind": "platform", "rect": r, "z": z, "edge": ["u1" if d < 0 else "u0"], "closed": True, "src": ["osm", "est"]})
        shells.append({"id": "path-box", "line": "path", "rect": [a[0], min(a[1], b[1]), b[2], max(a[3], b[3])], "floor": round(z - height - 1.75, 2), "ceil": round(z + BOX_HEAD, 2), "src": ["osm", "est"]})
    if inside:  # a box's roof stays under whatever another level lays over it
        from shapely.geometry import Polygon
        for s in shells:
            g = Polygon(bend.outline(s["rect"], to_xy))
            s["ceil"] = round(min([s["ceil"]] + [lo - 0.2 for f, lo, _ in others if lo > s["floor"] + 8 and f.intersects(g)]), 2)
        return layout("Drafted from open data: OpenStreetMap platforms, stairs and MTA entrances.", [])

    # entrances, grouped by where they meet the line; each group lands in one place with its own fare array:
    #   a station house entrance    a building at street level over the platforms (subway)
    #   room over (or under) them   a mezzanine across the box, centred on the group
    #   no room                     a fare room beside the top platform, at platform level
    ents = [(i, e, *to_uv(*e["xy"])) for i, e in enumerate(e for e in cx.get("entrances", []) if e.get("xy") and e["type"] in ENTRY)]
    rows = [[e["type"], e["lat"], e["lon"]] for _, e, _, _ in ents]
    if not ents and not meet:
        raise SystemExit(f"{name}: no stair or station-house entrance in the MTA data; needs a hand layout")
    top_z = (max if not up else min)(p["z"] for p in plats)
    tops = [r for r in rooms if r["kind"] == "platform" and r["line"] == key and r["z"] == top_z]
    lows = [r for r in rooms if r["kind"] == "platform" and r["line"] == key and r["z"] != top_z]
    import machines  # (it takes its stair sizes from here)
    machine = [e for s in shared or [st["id"]] for e in rules.machines(cx_all).get(s, [])]
    told = (fact or {}).get("elevators", {})  # where a source says an elevator stops, which the MTA's list of its landings leaves unclear
    machine = [{**e, **{k: v for k, v in told[e["code"]].items() if k in ("links", "incline")}} if e["code"] in told else e for e in machine]
    # halls at the levels their machines climb to, where those are on record; else the usual way over or under the platforms
    deep = not up and -top_z >= DEEP
    named = machines.halls(machine, deep)
    on_record = [(z, []) for z in st["halls"]] if "halls" in st else [rules.hall_level(cx_all, st["id"], n, top_z) if n else None for n in named]
    if "halls" in st:
        src["est"]["note"] += "; its halls' levels are its station plan's"
    low_z = on_record[1][0] if len(named) > 1 and on_record[1] else round(top_z + MEZZ_OVER, 2)
    rec, low_rec = on_record[0], len(named) > 1 and on_record[1]
    if rec and len(named) > 1 and rec[0] - low_z < rules.HALL_ROOM:
        rec = None
    mz_z = rec[0] if rec else round(max(top_z - MEZZ_UNDER, min(MEZZ_MIN, top_z - MEZZ_SNUG)) if up else top_z + over, 2) if up or -top_z < DEEP else -SHALLOW
    if any(x and x[1] for x in (rec, low_rec)):
        src["ene"]["note"] += f"; halls at the levels the rises of {', '.join(sorted({*(rec or (0, []))[1], *(low_rec or (0, []))[1]}))} put them"
    level_fare = fact and fact.get("fare") == "platform level"  # its article's word beats what its depth has room for
    island = all(len(p["edge"]) == 2 for p in tops)
    has_mz = not level_fare and (bool(rec) or (mz_z >= (MEZZ_LOW if island and el != "embankment" else MEZZ_MIN) if up else mz_z <= -MEZZ_MIN or over < MEZZ_OVER))
    under = top_z - height - 1.75 - 1.5  # the underside of the deck: what a station house in an embankment has over its floor
    box = [min(s["rect"][0] for s in shells), min(s["rect"][1] for s in shells), max(s["rect"][2] for s in shells), max(s["rect"][3] for s in shells)]
    off = lambda u, v: math.hypot(max(box[0] - u, 0, u - box[2]), max(box[1] - v, 0, v - box[3]))
    # (or its passage: 190 St to Bennett Av)
    far = FAR + (-top_z * INCLINE if -top_z >= DEEP and not up else 0)  # an escalator to a deep station starts that much further off
    lint = [f"entrance {i + 1}: the MTA point lies {off(u, v):.0f} ft from the platforms (a passage, or a misfiled record); not drawn"
            for i, _, u, v in ents if off(u, v) > far]
    ents = [x for x in ents if off(*x[2:]) <= far]
    if not ents and not meet:
        raise SystemExit(f"{name}: every entrance is more than {far:.0f} ft from the platforms; needs a hand layout")
    # side platforms with their turnstiles beside them share no hall: each platform's entrances are grouped, and given halls, on their own
    near = lambda x: min(tops, key=lambda t: abs((t["rect"][0] + t["rect"][2]) / 2 - x[2]))
    apart = not has_mz and not meet and len(tops) > 1 and all(len(t["edge"]) == 1 for t in tops) and not any(e["type"] == "Station House" for _, e, *_ in ents) and \
        all(any(near(x) is t for x in ents) for t in tops)
    groups = []
    for x in [] if apart else sorted(ents, key=lambda x: x[3]):
        if groups and x[3] - groups[-1][-1][3] <= group:
            groups[-1].append(x)
        else:
            groups.append([x])
    def split(g, reach):  # no more of them to a hall than its own length and a flight off each end reach, parted at the widest gap
        if g[-1][3] - g[0][3] <= reach:
            return [g]
        k = max(range(1, len(g)), key=lambda k: g[k][3] - g[k - 1][3])
        return split(g[:k], reach) + split(g[k:], reach)
    for t in tops if apart else []:
        groups += split(sorted((x for x in ents if near(x) is t), key=lambda x: x[3]), (MEZZ_DEPTH + 2 * stair_run(abs(top_z))) * group / GROUP)
    # two landings that would run into each other are one; a deep station's halls and stairs reach further
    two = len(named) > 1 and has_mz and mz_z - low_z > (rules.HALL_ROOM if rec and low_rec else HALLS)
    named = named if two else machines.halls(machine, False)
    drop = abs(mz_z - top_z) - (low_z - top_z if two else 0)
    reach = 2 * (stair_run(drop) + stair_run(low_z - top_z) + MEZZ_DEPTH) if len(named) > 1 else stair_run(drop) if has_mz else 0
    middle = lambda g: min(max(sum(v for *_, v in g) / len(g), box[1] + MEZZ_DEPTH / 2), box[3] - MEZZ_DEPTH / 2)
    k = 1
    while k < len(groups):
        if near(groups[k][0]) is near(groups[k - 1][0]) and middle(groups[k]) - middle(groups[k - 1]) < MEZZ_DEPTH + LANDING + reach if apart else middle(groups[k]) - middle(groups[k - 1]) < MEZZ_DEPTH + LANDING + reach:
            groups[k - 1] += groups.pop(k)
            k = max(1, k - 1)
        else:
            k += 1
    if not groups:
        groups = [[]]  # no way in of its own: one landing, where the transfer arrives
    fare = cx.get("fare", {}).get("by_station", {}).get(mrn, {})
    edges = {}      # fare room -> the edges of the platform it stands past the end of
    landings = []   # (room, paid side: +1/-1 along v or along u, axis of the fare line)

    feet = [(g.buffer(-1), a, b) for g, a, b in others]
    def blocked(rect, z0, z1, axis="v", d=1, n=8):
        """Whether a room (z0 to z1), or a stair leaving z0 for z1 along axis, runs into what the hub's other stops fill."""
        from shapely.geometry import Polygon
        if not feet:
            return False
        k0 = 0 if axis == "u" else 1
        for i in range(n):
            a, b = rect[k0] + (rect[k0 + 2] - rect[k0]) * i / n, rect[k0] + (rect[k0 + 2] - rect[k0]) * (i + 1) / n
            c = [a, rect[1], b, rect[3]] if axis == "u" else [rect[0], a, rect[2], b]
            t = (i + 0.5) / n if (d or 1) > 0 else 1 - (i + 0.5) / n
            lo, hi = (z0 + (z1 - z0) * t - 1, z0 + (z1 - z0) * t + 8) if d is not None else (z0, z1)
            g = Polygon([to_xy(c[0], c[1]), to_xy(c[2], c[1]), to_xy(c[2], c[3]), to_xy(c[0], c[3])])
            if any(lo < zb and za < hi and g.intersects(p) for p, za, zb in feet):
                return True
        return False

    def stair(id_, name, axis, at, d, across, z_at, z_end, src, room=(-math.inf, math.inf), force=True, more=()):
        """A stair leaving the line axis = at (at height z_at) and running d (+1/-1) along axis until it reaches z_end,
        moved across (within room) clear of the stairs already drawn; None if there is no clear place and not force."""
        run = stair_run(abs(z_end - z_at))
        lo, hi = sorted((at, at + d * run))
        rect = lambda c: [q(lo), q(c - STAIR_W / 2), q(hi), q(c + STAIR_W / 2)] if axis == "u" else [q(c - STAIR_W / 2), q(lo), q(c + STAIR_W / 2), q(hi)]
        taken = [r["rect"] for r in (*rooms, *more) if r.get("ramp")] + \
            [[r["rect"][0] - 60, r["door"] - 6, r["rect"][2] + 60, r["door"] + 6] for r in rooms if "door" in r and not src]  # street stairs leave the transfer's doorways free
        tries = [across + k * (STAIR_W + 1) * sgn for k in range(12) for sgn in ((1, -1) if k else (1,))]
        clear = [c for c in tries if room[0] + STAIR_W / 2 <= c <= room[1] - STAIR_W / 2 and not any(overlap(rect(c), t) for t in taken)
                 and not blocked(rect(c), z_at, z_end, axis, d)]
        # each with floor of its own to step off onto: two do not land on one corner, where there is another place
        off = lambda x, ax, at, d: [min(at, at - d * LANDING), x[1], max(at, at - d * LANDING), x[3]] if ax == "u" else [x[0], min(at, at - d * LANDING), x[2], max(at, at - d * LANDING)]
        lands = [off(m["rect"], a, m["rect"][k + 2 * (dd < 0)], dd) for m in more for a in [m["ramp"]["axis"]] for k in [0 if a == "u" else 1] for dd in [1 if m["ramp"]["z1"] > m["ramp"]["z0"] else -1]]
        free = next((c for c in clear if not any(overlap(off(rect(c), axis, at, d), t) for t in lands)), next(iter(clear), None))
        if free is None and not force:
            return None
        z0, z1 = (z_at, z_end) if d > 0 else (z_end, z_at)
        return {"id": id_, "name": re.sub("^(Street s|S)tair", "Emergency stair", name) if abs(z_end - z_at) > CLIMB else name, "line": key, "kind": "stair", "rect": rect(across if free is None else free), "ramp": {"axis": axis, "z0": z0, "z1": z1}, "src": src}

    def street_stairs(land, es, unpaid, doorway=0):
        """Each entrance's stair from the street to land, on the unpaid part of land's edge: beside it (along u) when
        the entrance is beside it, else off its unpaid end (along v); the first of those with room, never out over
        the tracks. The unpaid end grows until every stair has its place. An entrance left without is noted, not drawn.
        doorway: the turnstiles stand in the way to the platform, on this side along u (+1/-1), so the room is unpaid up
        to them and no stair comes down across their line."""
        if abs(land["z"]) < 1:  # a station house, or a landing at grade: the street walks straight in
            for i, *_ in es:
                land.setdefault("entrance", i)
            return
        first, line = list(land["rect"]), (land["rect"][1] + land["rect"][3]) / 2
        def head(x):  # where it comes up
            (a, b, c, e), k = x["rect"], x["ramp"]["z1"] > x["ramp"]["z0"]
            return ((c if k else a), (b + e) / 2) if x["ramp"]["axis"] == "u" else ((a + c) / 2, e if k else b)
        def hits(x):  # it would cross a track at train height, off the end of an island between two
            zs = x["ramp"]["z0"], x["ramp"]["z1"]
            at = lambda u: zs[0] + (zs[1] - zs[0]) * (u - x["rect"][0]) / (x["rect"][2] - x["rect"][0]) if x["ramp"]["axis"] == "u" else min(zs)
            return any(x["rect"][0] < t["at"] < x["rect"][2] and -8 < at(t["at"]) - t["rail"] < height + 12 for t in tracks if len(edges.get(land["id"], ())) == 2)
        def place(grown):
            r = [first[0], q(first[1] - grown * (unpaid < 0)), first[2], q(first[3] + grown * (unpaid > 0))]
            half = (r[1], r[3]) if doorway else (r[1], line - LANDING) if unpaid < 0 else (line + LANDING, r[3])
            across = (r[0] + GATE * (doorway < 0), r[2] - GATE * (doorway > 0))
            got, left = [], []
            for i, e, u, v in es:
                toward = 1 if u > (r[0] + r[2]) / 2 else -1
                side = lambda s: stair("", f"Street stair {i + 1}", "u", r[2] if s > 0 else r[0], s, min(max(v, half[0] + STAIR_W / 2), half[1] - STAIR_W / 2), land["z"], 0, [], half, False, got)
                end = lambda way=unpaid: stair("", f"Street stair {i + 1}", "v", r[3] if way > 0 else r[1], way, min(max(u, across[0] + STAIR_W / 2), across[1] - STAIR_W / 2), land["z"], 0, [], across, False, got)
                beside = u < r[0] or u > r[2]
                tries = ([lambda: side(toward)] if beside else []) + [end, lambda: side(toward), lambda: side(-toward)]
                fits = (x for x in (t() for t in tries + ([lambda: end(-unpaid)] if doorway else [])) if x and not overlap(x["rect"], box) and not hits(x))
                # beside a platform both ends of the room are unpaid: the way that comes up nearest the entrance's own place
                new = min(fits, key=lambda x: math.dist(head(x), (u, v)), default=None) if doorway else next(fits, None)
                if new:
                    got.append({**new, "id": f"e{i}", "src": ["ent", "est"], "entrance": i})
                else:
                    left.append(i)
            return r, got, left
        def room_to(grown):
            new = place(grown)[0]
            new = [new[0], new[1] if unpaid < 0 else first[3], new[2], first[1] if unpaid < 0 else new[3]]
            span = lambda r: sorted((r["ramp"]["z0"], r["ramp"]["z1"])) if r.get("ramp") else (r["z"], r["z"])
            return not blocked(new, land["z"] - 1, land["z"] + 10, d=None) and not any(
                r is not land and overlap(r["rect"], new) and span(r)[0] < land["z"] + 9 and span(r)[1] > land["z"] - 9 for r in rooms)
        best = place(0)
        for grown in range(7, GROW + 1, 7):
            if not best[2] or not room_to(grown):
                break
            best = min(best, place(grown), key=lambda x: len(x[2]))
        land["rect"], got, left = best
        rooms.extend(got)
        for i in left:
            lint.append(f"entrance {i + 1}: no room left for its stair at the {land['name'].lower()}; not drawn")

    for g, es in enumerate(groups):
        row = [x for x in groups if not apart or near(x[0]) is near(es[0])]
        tag = ("s", "n")[row.index(es)] if len(row) == 2 else str(row.index(es) + 1) if len(row) > 2 else ""
        side = {"s": "South", "n": "North"}.get(tag, f"Entrance {tag}" if tag else "")
        v_mid = sum(v for *_, v in es) / len(es) if es else to_uv(*meet)[1]
        v_c = min(max(v_mid, box[1] + MEZZ_DEPTH / 2), box[3] - MEZZ_DEPTH / 2)
        # the paid side faces the platforms' longer run from here, unless the entrances sit off that end
        d = 1 if v_mid < v_c - 1 else -1 if v_mid > v_c + 1 else (1 if v_c < (box[1] + box[3]) / 2 else -1)
        house = any(e["type"] == "Station House" for _, e, *_ in es) and (el == "embankment" and not has_mz and under >= HOUSE_LOW if up else not meet and top_z <= -1 and not (
            -top_z >= DEEP and any("mezzanine" in l for e in machine if e["kind"] == "escalator" for l in rules.landings(e))))  # escalators to a deep stop go by its halls
        # a mezzanine moves along the platforms until neither it nor its stairs run into another line of the hub
        if has_mz and not house and feet:
            spots = []
            for mz_z, k in ((z, k) for z in dict.fromkeys((mz_z, *([low_z] if two else []), round(top_z + MEZZ_OVER, 2))) for k in range(int(box[3] - box[1]) // 10)):
                run = stair_run(abs(mz_z - top_z))
                for sg in (1, -1):
                    for dd in (d, -d):
                        c = v_c + sg * k * 10
                        a = c + dd * MEZZ_DEPTH / 2
                        if not (box[1] + MEZZ_DEPTH / 2 <= c <= box[3] - MEZZ_DEPTH / 2 and tops[0]["rect"][1] <= a + dd * run <= tops[0]["rect"][3]):
                            continue
                        taken = [box[0], c - MEZZ_DEPTH / 2 - (run if dd < 0 else LANDING), box[2], c + MEZZ_DEPTH / 2 + (run if dd > 0 else LANDING)]
                        if any(overlap(taken, r["rect"]) for r in rooms if r["kind"] != "platform" and "entrance" not in r):
                            continue  # nor into the landings already drawn
                        if blocked([box[0], c - MEZZ_DEPTH / 2, box[2], c + MEZZ_DEPTH / 2], mz_z - 1, mz_z + 10, d=None) or any(
                                blocked([(p["rect"][0] + p["rect"][2]) / 2 - 3, min(a, a + dd * run), (p["rect"][0] + p["rect"][2]) / 2 + 3, max(a, a + dd * run)], mz_z, p["z"], d=dd) for p in tops):
                            continue
                        spots.append((c, dd))
                if spots:
                    break
            if not spots and len(groups) > 1:
                return again()
            if not spots:
                raise SystemExit(f"{name}: no place for a mezzanine clear of the hub's other lines; needs a hand layout")
            v_c, d = spots[0]
        # riders go down from a deep house by its elevators alone, to a hall over the platforms
        sunk = house and -top_z - MEZZ_OVER > CLIMB and any(e["kind"] == "elevator" for e in machine)
        away = [x for x in es if sunk and off(*x[2:]) > FAR]  # and out by a passage from there to an entrance far off
        es = [x for x in es if x not in away]
        if house and not sunk:  # its stairs need platform to land on: a deep station's house stands back from the end for them
            need = stair_run(abs(top_z)) + MEZZ_DEPTH / 2
            lo, hi = max(p["rect"][1] for p in tops) + need, min(p["rect"][3] for p in tops) - need
            v_c = min(v_c, hi) if d > 0 else max(v_c, lo)
        if house or has_mz:
            z = 0 if house else mz_z
            us = [u for _, _, u, _ in es] if house else []
            rect = [q(min([box[0]] + [u - HOUSE / 2 for u in us])), q(v_c - MEZZ_DEPTH / 2), q(max([box[2]] + [u + HOUSE / 2 for u in us])), q(v_c + MEZZ_DEPTH / 2)]
            land = {"id": f"{key}-{'house' if house else 'mz'}{tag}", "name": " ".join(filter(None, (side, "station house" if house else "mezzanine"))).capitalize(),
                    "line": key, "kind": "mezzanine", "rect": rect, "z": z, "ceil": round(min(HOUSE_HEAD, under) if up else HOUSE_HEAD, 2) if house else 9, "shell": True, "src": ["est"],
                    **({"door": q(v_c + d * MEZZ_DEPTH / 4)} if meet else {})}  # where along v a transfer may leave: the paid half
            rooms.append(land)
            last = land  # the hall over the platforms, whose far end their stairs leave from
            if sunk:
                land["hall"] = "street"
                if t := rules.house_type(lib, st["id"]):
                    land["house"] = t
                last = {"id": f"{key}-low{tag}", "name": " ".join(filter(None, (side, "lower mezzanine"))).capitalize(), "line": key, "kind": "mezzanine",
                        "rect": [q(box[0]), rect[1], q(box[2]), rect[3]], "z": low_z, "ceil": 9, "shell": True, "src": ["est"], "hall": len(named) - 1}
                rooms.append(last)
                for i, _, u, v in away:
                    b, c = last["rect"], v_c - d * MEZZ_DEPTH / 4  # off the hall's unpaid half
                    s, out = (1, b[2]) if u > b[2] else (-1, b[0])
                    along = lambda x0, x1: [q(min(x0, x1)), q(c - UNDERPASS / 2), q(max(x0, x1)), q(c + UNDERPASS / 2)]
                    hill = lib["heights"].get("hills", {}).get(st["id"], {}).get(str(i))
                    door, foot = round(hill[-1][1] - hill[0][1], 2) if hill else last["z"], u - s * 4 * LANDING
                    slope = abs(door - last["z"]) / max(1, abs(foot - out))
                    if 0.01 < slope <= RAMP:  # the street out there lies lower than the station's: the passage climbs to it
                        src["hill"] = {"id": "usgs-3dep", "class": "sourced", "note": "The ground at each end, from the survey"}
                        rooms.append({"id": f"{key}-way{i}-ramp", "name": f"Ramp to entrance {i + 1}", "line": key, "kind": "ramp", "rect": along(out, foot), "src": ["ent", "hill", "est"],
                                      "ramp": {"axis": "u", **dict(zip(("z0", "z1"), (last["z"], door)[::s]))}})
                        rooms.append({"id": f"{key}-way{i}", "name": f"Entrance {i + 1}, below the hill", "line": key, "kind": "passage", "z": door, "ceil": 8, "shell": True, "src": ["ent", "hill", "est"], "entrance": i, "rect": along(foot, u)})
                        continue
                    rooms.append({"id": f"{key}-way{i}", "name": f"Passage to entrance {i + 1}", "line": key, "kind": "passage", "z": last["z"], "ceil": 8, "shell": True, "src": ["ent", "est"], "entrance": i,
                                  "rect": [b[2], q(c - UNDERPASS / 2), q(u), q(c + UNDERPASS / 2)] if u > b[2] else [q(u), q(c - UNDERPASS / 2), b[0], q(c + UNDERPASS / 2)]})
            if vault and len(named) > 1 and not house and machine and all(e["kind"] == "elevator" for e in machine):
                # riders come down by elevator alone, to a bridge across the open vault; its emergency stair is not drawn
                gap = 0.5 * (low_z < top_z + BOX_HEAD)  # ft: one below the vault's springing stands clear of its walls
                last = {"id": f"{key}-low{tag}", "name": " ".join(filter(None, (side, "footbridge"))).capitalize(), "line": key, "kind": "mezzanine",
                        "rect": [rect[0] + gap, rect[1], rect[2] - gap, rect[3]], "z": low_z, "ceil": 9, "shell": True, "src": ["est"], "hall": 1}
                rooms.append(last)
            elif two and not house and z > low_z:
                # a second hall, from under the first to beyond the foot of the flight between them, whichever way has room
                low, run = low_z, stair_run(z - low_z)
                for dd in (d, -d):
                    start, head = (rect[1], rect[3])[::dd]
                    tip = head + dd * (run + MEZZ_DEPTH)
                    span = [rect[0], q(min(start, tip)), rect[2], q(max(start, tip))]
                    if min(span[1], tip - stair_run(low - top_z)) < box[1] or max(span[3], tip + stair_run(low - top_z)) > box[3] or blocked(span, low - 1, low + 10, d=None) or \
                            any(overlap(span, r["rect"]) for r in rooms if r["kind"] != "platform" and r is not land):
                        continue
                    d, last = dd, {"id": f"{key}-low{tag}", "name": " ".join(filter(None, (side, "lower mezzanine"))).capitalize(), "line": key, "kind": "mezzanine",
                                   "rect": span, "z": low, "ceil": 9, "shell": True, "src": ["est"], "hall": 1}
                    rooms += [last, stair(f"{land['id']}-low", "Stair down to the lower mezzanine", "v", head, d, (rect[0] + rect[2]) / 2, z, low, ["est"])]
                    break
            # the turnstiles stand in the lowest hall the street has a machine of its own to
            direct = sunk or last is not land and any({machines.level(l, named) for l in rules.landings(e)} == {"street", 1} for e in machine)
            landings.append((last if direct else land, d, "u", es)) if es else None
            for j, p in enumerate(tops if abs(z - top_z) >= 1 else []):  # (a house beside platforms at grade: no stair)
                cu = (p["rect"][0] + p["rect"][2]) / 2
                rooms.append(stair(f"{land['id']}-st{j}", f"Stair {'up' if up else 'down'} to {p['name']}", "v",
                                   last["rect"][3] if d > 0 else last["rect"][1], d, cu, last["z"], p["z"], ["est"]))
            street_stairs(land, es, -d)
        elif es and kind == "islands":
            s = 1 if head == 3 else -1
            rect = [box[0], box[3] if s > 0 else q(box[1] - MEZZ_DEPTH), box[2], q(box[3] + MEZZ_DEPTH) if s > 0 else box[1]]
            land = {"id": f"{key}-hall", "name": "Concourse", "line": key, "kind": "mezzanine", "rect": rect, "z": top_z, "ceil": 9, "shell": True, "src": ["est"]}
            rooms.append(land)
            landings.append((land, -s, "u", es))
            street_stairs(land, es, s)
        elif es:
            # a fare room beside each top platform, on its side away from the tracks (or past its end for an island),
            # fed by the entrances nearest it; a platform none is nearest borrows one from a platform with two
            own = {t["id"]: [x for x in es if near(x) is t] for t in tops}
            for t in tops:
                rich = max(own.values(), key=len)
                if not apart and not own[t["id"]] and len(rich) > 1:
                    x = min(rich, key=lambda x: abs((t["rect"][0] + t["rect"][2]) / 2 - x[2]))
                    rich.remove(x); own[t["id"]].append(x)
            for j, p in enumerate(tops):
                if not own[p["id"]]:
                    continue
                pr = p["rect"]
                tracks_lo = "u0" in p["edge"]
                if p["edge"] == ["u0", "u1"] or not p["edge"]:
                    lo_v = v_c < (pr[1] + pr[3]) / 2
                    rect = [pr[0], q(pr[1] - MEZZ_DEPTH) if lo_v else pr[3], pr[2], pr[1] if lo_v else q(pr[3] + MEZZ_DEPTH)]
                    fl = ("u", 1 if lo_v else -1)
                else:
                    c = min(max(v_c, pr[1]), pr[3])  # at least half beside its own platform, where the two are staggered
                    rect = [pr[2], q(c - MEZZ_DEPTH / 2), q(pr[2] + FARE_W), q(c + MEZZ_DEPTH / 2)] if tracks_lo else \
                           [q(pr[0] - FARE_W), q(c - MEZZ_DEPTH / 2), pr[0], q(c + MEZZ_DEPTH / 2)]
                    fl = ("v", -1 if tracks_lo else 1)
                mine = own[p["id"]]
                land = {"id": f"{key}-fare{tag}{j if len(tops) > 1 else ''}", "name": " ".join(filter(None, (side, "fare control"))).capitalize(),
                        "line": key, "kind": "mezzanine", "rect": rect, "z": p["z"], "ceil": 9, "shell": True, "src": ["est"]}
                if len(groups) > 1 and any(overlap(rect, r["rect"]) and (r.get("ramp") or abs(r["z"] - p["z"]) < 9) for r in rooms if r["kind"] == "mezzanine" or "entrance" in r):
                    return again()
                rooms.append(land)
                edges[land["id"]] = p["edge"]
                landings.append((land, fl[1], fl[0], mine))
                street_stairs(land, mine, -fl[1] if fl[0] == "u" else 1 if v_mid >= v_c else -1, fl[1] if fl[0] == "v" else 0)
        # stacked: stairs from the top level to each level below, either side of the landing (and clear of its own stairs)
        clear = MEZZ_DEPTH / 2 + LANDING + (stair_run(abs((0 if house else mz_z) - top_z)) if has_mz or house else 0)
        for j, p in enumerate(lows):
            t = next(t for t in tops if overlap(t["rect"], p["rect"]))
            lo, hi = max(t["rect"][0], p["rect"][0]), min(t["rect"][2], p["rect"][2])
            for k, dd in enumerate((-1, 1)):
                down = stair(f"{key}-lv{tag}{j}{k}", f"Stair to {p['name']}", "v", v_c + dd * clear, dd, (lo + hi) / 2, top_z, p["z"], ["est"], (lo, hi), False)
                if down and max(t["rect"][1], p["rect"][1]) <= down["rect"][1] and down["rect"][3] <= min(t["rect"][3], p["rect"][3]):  # on both platforms
                    rooms.append(down)
    # a lower platform no landing's stair found room to is reached from anywhere along the one above it
    for p in lows:
        t = next(t for t in tops if overlap(t["rect"], p["rect"]))
        u0, u1, v0, v1 = max(t["rect"][0], p["rect"][0]), min(t["rect"][2], p["rect"][2]), max(t["rect"][1], p["rect"][1]), min(t["rect"][3], p["rect"][3])
        if not any(r.get("ramp") and overlap(r["rect"], p["rect"]) and p["z"] in (r["ramp"]["z0"], r["ramp"]["z1"]) for r in rooms):
            mid = (v0 + v1) / 2
            tries = (stair(f"{key}-lv{p['id'][len(key) + 1:]}", f"Stair to {p['name']}", "v", mid + s * k * 10, dd, (u0 + u1) / 2, top_z, p["z"], ["est"], (u0, u1), False)
                     for k in range(int(v1 - v0) // 20) for s in (1, -1) for dd in (1, -1))
            # with floor to stand on between it and the flights that land on the upper platform
            others = [r["rect"] for r in rooms if r.get("ramp") and t["z"] in (r["ramp"]["z0"], r["ramp"]["z1"])]
            down = next((s for s in tries if s and v0 <= s["rect"][1] and s["rect"][3] <= v1
                         and not any(overlap([u0, s["rect"][1] - LANDING, u1, s["rect"][3] + LANDING], o) for o in others)), None)
            if down:
                rooms.append(down)
    # a station whose plan was read has that plan's halls and stairs instead
    plan, gates = read.file(st["id"]), {}
    if plan:
        drawn, landings, gates = read.rooms(plan, [r for r in rooms if r["kind"] == "platform"], key, stair_run)
        rooms[:] = [r for r in rooms if r["kind"] == "platform"] + drawn
        src["plan"] = read.source(plan)
    # a platform no landing feeds is reached by a passage under the tracks, from every platform of its level
    # (so is a level no entrance of its own reaches, in a hub: the transfer comes in there)
    beside = {p["id"] for l in landings for p in tops if l[0]["rect"][0] <= p["rect"][2] + 0.1 and p["rect"][0] <= l[0]["rect"][2] + 0.1}
    if not up and not has_mz and (meet or not any(l[0]["z"] != top_z for l in landings) and (not landings or len(beside) < len(tops))):
        z = round(top_z - height - 1.75 - 1.5 - 9, 2)
        run, want = stair_run(top_z - z), to_uv(*meet)[1] if meet else (box[1] + box[3]) / 2
        lo, hi = max(p["rect"][1] for p in tops) + UNDERPASS, min(p["rect"][3] for p in tops) - UNDERPASS
        want = min(max(want, lo), hi)
        spots = [(c, dd) for k in range(int(hi - lo) // 10) for c in (want + 10 * k, want - 10 * k) for dd in (1, -1)
                 if lo <= min(c, c + dd * (run + UNDERPASS / 2)) and max(c, c + dd * (run + UNDERPASS / 2)) <= hi
                 and not blocked([box[0] - UNDERPASS, c - UNDERPASS / 2, box[2] + UNDERPASS, c + UNDERPASS / 2], z - 1, z + 9, d=None)
                 and not any(overlap(r["rect"], [box[0], min(c - UNDERPASS, c + dd * run), box[2], max(c + UNDERPASS, c + dd * run)]) for r in rooms if r.get("ramp"))]
        if not spots:
            raise SystemExit(f"{name}: no place for a passage under the tracks; needs a hand layout")
        c, dd = min(spots, key=lambda x: abs(x[0] - want))
        rooms.append({"id": f"{key}-under", "name": "Passage under the tracks", "line": key, "kind": "passage",
                      "rect": [box[0], q(c - UNDERPASS / 2), box[2], q(c + UNDERPASS / 2)], "z": z, "ceil": 8, "shell": True, "src": ["est"],
                      **({"door": q(c)} if meet else {})})
        for j, p in enumerate(tops):
            rooms.append(stair(f"{key}-under-st{j}", f"Stair up to {p['name']}", "v", c + dd * UNDERPASS / 2, dd, (p["rect"][0] + p["rect"][2]) / 2, z, top_z, ["est"]))
        beside = {p["id"] for p in tops}
    # every top platform needs a way in: a landing over it, a fare room of its own, or that passage
    fed = {r["id"] for r in rooms if r["kind"] == "platform"} if any(l[0]["z"] != top_z for l in landings) else \
        beside | ({p["id"] for p in tops} if has_mz else set())
    if any(p["id"] not in fed for p in tops):
        raise SystemExit(f"{name}: a platform has no entrance of its own in the MTA data (a crossunder?); needs a hand layout")
    # fare arrays: turnstiles shared out over the landings; the line runs across each landing, half its first depth from its paid end
    n_turn = fare.get("turnstile") or 2 * len(landings)
    dims = {t["id"]: t.get("dims") for t in lib["typology"]["families"]["fare_control"]["types"]}
    for k, (land, paid, axis, es) in enumerate(landings):
        r = land["rect"]
        if land["id"] in gates:  # its line as the plan has it
            at, a, b = gates[land["id"]]
            r = [at - 1, a, at + 1, b]
        turn = max(1, n_turn // len(landings) + (k < n_turn % len(landings)))
        fits = int(((r[2] - r[0] if axis == "u" else r[3] - r[1]) - 2 - dims["emergency_gate"]["w"]) / dims["turnstile"]["pitch"])
        crowd, turn = turn > fits, max(1, min(turn, fits))
        at, frm = (q(r[3] - MEZZ_DEPTH / 2 if paid > 0 else r[1] + MEZZ_DEPTH / 2), r[0] + 1) if axis == "u" else (at, r[1] + 1) if land["id"] in gates else (r[0] + 1 if paid < 0 else r[2] - 1, r[1] + 1)
        if axis == "u" and land["id"] not in gates:  # room to step off a stair that comes in at the side, before the first gate
            foot = [any("entrance" in x and x.get("ramp", {}).get("axis") == "u" and abs(x["rect"][2 - 2 * k] - r[2 * k]) < 0.6 and r[1] - 0.1 < x["rect"][3] and x["rect"][1] < r[3] + 0.1 for x in rooms) for k in (0, 1)]
            lo, hi = r[0] + 1 + RUNOFF * foot[0], r[2] - 1 - RUNOFF * foot[1] - turn * dims["turnstile"]["pitch"] - dims["emergency_gate"]["w"]
            frm = lo if lo <= hi else frm
        if axis == "v" and land["id"] not in gates:  # beside a platform that starts or ends along the room, the gates open onto it, not onto the wall past its end
            on = [p["rect"] for p in rooms if p["kind"] == "platform" and abs(p["z"] - land["z"]) < 1 and abs(p["rect"][2 if paid < 0 else 0] - r[0 if paid < 0 else 2]) < 1 and p["rect"][1] < r[3] and p["rect"][3] > r[1]]
            if on:
                frm = max(r[1] + 1, min(on[0][1] + 1, r[3] - 1 - turn * dims["turnstile"]["pitch"] - dims["emergency_gate"]["w"]))
        land["fare"] = [{"axis": axis, "at": at, "from": q(frm), "cls": "derived", "src": ["mta-amenities"],
                         "why": f"The MTA amenities record counts {fare.get('turnstile', 'no')} turnstiles at this station; drawn {turn} here "
                                f"({'as many as the drawn room holds; ' if crowd else ''}split {'estimated, line' if land['id'] in gates else 'and position'} {'read off its plan' if land['id'] in gates else 'estimated'})", "devices": [["turnstile", turn], ["emergency_gate", 1]]}]
    # its elevators and escalators are the MTA's own (pipeline/machines.py)
    paid_side = {l[0]["id"]: l[1] for l in landings}
    def machinery(rooms):
        return machines.draw(rooms, machine, to_uv, paid_side,
                             lambda rect, ramp, stay: not blocked(rect, *((ramp["z0"], ramp["z1"]) if stay == 0 else (ramp["z1"], ramp["z0"])), ramp["axis"], 1 if stay == 0 else -1),
                             box, named if any("hall" in r for r in rooms) else [set().union(*named)], {t: {"dims": d} for t, d in dims.items()})

    def deeper(hall, end, ft):
        """The rooms with one end (0 its low v, 1 its high) of a hall let out by ft, the flights that leave from it going
        with it; None where that runs into another room, another line, or off the platforms."""
        new = copy.deepcopy(rooms)
        r = next(x for x in new if x["id"] == hall)
        edge, d, was = r["rect"][1 + 2 * end], 1 if end else -1, list(r["rect"])
        go = [x for x in new if x.get("ramp", {}).get("axis") == "v" and abs(x["rect"][3 - 2 * end] - edge) < 0.6 and overlap([r["rect"][0], -math.inf, r["rect"][2], math.inf], x["rect"])
              and min(abs(x["ramp"][z] - r["z"]) for z in ("z0", "z1")) < 1]
        if any(f is not r and abs(f["z"] - z) < 1 and f["kind"] == "mezzanine" and overlap(f["rect"], [x["rect"][0], x["rect"][1] - 1, x["rect"][2], x["rect"][3] + 1]) for x in go for z in (x["ramp"]["z0"], x["ramp"]["z1"]) for f in new if not f.get("ramp")):
            return None  # a flight to another hall: that one's floor is where it lands
        r["rect"][1 + 2 * end] = q(edge + d * ft)
        def out(xs):
            for x in xs:
                x["rect"][1], x["rect"][3] = q(x["rect"][1] + d * ft), q(x["rect"][3] + d * ft)
        out(go)
        # a stair between two levels of platforms that stood in their way moves on too
        push = [x for x in new if x["id"].startswith(f"{key}-lv") and any(overlap([x["rect"][0], x["rect"][1] - LANDING + 1, x["rect"][2], x["rect"][3] + LANDING - 1], g["rect"]) for g in go)]
        out(push)
        go += push
        span = lambda x: sorted((x["ramp"]["z0"], x["ramp"]["z1"])) if x.get("ramp") else (x["z"], x["z"])
        held = [x for x in new if x["kind"] not in ("platform", "street") and x is not r and x not in go]
        for x in (r, *go):
            if any(overlap(x["rect"], o["rect"]) and not (x is r and overlap(was, o["rect"])) and span(o)[0] < span(x)[1] + 9 and span(o)[1] > span(x)[0] - 9 for o in held):
                return None
            if x is not r and "entrance" not in x and not any(p["rect"][1] <= x["rect"][1] and x["rect"][3] <= p["rect"][3] for p in tops):
                return None
            if blocked(x["rect"], r["z"] - 1, r["z"] + 10, d=None) if x is r else blocked(x["rect"], x["ramp"]["z0"], x["ramp"]["z1"], "v", 1):
                return None
        return new

    # a hall is as deep as its machines need: every flight keeps the floor off its ends clear of the elevators
    def trial(rooms):
        drawn = copy.deepcopy(rooms)
        lifts, missing = machinery(drawn)
        short = machines.tight(drawn, lifts, {t: {"dims": d} for t, d in dims.items()})
        return (len(missing), sum(ft < RUNOFF - 0.05 for *_, ft in short), len(short)), drawn, lifts, missing, short
    best, halls = trial(rooms), {r["id"] for r in rooms if r["kind"] == "mezzanine" and "ramp" not in r}
    for hall, end in dict.fromkeys((h, x) for h, e, _ in best[4] if h in halls and not plan for x in ((0, 1) if e is None else (e,))):
        grown = [(trial(new), ft, new) for ft in (RUNOFF - LANDING, machines.QUEUE - LANDING, machines.QUEUE - LANDING + 2 * machines.HALF + machines.SIDE, machines.QUEUE + 2 * machines.HALF + machines.SIDE) if (new := deeper(hall, end, ft))]
        got = min(grown, key=lambda g: (g[0][0], g[1]), default=None)
        if got and got[0][0] < best[0]:
            best, rooms[:] = got[0], got[2]
    rooms[:], lifts, missing = best[1:4]
    on = machines.two_climbs(rooms, machine, rules.levels(cx_all).get(st["id"], {}), stair_run,
                             lambda rect, ramp: not blocked(rect, *sorted((ramp["z0"], ramp["z1"])), d=None))
    missing = [m for m in missing if m.split()[1] not in on]
    for r in rooms:
        r.pop("hall", None)
    lint += missing
    if shared:
        # each line keeps the side of the platforms its surveyed tracks lie on
        side = {s: sum(at) / len(at) for s in shared if (at := crossings(stations[s], system, to_uv))}
        line["with"] = shared[1:]
        for t in tracks:
            mine = (min if t["at"] < plats[0]["rect"][0] else max)(side, key=side.get)
            t["routes"], t["color"] = stations[mine]["routes"], next(r["color"] for r in system["routes"] if r["name"] in stations[mine]["routes"])
    street = [box[0] - 200, box[1] - 200, box[2] + 200, box[3] + 200]
    rooms.insert(0, {"id": "street", "name": "Street level", "kind": "street", "rect": [q(c) for c in street], "z": 0, "src": ["gtfs"]})
    return layout("Drafted from open data: OpenStreetMap platforms, MTA entrances and fare counts.", rows, **({"equipment": lifts} if lifts else {}), **({"lint": lint} if lint else {}))


if __name__ == "__main__":
    oid, lid = sys.argv[1:3]
    lay = draft(oid, lid)
    out = os.path.join(HERE, "complexes", f"{lid}.layout.json")
    json.dump(lay, open(out, "w"), indent=1, ensure_ascii=False)
    open(out, "a").write("\n")
    print(f"wrote {out}: {len(lay['rooms'])} rooms, {len(lay['tracks'])} tracks, {len(lay['shells'])} boxes")
