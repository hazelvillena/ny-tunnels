"""Build a station-complex spec (web/public/data/complexes/<id>.json) from a hand-checked layout file,
MTA entrance rows and the city system.json. Usage:
    python3 pipeline/build_complex.py fulton web/public/data/system.json web/public/data/complexes/fulton.json
The layout file stores geometry in a local street-aligned frame (u, v in feet); this script anchors it to the
GTFS stop position, converts entrances into that frame, resolves source tags and validates the result."""
import csv, functools, datetime, json, math, os, sys, urllib.parse
import bend, fare, library, rules

HERE = os.path.dirname(os.path.abspath(__file__))
MISFILED = 2500.0  # ft: an undrawn entrance further off than this belongs to another station (Queensboro Plaza has one 10,000 ft away)
LAT0, LON0 = 40.7100, -74.0080
FT_PER_DEG_LAT = 364_000.0
FT_PER_DEG_LON = FT_PER_DEG_LAT * math.cos(math.radians(LAT0))
CLASS_RANK = {"sourced": 0, "derived": 1, "estimated": 2, "artistic": 3}


# degrees round from the usual side each illustration is seen from: its elevators turn their doors that way where the floor allows
PICTURED = {p["id"]: {"pictured": p["turn"]} for p in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "library", "illustrations.json")))["pictures"] if p.get("turn")}


def to_xy(lat, lon):
    return ((lon - LON0) * FT_PER_DEG_LON, (lat - LAT0) * FT_PER_DEG_LAT)


def frame(origin, bearing_deg):
    b = math.radians(bearing_deg)
    def to_uv(x, y):
        dx, dy = x - origin[0], y - origin[1]
        return (dx * math.cos(b) - dy * math.sin(b), dx * math.sin(b) + dy * math.cos(b))
    return to_uv


def resolve_src(keys, table, lib):
    out = [dict(table[k]) for k in keys]
    for s in out:
        if s["id"] != "estimate":
            ref = lib["sources"].get(s["id"])
            if not ref:
                raise SystemExit(f"unknown source {s['id']}: add it to library/sources.json")
            s.setdefault("url", ref["url"]); s.setdefault("title", ref["title"])
        if s["id"] == "estimate":
            s["note"] = s.get("note", "Depth and exact footprint are estimates; no published drawing found yet")
    cls = max((s["class"] for s in out), key=CLASS_RANK.get)
    return {"class": cls, "refs": out}


def validate(spec):
    errs = []
    ids = set()
    for r in spec["rooms"]:
        if r["id"] in ids:
            errs.append(f"duplicate room id {r['id']}")
        ids.add(r["id"])
        u0, v0, u1, v1 = r["rect"]
        if not (u0 < u1 and v0 < v1):
            errs.append(f"room {r['id']} has an empty rect")
        if "z" not in r and "ramp" not in r:
            errs.append(f"room {r['id']} needs z or ramp")
        if "src" not in r:
            errs.append(f"room {r['id']} has no src")
    for t in spec["tracks"]:
        if t["line"] not in spec["lines"]:
            errs.append(f"track {t['id']} has unknown line {t['line']}")
    return errs


