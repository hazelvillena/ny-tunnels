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
    two outlines on two levels      stacked: one level per direction, a track beside each platform
    structure Elevated / Viaduct    the same, on a deck over the street with a station house below it

Outlines that overlap or are wider than WIDE are mis-mapped: a hand layout. Where the tracks need more room than the
outlines leave, the platforms move apart about their middle (OpenStreetMap places them only roughly).
Entrances (MTA points) closer than GROUP along the line share one landing and fare array, centred on them:
a street-level station house where the entrance is one; else a mezzanine over the platforms (under the deck of an
elevated line) where there is cover for one; else a fare room beside the top platform. Stacked levels are joined
by stairs either side of the landing. Routes that pass within NEAR without stopping get an express track (no train).
Stair runs follow the builder's steps (library/circulation.json). Everything the data does not give is estimated
and says so; pipeline/test_template.py checks each template against what Wikipedia says of a real station.
A station with more than one stop, or more than two outlines, needs a hand layout (pipeline/complexes/fulton.*).
"""
import json, math, os, sys
import library, rules
from build_complex import frame

HERE = os.path.dirname(os.path.abspath(__file__))
OPEN = os.path.join(HERE, "..", "web", "public", "data", "open")

# estimated dimensions, ft: what a template assumes where no record gives a number
SPACING = 13.0        # track centre to track centre (as drawn at Cortlandt St, R W)
EDGE = 1.6            # platform edge to car side
LEVEL_DROP = 18.0     # stacked levels: platform to platform (Nassau St J Z: 19)
BOX_HEAD = 12.5       # platform to roof of a subway box
MEZZ_OVER = 13.0      # subway: platform to mezzanine floor
MEZZ_UNDER = 16.0     # elevated: station house floor to platform
MEZZ_MIN = 14.0       # cover a mezzanine needs (9 ft headroom, roof, 3 ft of ground), or the street clearance under it (elevated)
MEZZ_DEPTH = 36.0     # mezzanine length along the tracks
STAIR_W = 6.0
ENTRY = ("Stair", "Station House")  # MTA entrance types a template draws; elevators and easements need a hand layout
GROUP = 160.0         # entrances closer than this along the line share one landing and fare array
HOUSE = 30.0          # a street-level station house: width round its entrance
HOUSE_HEAD = 12.0
FARE_W = 16.0         # a fare room beside a shallow platform
LANDING = 4.0         # clear floor between a landing and the next stair
DEEP = 60.0           # platforms deeper (or higher) than this are reached by escalators or elevators: a hand layout
FAR = 200.0           # an entrance further from the platforms than this is a passage or a misfiled record: not drawn
NEAR = 60.0           # a route passing this close without stopping runs on an express track here
WIDE = 40.0           # an outline wider than this across the tracks is mis-mapped (islands run 20 to 30 ft)
ROUND = 0.5


def q(x):
    return round(x / ROUND) * ROUND


def overlap(a, b):
    return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]


FACT_KIND = {"1 island": "island", "2 side": "side", "2 island": "express", "2 side, stacked": "stacked", "2 island, stacked": "stacked"}


def station_fact(lid, mrn):
    """The sourced facts of this station (platform type, track count) from library/stations/<id>.json, if any."""
    path = os.path.join(library.ROOT, "stations", f"{lid}.json")
    return json.load(open(path))["stations"].get(str(mrn)) if os.path.exists(path) else None


def band(pts):
    """A platform outline as a rect along the track: its true width (the short side of its smallest rotated rectangle,
    so a slight skew to the GTFS bearing does not widen it) about its centre, its full run along v. None when the
    outline runs more across the track than along it."""
    from shapely.geometry import MultiPoint
    box = list(MultiPoint(pts).minimum_rotated_rectangle.exterior.coords)[:4]
    sides = [(box[i], box[(i + 1) % 4]) for i in range(2)]
    (a, b), (c, d) = sorted(sides, key=lambda e: math.dist(*e))
    if abs(d[1] - c[1]) < abs(d[0] - c[0]):
        return None
    w, cu = math.dist(a, b), sum(p[0] for p in box) / 4
    vs = [p[1] for p in pts]
    return [q(cu - w / 2), q(min(vs)), q(cu + w / 2), q(max(vs))]


def draft(open_id, lid):
    cx = json.load(open(os.path.join(OPEN, "complexes", f"{open_id}.json")))
    system = json.load(open(os.path.join(HERE, "..", "web", "public", "data", "system.json")))
    stations = {s["id"]: s for s in system["stations"]}
    stops = [stations[s["gtfs_stop_id"]] for s in cx["stops"] if s["gtfs_stop_id"] in stations]
    if len(stops) != 1:
        raise SystemExit(f"{cx['name']}: {len(stops)} stops; a transfer complex needs a hand layout")
    st, mrn, name = stops[0], cx["stops"][0]["station_mrn"], cx["stops"][0]["name"]
    lib = library.load()
    routes = [r for r in st["routes"] if r in lib["cars"]["routes"]]
    if not routes:
        raise SystemExit(f"{cx['name']}: no route of {st['routes']} in library/cars.json")
    car = max((library.consist(lib, r) for r in routes), key=lambda c: c["len"] * c["cars"])
    up = st["structure"].split(";")[0].strip() in rules.UP
    to_uv = frame((st["x"], st["y"]), st["bearing"])
    height = library.v(lib, "platform", f"height.{car['div']}")
    canopy = library.typ(lib, "elevated", "steel_el")["dims"]["canopy_h"]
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
    outlines = [p for p in cx.get("osm_platforms", []) if len(p.get("pts", [])) > 2]
    if not outlines or len(outlines) > 2:
        raise SystemExit(f"{cx['name']}: {len(outlines)} platform outlines; the templates take one or two")
    levels = sorted({p.get("level", "0") for p in outlines}, key=lambda l: -float(l))
    stacked = len(levels) == 2
    shape = [[to_uv(x, y) for x, y, _ in ln] for r in system["routes"] if r["name"] in routes for ln in r["lines"]]
    centre = min((p for ln in shape for p in ln), key=lambda p: abs(p[1]))[0] if shape else 0.0  # the line's u here
    plats = []
    for p in outlines:
        r = band([to_uv(x, y) for x, y in p["pts"]])
        z = st["z"] - (LEVEL_DROP * levels.index(p.get("level", "0")) if stacked else 0) * (-1 if up else 1)
        plats.append({"rect": r, "z": round(z, 2), "len": p["length_ft"]})
    if any(p["rect"] is None for p in plats):
        raise SystemExit(f"{name}: an OpenStreetMap outline runs across the GTFS track bearing; needs a hand layout")
    plats.sort(key=lambda p: p["rect"][0])
    if any(p["rect"][2] - p["rect"][0] > WIDE for p in plats) or not stacked and len(plats) == 2 and plats[1]["rect"][0] < plats[0]["rect"][2]:
        raise SystemExit(f"{name}: OpenStreetMap outlines overlap or run wider than {WIDE:.0f} ft; needs a hand layout")
    # what kind of station: the station file's sourced facts where there is one (library/stations/<id>.json),
    # else read from the outlines and the service
    fact = station_fact(lid, mrn)
    passing = rules.passing_routes(st, system, NEAR)
    express_stop = rules.express_stop(st, system, lambda x, y: to_uv(x, y)[1], library.v(lib, "track", "service.skip_stop"))
    if fact:
        kind = FACT_KIND.get(fact["platform"])
        if not kind or (kind == "stacked") != stacked or kind not in ("island", "stacked") and len(plats) != 2:
            raise SystemExit(f"{name}: the station file says {fact['platform']} and OpenStreetMap maps {len(plats)} outline(s) "
                             f"on {len(levels)} level(s); needs a hand layout")
        if kind == "island" and len(plats) == 2:  # one island mapped as two edges
            plats = [{"rect": [min(p["rect"][i] for p in plats) if i < 2 else max(p["rect"][i] for p in plats) for i in range(4)],
                      "z": plats[0]["z"], "len": max(p["len"] for p in plats)}]
        islands = fact["platform"] == "2 island, stacked"
    else:
        kind = "island" if len(plats) == 1 else "stacked" if stacked else "express" if express_stop else "side"
        islands = stacked and express_stop
    # tracks between two platforms: the station file's count, else as many as the gap holds, and two more where
    # routes pass without stopping
    between = lambda a, b, least: fact["tracks"] - (2 if kind == "express" else 0) if fact else \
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
    elif kind in ("side", "express"):
        a, b = plats
        n = between(a, b, 2)
        spread(a, b, 2 * off + (n - 1) * SPACING)
        step = (b["rect"][0] - a["rect"][2] - 2 * off) / (n - 1)
        if kind == "express":
            track(a["rect"][0] - off, a, -1)
        for k in range(n):
            # side: the outer two stop; express: the islands' inner faces stop too, so only the middle runs through
            stop = k in (0, n - 1)
            track(a["rect"][2] + off + k * step, a if k < n / 2 else b, (-1 if k < n / 2 else 1) if kind == "express" else 1 if k == 0 else -1 if k == n - 1 else 0, not stop)
        if kind == "express":
            track(b["rect"][2] + off, b, 1)
    else:
        # stacked: one direction per level, a track beside each platform (each side of an island); routes that pass
        # without stopping get an express track beyond the local
        for k, p in enumerate(plats):
            facing = 1 if (p["rect"][0] + p["rect"][2]) / 2 < centre else -1
            u = p["rect"][2] + off if facing > 0 else p["rect"][0] - off
            track(u, p, 1 - 2 * k)
            if islands:
                track(p["rect"][0] - off if facing > 0 else p["rect"][2] + off, p, 1 - 2 * k)
            elif passing:
                track(u + facing * SPACING, p, 1 - 2 * k, True)
    served = {i for i, t in enumerate(tracks) if "express" not in t}

    key = "".join(routes).lower()
    color = next((r["color"] for r in system["routes"] if r["name"] == routes[0]), "#808183")
    layout = {"island": "island platform", "side": "side platforms", "express": "two island platforms",
              "stacked": f"stacked levels, {'an island' if islands else 'one platform'} each"}[kind]
    line = {"name": " ".join(st["routes"]), "routes": routes, "stop": st["id"], "street": name, "station": name,
            "layout": f"{len(tracks)} tracks, {layout}{', elevated' if up else ''}", "color": color, "mrn": mrn,
            "structure": "elevated" if up else "subway"}
    src = {
        "gtfs": {"id": "mta-gtfs", "class": "derived", "note": "Placed on the GTFS stop, aligned to its track"},
        "osm": {"id": "osm-platforms", "class": "derived", "note": "Platform outline and level from OpenStreetMap"},
        "est": {"id": "estimate", "class": "estimated", "note": "Drafted by template (pipeline/template.py); not checked against a drawing"},
        "ent": {"id": "mta-entrances", "class": "sourced"},
        "amen": {"id": "mta-amenities", "class": "derived"},
    }

    # boxes: one per level, round the platforms and tracks of that level
    shells, rooms = [], []
    for zi, z in enumerate(sorted({p["z"] for p in plats}, reverse=True)):
        on = [p for p in plats if p["z"] == z]
        ts = [t for t in tracks if t["rail"] == round(z - height, 2)]
        us = [c for p in on for c in (p["rect"][0], p["rect"][2])] + [t["at"] + s * (car["w"] / 2 + 1.5) for t in ts for s in (-1, 1)]
        vs = [c for p in on for c in (p["rect"][1], p["rect"][3])]
        shells.append({"id": f"{key}-box{zi or ''}", "line": key, "rect": [q(min(us)), q(min(vs)), q(max(us)), q(max(vs))],
                       "floor": round(z - height - 1.75, 2), "ceil": round(z + (canopy if up else BOX_HEAD), 2), "src": ["gtfs", "osm", "est"]})
    for i, p in enumerate(plats):
        edges = ["u0"] * any(t["at"] < p["rect"][0] and abs(t["rail"] - (p["z"] - height)) < 0.01 for t in tracks) + \
                ["u1"] * any(t["at"] > p["rect"][2] and abs(t["rail"] - (p["z"] - height)) < 0.01 for t in tracks)
        rooms.append({"id": f"{key}-p{i}", "name": f"{line['name']} platform" + (f" {i + 1}" if len(plats) > 1 else ""), "line": key,
                      "kind": "platform", "rect": p["rect"], "z": p["z"], "edge": edges, "src": ["gtfs", "osm", "est"]})

    # entrances, grouped by where they meet the line; each group lands in one place with its own fare array:
    #   a station house entrance    a building at street level over the platforms (subway)
    #   room over (or under) them   a mezzanine across the box, centred on the group
    #   no room                     a fare room beside the top platform, at platform level
    ents = [(i, e, *to_uv(*e["xy"])) for i, e in enumerate(e for e in cx.get("entrances", []) if e.get("xy") and e["type"] in ENTRY)]
    rows = [[e["type"], e["lat"], e["lon"]] for _, e, _, _ in ents]
    if not ents:
        raise SystemExit(f"{name}: no stair or station-house entrance in the MTA data; needs a hand layout")
    top_z = (max if not up else min)(p["z"] for p in plats)
    tops = [r for r in rooms if r["kind"] == "platform" and r["z"] == top_z]
    lows = [r for r in rooms if r["kind"] == "platform" and r["z"] != top_z]
    mz_z = round(top_z + (MEZZ_UNDER * -1 if up else MEZZ_OVER), 2)
    has_mz = mz_z >= MEZZ_MIN if up else mz_z <= -MEZZ_MIN
    box = [min(s["rect"][0] for s in shells), min(s["rect"][1] for s in shells), max(s["rect"][2] for s in shells), max(s["rect"][3] for s in shells)]
    if abs(top_z) > DEEP:
        raise SystemExit(f"{name}: platforms {abs(top_z):.0f} ft from the street are reached by escalators or elevators; needs a hand layout")
    off = lambda u, v: math.hypot(max(box[0] - u, 0, u - box[2]), max(box[1] - v, 0, v - box[3]))
    lint = [f"entrance {i + 1}: the MTA point lies {off(u, v):.0f} ft from the platforms (a passage, or a misfiled record); not drawn"
            for i, _, u, v in ents if off(u, v) > FAR]
    ents = [x for x in ents if off(*x[2:]) <= FAR]
    if not ents:
        raise SystemExit(f"{name}: every entrance is more than {FAR:.0f} ft from the platforms; needs a hand layout")
    groups = []
    for x in sorted(ents, key=lambda x: x[3]):
        if groups and x[3] - groups[-1][-1][3] <= GROUP:
            groups[-1].append(x)
        else:
            groups.append([x])
    fare = cx.get("fare", {}).get("by_station", {}).get(mrn, {})
    landings = []   # (room, paid side: +1/-1 along v or along u, axis of the fare line)

    def stair(id_, name, axis, at, d, across, z_at, z_end, src, room=(-math.inf, math.inf), force=True):
        """A stair leaving the line axis = at (at height z_at) and running d (+1/-1) along axis until it reaches z_end,
        moved across (within room) clear of the stairs already drawn; None if there is no clear place and not force."""
        run = stair_run(abs(z_end - z_at))
        lo, hi = sorted((at, at + d * run))
        rect = lambda c: [q(lo), q(c - STAIR_W / 2), q(hi), q(c + STAIR_W / 2)] if axis == "u" else [q(c - STAIR_W / 2), q(lo), q(c + STAIR_W / 2), q(hi)]
        taken = [r["rect"] for r in rooms if r.get("ramp")]
        tries = [across + k * (STAIR_W + 1) * sgn for k in range(12) for sgn in ((1, -1) if k else (1,))]
        free = next((c for c in tries if room[0] + STAIR_W / 2 <= c <= room[1] - STAIR_W / 2 and not any(overlap(rect(c), t) for t in taken)), None)
        if free is None and not force:
            return None
        z0, z1 = (z_at, z_end) if d > 0 else (z_end, z_at)
        return {"id": id_, "name": name, "line": key, "kind": "stair", "rect": rect(across if free is None else free), "ramp": {"axis": axis, "z0": z0, "z1": z1}, "src": src}

    def street_stairs(land, es, unpaid):
        """Each entrance's stair from the street to land, on the unpaid part of land's edge: beside it (along u) when
        the entrance is beside it, else off its unpaid end (along v); the first of those with room, never out over
        the tracks. An entrance with no room left is noted, not drawn."""
        r = land["rect"]
        half = (r[1], (r[1] + r[3]) / 2) if unpaid < 0 else ((r[1] + r[3]) / 2, r[3])
        for i, e, u, v in es:
            if abs(land["z"]) < 1:  # a station house, or a landing at grade: the street walks straight in
                land.setdefault("entrance", i)
                continue
            toward = 1 if u > (r[0] + r[2]) / 2 else -1
            side = lambda s, span: stair("", "", "u", r[2] if s > 0 else r[0], s, min(max(v, span[0] + STAIR_W / 2), span[1] - STAIR_W / 2), land["z"], 0, [], span, False)
            end = lambda: stair("", "", "v", r[3] if unpaid > 0 else r[1], unpaid, min(max(u, r[0] + STAIR_W / 2), r[2] - STAIR_W / 2), land["z"], 0, [], (r[0], r[2]), False)
            beside = u < r[0] or u > r[2]
            tries = ([lambda: side(toward, half)] if beside else []) + [end, lambda: side(toward, half), lambda: side(-toward, half), lambda: side(toward, r[1::2])]
            got = next((x for x in (t() for t in tries) if x and not overlap(x["rect"], box)), None)
            if got:
                rooms.append({**got, "id": f"e{i}", "name": f"Street stair {i + 1}", "src": ["ent", "est"], "entrance": i})
            else:
                lint.append(f"entrance {i + 1}: no room left for its stair at the {land['name'].lower()}; not drawn")

    for g, es in enumerate(groups):
        tag = ("s", "n")[g] if len(groups) == 2 else str(g + 1) if len(groups) > 2 else ""
        side = {"s": "South", "n": "North"}.get(tag, f"Entrance {tag}" if tag else "")
        v_mid = sum(v for *_, v in es) / len(es)
        v_c = min(max(v_mid, box[1] + MEZZ_DEPTH / 2), box[3] - MEZZ_DEPTH / 2)
        # the paid side faces the platforms' longer run from here, unless the entrances sit off that end
        d = 1 if v_mid < v_c - 1 else -1 if v_mid > v_c + 1 else (1 if v_c < (box[1] + box[3]) / 2 else -1)
        house = not up and any(e["type"] == "Station House" for _, e, *_ in es)
        if house or has_mz:
            z = 0 if house else mz_z
            us = [u for _, _, u, _ in es] if house else []
            rect = [q(min([box[0]] + [u - HOUSE / 2 for u in us])), q(v_c - MEZZ_DEPTH / 2), q(max([box[2]] + [u + HOUSE / 2 for u in us])), q(v_c + MEZZ_DEPTH / 2)]
            land = {"id": f"{key}-{'house' if house else 'mz'}{tag}", "name": " ".join(filter(None, (side, "station house" if house else "mezzanine"))).capitalize(),
                    "line": key, "kind": "mezzanine", "rect": rect, "z": z, "ceil": HOUSE_HEAD if house else 9, "shell": True, "src": ["est"]}
            rooms.append(land)
            landings.append((land, d, "u", es))
            for j, p in enumerate(tops if abs(z - top_z) >= 1 else []):  # (a house beside platforms at grade: no stair)
                cu = (p["rect"][0] + p["rect"][2]) / 2
                rooms.append(stair(f"{land['id']}-st{j}", f"Stair {'up' if up else 'down'} to {p['name']}", "v",
                                   rect[3] if d > 0 else rect[1], d, cu, z, p["z"], ["est"]))
            street_stairs(land, es, -d)
        else:
            # a fare room beside each top platform, on its side away from the tracks (or past its end for an island),
            # fed by the entrances nearest it; a platform none is nearest borrows one from a platform with two
            near = lambda x: min(tops, key=lambda t: abs((t["rect"][0] + t["rect"][2]) / 2 - x[2]))
            own = {t["id"]: [x for x in es if near(x) is t] for t in tops}
            for t in tops:
                rich = max(own.values(), key=len)
                if not own[t["id"]] and len(rich) > 1:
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
                    rect = [pr[2], q(v_c - MEZZ_DEPTH / 2), q(pr[2] + FARE_W), q(v_c + MEZZ_DEPTH / 2)] if tracks_lo else \
                           [q(pr[0] - FARE_W), q(v_c - MEZZ_DEPTH / 2), pr[0], q(v_c + MEZZ_DEPTH / 2)]
                    fl = ("v", -1 if tracks_lo else 1)
                mine = own[p["id"]]
                land = {"id": f"{key}-fare{tag}{j if len(tops) > 1 else ''}", "name": " ".join(filter(None, (side, "fare control"))).capitalize(),
                        "line": key, "kind": "mezzanine", "rect": rect, "z": p["z"], "ceil": 9, "shell": True, "src": ["est"]}
                rooms.append(land)
                landings.append((land, fl[1], fl[0], mine))
                street_stairs(land, mine, -fl[1] if fl[0] == "u" else 1 if v_mid >= v_c else -1)
        # stacked: stairs from the top level to each level below, either side of the landing (and clear of its own stairs)
        clear = MEZZ_DEPTH / 2 + LANDING + (stair_run(abs((0 if house else mz_z) - top_z)) if has_mz or house else 0)
        for j, p in enumerate(lows):
            t = next(t for t in tops if overlap(t["rect"], p["rect"]))
            lo, hi = max(t["rect"][0], p["rect"][0]), min(t["rect"][2], p["rect"][2])
            for k, dd in enumerate((-1, 1)):
                down = stair(f"{key}-lv{tag}{j}{k}", f"Stair to {p['name']}", "v", v_c + dd * clear, dd, (lo + hi) / 2, top_z, p["z"], ["est"], (lo, hi), False)
                if down and max(t["rect"][1], p["rect"][1]) <= down["rect"][1] and down["rect"][3] <= min(t["rect"][3], p["rect"][3]):  # on both platforms
                    rooms.append(down)
    # every top platform needs a way in: a landing over it, or a fare room of its own
    fed = {r["id"] for r in rooms if r["kind"] == "platform"} if any(l[0]["z"] != top_z for l in landings) else \
        {p["id"] for l in landings for p in tops if l[0]["rect"][0] <= p["rect"][2] + 0.1 and p["rect"][0] <= l[0]["rect"][2] + 0.1}
    if any(p["id"] not in fed for p in tops):
        raise SystemExit(f"{name}: a platform has no entrance of its own in the MTA data (a crossunder?); needs a hand layout")
    # fare arrays: turnstiles shared out over the landings; the line runs across each landing at its middle
    n_turn = fare.get("turnstile") or 2 * len(landings)
    for k, (land, paid, axis, es) in enumerate(landings):
        r = land["rect"]
        turn = max(1, n_turn // len(landings) + (k < n_turn % len(landings)))
        at, frm = (q((r[1] + r[3]) / 2), r[0] + 1) if axis == "u" else (r[0] + 1 if paid < 0 else r[2] - 1, r[1] + 1)
        land["fare"] = [{"axis": axis, "at": at, "from": q(frm), "cls": "derived", "src": ["mta-amenities"],
                         "why": f"The MTA amenities record counts {fare.get('turnstile', 'no')} turnstiles at this station; drawn {turn} here "
                                "(split and position estimated)", "devices": [["turnstile", turn], ["emergency_gate", 1]]}]
    street = [box[0] - 200, box[1] - 200, box[2] + 200, box[3] + 200]
    rooms.insert(0, {"id": "street", "name": "Street level", "kind": "street", "rect": [q(c) for c in street], "z": 0, "src": ["gtfs"]})
    family = f"{kind}{', elevated' if up else ''}"
    return {
        "_note": f"Drafted by pipeline/template.py from open complex {open_id} ({family}); edit by hand only to art-direct",
        "template": family,
        "id": lid, "name": name, "blurb": f"{' '.join(st['routes'])} · {st['line']} line, {st['structure'].lower()}. Drafted from open data: "
        "OpenStreetMap platforms, MTA entrances and fare counts.",
        "anchor_stop": st["id"], "bearing_deg": st["bearing"],
        "frame_note": f"v runs along the track (bearing {st['bearing']}). Origin: GTFS stop {st['id']}. Feet.",
        "streets": [], "lines": {key: line}, "src": src, "shells": shells,
        "floors": {"default": "concrete"}, "rooms": rooms,
        "tracks": [{"id": f"{key}-t{i}", "line": key, "axis": "v", **t, **({} if i in served else {"through": True})} for i, t in enumerate(tracks)],
        "equipment": [], "entrances": {"url": "https://data.ny.gov/d/i9wp-a4ja", "retrieved": cx.get("_fetched", ""), "rows": rows},
        "view": {"short": name}, **({"lint": lint} if lint else {}),
    }


if __name__ == "__main__":
    oid, lid = sys.argv[1:3]
    lay = draft(oid, lid)
    out = os.path.join(HERE, "complexes", f"{lid}.layout.json")
    json.dump(lay, open(out, "w"), indent=1, ensure_ascii=False)
    open(out, "a").write("\n")
    print(f"wrote {out}: {len(lay['rooms'])} rooms, {len(lay['tracks'])} tracks, {len(lay['shells'])} boxes")