def street_plan(cid, to_uv, rooms):
    """Roadways and curb lines from the NYC planimetric sidewalks and curbs (web/public/data/open/streets/<cid>.json,
    fetched by pipeline/fetch), in the complex frame: the roadway is what lies between the curbs and outside every
    sidewalk and block, clipped to the street and opened at every street stair. None until the data is fetched."""
    path = os.path.join(HERE, "..", "web", "public", "data", "open", "streets", f"{cid}.json")
    if not os.path.exists(path):
        return None
    from shapely import affinity
    from shapely.geometry import LineString, Polygon, box
    from shapely.ops import unary_union
    footprint = lambda r: affinity.rotate(box(*r["run"]), r["turn"]) if r.get("turn") else box(*r["rect"])
    d = json.load(open(path))
    uv = lambda pts: [to_uv(x, y) for x, y in pts]
    street = next(r for r in rooms if r["kind"] == "street")
    stairs = unary_union([footprint(r) for r in rooms if r.get("ramp") and max(r["ramp"]["z0"], r["ramp"]["z1"]) >= 0])
    walks = unary_union([Polygon(uv(w["rings"][0])).buffer(0) for w in d["sidewalks"]])  # outer rings: sidewalk and block
    curbs = [LineString(uv(ln)) for c in d["curbs"] for ln in c["lines"] if len(ln) > 1]
    reach = unary_union(curbs + [walks]).convex_hull.intersection(box(*street["rect"]))
    road = reach.difference(walks).difference(stairs).simplify(0.5)
    rnd = lambda cs: [[round(u, 1), round(v, 1)] for u, v in cs]
    polys = [road] if isinstance(road, Polygon) else [g for g in getattr(road, "geoms", []) if isinstance(g, Polygon)]
    lines = [g for c in curbs for g in [c.intersection(reach).simplify(0.5)] if not g.is_empty]
    lines = [p for g in lines for p in (getattr(g, "geoms", None) or [g]) if isinstance(p, LineString)]
    return {"road": [[rnd(p.exterior.coords), *[rnd(h.coords) for h in p.interiors]] for p in polys if p.area > 4],
            "curbs": [rnd(l.coords) for l in lines], "reach": rnd(reach.exterior.coords) if isinstance(reach, Polygon) else [],
            "src": {"class": "sourced", "refs": [{"id": k, "class": "sourced", "title": t, "url": u} for k, t, u in (
                ("nyc-planimetric-sidewalks", "NYC Planimetric Database: Sidewalk", "https://data.cityofnewyork.us/d/52n9-sdep"),
                ("nyc-planimetric-curbs", "NYC Planimetric Database: Curbs", "https://data.cityofnewyork.us/d/5xvt-8cbk"))]}}


@functools.lru_cache
def _counts():
    return {s["gtfs_stop_id"]: cx["fare"]["by_station"].get(s["station_mrn"], {})
            for cx in rules.open_complexes() if cx.get("fare") for s in cx["stops"]}


def amenities(stops):
    """What the MTA counts in each line's station (clocks, help points, card machines), by line; no positions."""
    by = _counts()
    return {k: got for k, sid in stops.items() if (got := next((v for ids, v in by.items() if sid in ids.split("/")), None))}


def people(lib, stops):
    """What a person's card tells (web/src/complex.js): riders through these stops in the last 12 months (MTA monthly
    ridership, summed over every complex that has one of them) and the standing room each needs (library)."""
    ix = os.path.join(rules.OPEN, "index.json")
    if not os.path.exists(ix):
        return None
    d = json.load(open(ix))
    area = library._entry(lib, "circulation.walk.area_per_person")
    return {"riders_12mo": sum(c.get("riders_12mo") or 0 for c in d["complexes"] if set(c["stops"]) & stops),
            "area_per_person": area["v"], "routes": list(dict.fromkeys(r for c in d["complexes"] if set(c["stops"]) & stops for r in c.get("routes", []))),
            "refs": [{"id": k, **{f: lib["sources"][k][f] for f in ("title", "url")}} for k in ("mta-ridership", *area["src"])]}


def register(cs, entry):
    """The registry with entry in its old place, or last if new."""
    i = next((k for k, c in enumerate(cs) if c["id"] == entry["id"]), len(cs))
    return cs[:i] + [entry] + cs[i + 1:]


def build(cid, system_path, out_path):
    lay = json.load(open(os.path.join(HERE, "complexes", f"{cid}.layout.json")))
    # entrances: a hand-kept file, else the rows a template drafted inline (pipeline/template.py)
    ent_path = os.path.join(HERE, "complexes", f"{cid}.entrances.json")
    ent = json.load(open(ent_path)) if os.path.exists(ent_path) else lay["entrances"]
    system = json.load(open(system_path))
    stops = {s["id"]: s for s in system["stations"]}
    anchor = stops[lay["anchor_stop"]]
    to_uv, sp = frame((anchor["x"], anchor["y"]), lay["bearing_deg"]), lay.get("bend")
    if sp:  # a station on a curve is laid out along it (pipeline/bend.py)
        straight = to_uv
        to_uv = lambda x, y: bend.unbend(sp, *straight(x, y))

    lib = library.load()
    table = dict(lay["src"])
    table["ent"] = {**table["ent"], "url": ent["url"], "note": f"MTA Subway Entrances and Exits, retrieved {ent['retrieved']}"}
    spec = {
        "id": lay["id"], "name": lay["name"], "blurb": lay.get("blurb", ""), "view": {**lay.get("view", {}), **PICTURED.get(lay["id"], {})},
        "built": datetime.date.today().strftime("%b %-d, %Y"),
        "frame": {"origin": [round(anchor["x"], 1), round(anchor["y"], 1)], "bearing_deg": lay["bearing_deg"],
                  "note": lay["frame_note"], **({"bend": sp} if sp else {})},
        "lines": lay["lines"], "streets": lay["streets"], "shells": [], "rooms": [], "tracks": lay["tracks"],
        "entrances": [], "stops": {},
    }
    for k, ln in lay["lines"].items():
        if ln.get("stop") in stops:
            s = stops[ln["stop"]]
            u, v = to_uv(s["x"], s["y"])
            spec["stops"][k] = {"stop": ln["stop"], "u": round(u), "v": round(v), "z_est": s["z"]}
    # a line in the open has no box over it: it stands under a canopy, below any room built across it
    for k, ln in lay["lines"].items():
        el = ln.get("structure", "subway") == "subway" and ln.get("stop") in stops and rules.open_air(stops[ln["stop"]], lib["tunnel"])
        if el:
            ln.update({"structure": "open", "el": el})
            for sh in (s for s in lay["shells"] if s["line"] == k):
                z = max(r["z"] for r in lay["rooms"] if r["kind"] == "platform" and r.get("line") == k)
                over = [r["z"] - rules.DECK for r in lay["rooms"] if not r.get("ramp") and r["kind"] != "street" and r["z"] > z + 6]
                sh["ceil"] = round(min([z + library.typ(lib, "elevated", el)["dims"]["canopy_h"], *over]), 2)
    # trains per route from the library (R-train): class, car count, body
    for k, ln in lay["lines"].items():
        ln["consist"] = [{"route": rt, **library.consist(lib, k)} for rt in ln.get("routes", []) for k in [library.car_key(rt, ln.get("stop"))] if k in lib["cars"]["routes"]]
    # a track is derived where it follows its routes' GTFS shapes, else estimated (pipeline/rules.py)
    shapes = {r["name"]: [[to_uv(x, y) for x, y, _ in ln] for ln in r["lines"]] for r in system["routes"]}
    for t in spec["tracks"]:
        got = rules.track_src(t, [ln for rt in lay["lines"][t["line"]].get("routes", []) for ln in shapes.get(rt, [])])
        t["src"] = {"class": got["class"], "refs": [{**table["gtfs"], "note": got["note"]}]}
    for sh in lay["shells"]:
        roof = rules.roof(lay["lines"][sh["line"]], lib["tunnel"])
        if roof:
            if "h" in roof.get("size", {}):  # a published height sets the rise over the walls
                roof["rise"] = round(roof["size"]["h"] - (sh["ceil"] - sh["floor"]), 2)
            roof["refs"] = [{"id": k, "class": "derived", "url": lib["sources"][k]["url"], "title": lib["sources"][k]["title"]} for k in roof["refs"]]
        spec["shells"].append({**sh, **({"roof": roof} if roof else {}), "src": resolve_src(sh["src"], table, lib)})
    eq_path = os.path.join(HERE, "complexes", f"{cid}.equipment.csv")
    rows = {r["code"]: r for r in csv.DictReader(open(eq_path))} if os.path.exists(eq_path) else {}
    rise = {r["code"]: r for r in csv.DictReader(open(os.path.join(library.ROOT, "data", f"equipment-rise.{cid}-wtc.csv")))} \
        if os.path.exists(os.path.join(library.ROOT, "data", f"equipment-rise.{cid}-wtc.csv")) else {}
    # a drafted station's machines are the complex's own records (open data)
    for e in (e for cx in rules.open_complexes() for e in cx.get("equipment", []) if e["code"] in {q["code"] for q in [*lay.get("equipment", []), *lay["rooms"]] if "code" in q} - set(rows)):
        rows[e["code"]] = {"code": e["code"], "type": e["kind"], "lat": e["lat"], "lon": e["lon"], "notes": e.get("serving", "")}
        rise.setdefault(e["code"], {"escalator_rise_ft": "", "elevator_rise_ft": e.get("rise_ft", "")})
    def record(code):
        r, q = rows[code], rise.get(code, {})
        return {k: v for k, v in {"code": code, "note": r["notes"], "rise": float(q["escalator_rise_ft"] or q["elevator_rise_ft"] or 0) or None,
                                  "steps": q.get("steps") or None, "width": q.get("step_width") or None}.items() if v}
    # typed elements: each room's floor and fare devices come from library/typology.json; the spec carries the
    # types it uses, with their sources resolved
    ref = lambda s: {"id": s, "title": lib["sources"][s]["title"], "url": lib["sources"][s]["url"]}
    types = {f: {t["id"]: {**t, "src": [ref(s) for s in library.type_src(lib, f, t)]} for t in fam["types"]}
             for f, fam in lib["typology"]["families"].items()}
    use = library.typ  # validates an id against the typology
    # its routes' own colours, for the signs its platforms share (library.route_colors)
    of = route_of = library.route_colors(system)
    for ln in lay["lines"].values():
        ln["colors"] = {r: of[r] for r in ln.get("routes", []) if r in of}
    # a line's finish, column and sign types: its own, else the family's default (library/typology.json)
    laid = {}  # line -> its platforms' floor
    for lid, ln in lay["lines"].items():
        for key, fam in (("finish", "wall"), ("column", "column"), ("sign", "sign")):
            ln[key] = ln.get(key) or lib["typology"]["families"][fam]["default"]
            use(lib, fam, ln[key])
        if ln.get("structure", "subway") != "subway":  # in the open: what it stands on or in
            ln["finish"] = "retaining" if ln.get("el") == "open_cut" else "windscreen"
            ln["el"] = ln.get("el") or lib["typology"]["families"]["elevated"]["default"]
            use(lib, "elevated", ln["el"])
        # its colours: the station's own where its article or photo gives them, else by rule (pipeline/rules.py paint)
        said = lib["colors"].get(ln.get("stop"), {})
        got = rules.paint(said, ln.get("color") or "#808183", ln.get("structure", "subway") != "subway", lib["usual"], lib["seen"].get(ln.get("stop"), {}))
        hand = types["wall"][ln["finish"]].get("column")
        if hand and "columns" not in said:
            got["columns"] = (hand, "")
        ln["paint"] = {k: v if v.startswith("#") else library.shade(v) for k, (v, _) in got.items()}
        ln["paint_src"] = {}
        for part in ("walls", "columns"):  # each wall and column card says how its own colours are known
            has = lambda k: (k == "columns") == (part == "columns") and k not in ("name", "src", "letters")
            words = [f"{k} {v}" for k, v in said.items() if has(k)]
            ln["paint_src"][part] = {"class": "sourced" if words else "estimated", "refs": [ref(said["src"])] if words else [],
                                     "note": " ".join([f"In its article: {', '.join(words)}."] * bool(words) + [n for k, (_, n) in got.items() if n and has(k)])}
        seen = lib["seen"].get(ln.get("stop"), {})
        photo = [{"id": seen["photo"], "title": f"Photo: {seen['photo'][5:]}", "url": "https://commons.wikimedia.org/wiki/" + urllib.parse.quote(seen["photo"].replace(" ", "_"))}] if "photo" in seen else [ref(seen["src"])] if seen else []
        for part in ("columns", "walls"):  # and what the photo added
            if any(got.get(k, ("", ""))[1].startswith("In its") for k in rules.SEEN if (k == "columns") == (part == "columns")):
                ln["paint_src"][part].update({"class": "sourced", "refs": ln["paint_src"][part]["refs"] + photo})
        kind, color, panel, why = rules.floor(seen, ln.get("structure") != "subway")
        use(lib, "floor", kind)
        laid[lid] = (kind, color, panel)
        ln["paint_src"]["floor"] = {"class": "sourced" if "floor" in seen else "estimated", "refs": photo if "floor" in seen else [], "note": why}
    floors, shades = lay.get("floors", {}), library.PAINTS["floor"]
    for r in lay["rooms"]:
        room = {**r, "src": resolve_src(r["src"], table, lib), **({"record": record(r["code"])} if r.get("code") else {})}
        if not r.get("ramp") and r["kind"] != "street":
            ln = lay["lines"].get(r.get("line"), {})
            kind, color, panel = laid.get(r.get("line"), (None, None, None))
            # under the street a mezzanine is laid like the platforms it serves; a station house on an el is concrete
            if r["kind"] != "platform" and ln.get("structure") != "subway":
                kind = None
            room["floor"] = r.get("floor") or floors.get(r["kind"]) or kind or "concrete"
            use(lib, "floor", room["floor"])
            if r["kind"] == "platform" and rules.clear(ln, r, lay["rooms"], lib["tunnel"]):
                room["columns"] = False
            if room["floor"] == kind:
                room["floor_color"] = shades[color]
                room.update({"floor_panel": shades[panel]} if panel else {})
        if r.get("ramp"):
            # which stair it is follows from where it goes and how wide it is; escalators are one type
            fam, run, i = r["kind"] if r["kind"] in ("escalator", "ramp") else "stair", r.get("run") or r["rect"], r["ramp"]["axis"] == "u"
            room["type"] = [fam, r.get("type") or ({"escalator": "escalator", "ramp": "passage_ramp"}[fam] if fam != "stair" else rules.flight_type(
                            r["ramp"]["z0"], r["ramp"]["z1"], run[2 + i] - run[i], library.typ(lib, "stair", "wide_stair")["dims"]["centre_rail_over"]))]
            use(lib, *room["type"])
            way_in = ent["rows"][r["entrance"]][0] if r.get("entrance") is not None else ""  # an easement is inside a building
            if room["type"][1] == "street_stair" or fam == "escalator" and max(r["ramp"]["z0"], r["ramp"]["z1"]) == 0 and way_in and "Easement" not in way_in:  # what stands round it on the sidewalk
                room["around"] = r.get("around") or rules.entrance_type(lib, lay["lines"].get(r.get("line"), {}).get("stop"), way_in)
                use(lib, "entrance", room["around"])
            elif fam == "escalator" and "Easement" in way_in:
                use(lib, "entrance", "in_building")  # the railing round its well
        if r.get("house"):
            use(lib, "station_house", r["house"])
        for fc in r.get("fare", []):
            for tid, _ in fc["devices"]:
                use(lib, "fare_control", tid)
            fam = types["fare_control"]  # railing shuts the rest of the line; a walker goes `through` the turnstiles
            fc["rail"] = fare.gaps(r, lay["rooms"], fc, fam)
            if fc["devices"]:
                fc["through"] = round(fare.stand(fc, fam)[0] + fare.aisle(fc["devices"], fam), 2)
        spec["rooms"].append(room)
    spec["types"] = types
    for i, (kind, lat, lon) in enumerate(ent["rows"]):
        u, v = to_uv(*to_xy(lat, lon))
        room = next((r["id"] for r in lay["rooms"] if r.get("entrance") == i or i in r.get("doors", [])), None)
        if not room and math.hypot(u, v) > MISFILED:
            continue
        spec["entrances"].append({"id": f"e{i}", "type": kind, "u": round(u, 1), "v": round(v, 1),
                                  "lat": lat, "lon": lon, "room": room,
                                  "src": {"class": "sourced", "refs": [table["ent"]]}})
    # the hill between a deep station's street and an entrance far below it (pipeline/hills.py), from one entrance to the other
    at = {e["id"]: e for e in spec["entrances"]}
    for i, line in lib["heights"]["hills"].get(lay["anchor_stop"], {}).items():
        far = at.get(f"e{i}")
        near = min((e for e in at.values() if e is not far and e["room"]), key=lambda e: math.hypot(e["u"] - far["u"], e["v"] - far["v"])) if far and far["room"] else None
        if near:
            far["z"] = round(line[-1][1] - line[0][1], 1)
            # drawn over its passage, from the house to the door: the heights are the survey's, the line is the drawing's
            (h0, _, h1, _), (_, v0, _, v1) = (next(r["rect"] for r in lay["rooms"] if r["id"] == e["room"]) for e in (near, far))
            mid, edge = (v0 + v1) / 2, h1 if far["u"] > h1 else h0
            k = abs(far["u"] - edge) / line[-1][0]
            spec.setdefault("hills", []).append({"from": [edge, mid], "to": [far["u"], mid], "across": [v0, v1], "line": [[round(d * k, 1), round(z - line[0][1], 1)] for d, z in line],
                                                 "src": {"class": "sourced", "refs": [{"id": "usgs-3dep", "class": "sourced", **{k: lib["sources"]["usgs-3dep"][k] for k in ("title", "url")}}]}})
    # elevators: MTA asset inventory rows, placed by their data point unless the layout moves them (with a reason);
    # z lists every landing the record's note names
    spec["equipment"] = []
    for e in lay.get("equipment", []):
        r = rows[e["code"]]
        u, v = e.get("at") or to_uv(*to_xy(float(r["lat"]), float(r["lon"])))
        stops = sorted(e["z"])
        spec["equipment"].append({**record(e["code"]), "kind": r["type"].lower(), "u": round(u, 1), "v": round(v, 1),
                                  "z0": stops[0], "z1": stops[-1], "stops": stops, "moved": e.get("why"),
                                  "src": {"class": "derived" if e.get("at") else "sourced", "refs": [table["ene"]]}})
    spec["street_plan"] = street_plan(cid, to_uv, spec["rooms"])
    errs = validate(spec)
    if errs:
        raise SystemExit("\n".join(errs))
    st = os.path.join(library.ROOT, "stations", f"{lay['hub']['id'] if 'hub' in lay else cid}.json")
    spec["amenities"] = amenities({k: ln.get("stop") for k, ln in lay["lines"].items()})
    spec["people"] = people(lib, {s["stop"] for s in spec["stops"].values()})
    # an entrance's sign names every train its station is a way to, whichever drawing it stands in
    spec["served"] = {r: route_of[r] for r in (spec["people"] or {}).pop("routes", []) if r in route_of} if spec["people"] else {}
    spec["lint"] = lay.get("lint", []) + (library.lint(lib, lay, json.load(open(st))) if os.path.exists(st) else []) + \
        rules.length_lint(lay["rooms"], lay["lines"], rules.osm_platforms([ln["stop"] for ln in lay["lines"].values() if ln.get("stop")]), to_uv)
    for w in spec["lint"]:
        print("  lint", w)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    json.dump(spec, open(out_path, "w"), separators=(",", ":"))
    print(f"wrote {out_path}: {len(spec['rooms'])} rooms, {len(spec['tracks'])} tracks, {len(spec['entrances'])} entrances")
    for k, s in spec["stops"].items():
        print("  stop", k, s)
    # registry of drawn complexes: the app's map pins and "drawn in detail" stations come from here
    ix_path = os.path.join(os.path.dirname(out_path), "index.json")
    ix = json.load(open(ix_path)) if os.path.exists(ix_path) else {"complexes": []}
    # a rebuilt complex keeps its place: the first in the registry is the one the app opens on
    entry = {"id": spec["id"], "name": spec["name"], "short": lay.get("view", {}).get("short", spec["name"]),
             "file": os.path.basename(out_path), "anchor_stop": lay["anchor_stop"], "built": spec["built"],
             **{k: lay[k] for k in ("template", "hub") if k in lay},
             **({"riders": spec["people"]["riders_12mo"]} if spec["people"] else {}),  # the map's peeks: busiest first
             "stops": [s for k, x in spec["stops"].items() for s in (x["stop"], *lay["lines"][k].get("with", []))]}
    ix["complexes"] = register(ix["complexes"], entry)
    json.dump(ix, open(ix_path, "w"), indent=1)
    print(f"wrote {ix_path}: {len(ix['complexes'])} complexes")


if __name__ == "__main__":
    build(*sys.argv[1:4])
