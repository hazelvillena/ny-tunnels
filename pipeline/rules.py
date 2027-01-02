"""Rules that derive geometry from open data where no drawing or published figure gives it.

Each rule returns its value with a note saying how it was reached, so the drawing can show what it knows
(docs/data-and-provenance.md). Inputs are the per-complex files pipeline/fetch writes to web/public/data/open/.

    python3 pipeline/rules.py            prints what the rules give for every complex
"""
import functools, glob, json, math, os, re, statistics

HERE = os.path.dirname(os.path.abspath(__file__))
OPEN = os.path.join(HERE, "..", "web", "public", "data", "open")
UP = ("Elevated", "Viaduct", "Embankment")
WINDSCREEN = 7.0  # ft: how high a windscreen stands over its platform (library/typology.json elevated)
DECK = 1.5  # ft: a floor laid across an open cut, over the canopies under it; estimated
RAISED = 9.0  # ft: a platform this far over the street has its rails 5 ft up, past what a sloping street can account for (library/heights.json)  # platforms above the street; everything else goes down
SPREAD = 3.0   # ft: landings reached two ways that disagree by more are reported, not hidden
HALL_ROOM = 10.0  # ft from a hall's floor to the one over or under it: 9 ft of headroom (the 9 ft the builder gives it) and a slab
DEPTH = (3.0, 200.0)  # ft: a summed level outside this is a misread record, not a station


@functools.cache
def open_complexes():
    """Every complex file pipeline/fetch wrote, or none before the first fetch. Read once; don't change them."""
    return [json.load(open(p)) for p in sorted(glob.glob(os.path.join(OPEN, "complexes", "*.json")))]


def named_routes(text):
    """Route bullets a record's free text names: "R/W", "1 platform", "E Line", "A/C & J/Z service"."""
    out = re.findall(r"\b([1-7A-Z])(?=/[1-7A-Z]\b)|(?<=/)([1-7A-Z])\b|\b([1-7A-Z]) (?:[Ll]ine|train|platform|service)\b", text)
    return [x for g in out for x in g if x]


# mezzanines from the street down (an el counts them the other way); an escalator's record names its ends in either order
DOWN = ("street", "upper mezzanine", "mezzanine_1", "transfer mezzanine", "intermediate mezzanine", "central mezzanine",
        "western mezzanine", "eastern mezzanine", "mezzanine_2", "lower mezzanine", "platform")


def landings(e):
    """Where an elevator or escalator stops, first to last: an elevator's own record says; an escalator's is read from the
    MTA's words for what it serves ("mezzanine to 7 platform for ..."). [] where the words name no single place."""
    links = e.get("links") or []
    if not links and e.get("kind") != "escalator":
        return links
    def place(text):
        m = re.search(r"(?:(upper|lower|intermediate|central|western|eastern|transfer)\s+)?(mezzanine|platform|overpass)", text, re.I)
        if m and m[2].lower() == "overpass":
            return "mezzanine_1"
        if m and re.search(r"\bPATH\s+$", text[:m.start()]):
            return None  # the other railroad's hall, not one of the station's own
        if not m:
            return "street" if re.search(r"\b(street|St|Ave?|Blvd|Sq|entrance|corner)\b", text) else None
        return "platform" if m[2].lower() == "platform" else f"{m[1].lower()} mezzanine" if m[1] else "mezzanine_1"
    ends = re.split(r"\s+to\s+", re.split(r"\s(?:for|and access)\s", e.get("serving") or "")[0], maxsplit=1)
    got = [place(t) for t in ends]
    if len(links) > 1:  # some records list the street for an elevator whose words run from mezzanine to platform: the words win
        return [l for l in links if l != "street"] if len(got) == 2 and None not in got and "street" not in got and len(links) > 2 else links
    if links:  # an elevator whose record leaves out where it starts
        return [got[0], *links] if len(got) == 2 and got[0] and got[0] not in links else links
    return got if len(got) == 2 and None not in got and got[0] != got[1] else []


def public(e):
    """Whether riders use a machine: the inventory lists the yards' and shops' own too."""
    return not re.search(r"\b(freight|yard|barn|depot|storage)\b", f"{e.get('notes') or ''} {e.get('serving') or ''}", re.I)


def stop_of(e, stops, filed):
    """Which stop of a complex a machine serves, {stop: routes}: the one whose trains its words name, else where it is filed."""
    said = set(named_routes(re.split(r"\s(?:for|and access)\s", e.get("serving") or "")[0]))
    return filed if filed in stops and (not said or said & set(stops[filed])) else next((s for s, on in stops.items() if said & set(on)), filed)


def machines(cx):
    """{GTFS stop: [the elevators and escalators riders use there]}."""
    stops, by_mrn = {s["gtfs_stop_id"]: s["routes"] for s in cx.get("stops", [])}, {s["station_mrn"]: s["gtfs_stop_id"] for s in cx.get("stops", [])}
    out = {s: [] for s in stops}
    for e in cx.get("equipment", []):
        if public(e) and (at := stop_of(e, stops, by_mrn.get(e["station_mrn"]))) in out:
            out[at].append(e)
    return out


def levels(cx):
    """{gtfs_stop_id: {landing: (z, [each way's z], [codes])}} from one complex's elevator and escalator records.

    Every record with a rise and its landings (street, mezzanines, platform; first to last) is an
    edge of that rise. Levels are walked out from the street (0), summing rises: down for a subway, up for an
    elevated line. A level reached more than one way takes the median."""
    stops = {s["station_mrn"]: s for s in cx.get("stops", [])}
    edges = {}
    for e in cx.get("equipment", []):
        links, rise, mrn = landings(e), e.get("rise_ft"), e.get("station_mrn")
        if len(links) < 2 or not rise or mrn not in stops or set(named_routes(e.get("serving", ""))) - set(stops[mrn]["routes"]):
            continue  # a record that names another station's routes is filed under the wrong station
        if e.get("kind") == "escalator":
            up = stops[mrn]["structure"].split(";")[0].strip() in UP
            links = sorted(links, key=lambda l: DOWN.index(l) * (-1 if up and "mezzanine" in l else 1) + 20 * (up and l != "street"))
        key = lambda l: "street" if l == "street" else (mrn, l)
        edges.setdefault(key(links[0]), []).append((key(links[-1]), rise, e["code"]))
        edges.setdefault(key(links[-1]), []).append((key(links[0]), -rise, e["code"]))
    seen, queue = {"street": [0.0]}, ["street"]
    via = {}
    while queue:
        a = queue.pop(0)
        za = statistics.median(seen[a])
        for b, rise, code in edges.get(a, []):
            if b == "street":
                continue
            sign = 1 if stops[b[0]]["structure"].split(";")[0].strip() in UP else -1
            z = za + sign * rise
            if b not in seen:
                queue.append(b)
            seen.setdefault(b, []).append(z)
            via.setdefault(b, []).append(code)
    out = {}
    for (mrn, landing), zs in ((k, v) for k, v in seen.items() if k != "street"):
        for sid in stops[mrn]["gtfs_stop_id"].split("/"):
            out.setdefault(sid, {})[landing] = (round(statistics.median(zs), 1), zs, sorted(set(via[(mrn, landing)])))
    return out


def depth_from_rises(cx):
    """Platform level per GTFS stop, summed from the machines' rises (levels): {gtfs_stop_id: (z, note)}."""
    out = {}
    for sid, at in levels(cx).items():
        z, zs, codes = at.get("platform", (0, [0], []))
        spread = max(zs) - min(zs)
        if DEPTH[0] <= abs(z) <= DEPTH[1]:
            out[sid] = (z, f"Summed from MTA elevator and escalator rises ({', '.join(codes)})" + (f"; records disagree by {spread:.0f} ft" if spread > SPREAD else ""))
    return out


def agree(zs):
    """Whether most of these readings of one height lie within SPREAD of their median: a misread record is outvoted, two
    halls under one name are not."""
    mid = statistics.median(zs)
    return sum(abs(z - mid) <= SPREAD for z in zs) * 2 > len(zs)


def hall_level(cx, sid, names, top):
    """(z, codes) of the hall whose landings are `names`, by the machines' rises: below (an el: above) the street, else
    off the platform at `top`. A name of its own beats "the mezzanine", which a record may say of any. None where no
    record says, where they disagree, or where the hall would not fit between the two."""
    at, up = levels(cx).get(sid, {}), 1 if top > 0 else -1
    for n in sorted(names, key=lambda n: (n == "mezzanine_1", DOWN.index(n))):
        if n in at and agree(at[n][1]):
            z, codes = up * abs(at[n][0]), at[n][2]
        else:
            mine = [e for e in machines(cx).get(sid, []) if e.get("rise_ft") and set(landings(e)) == {n, "platform"}]
            if not mine or not agree([e["rise_ft"] for e in mine]):
                continue
            z, codes = top - up * statistics.median(e["rise_ft"] for e in mine), sorted(e["code"] for e in mine)
        if HALL_ROOM <= abs(z) and abs(top) - abs(z) >= HALL_ROOM:
            return round(z, 2), codes
    return None


def passing_routes(stop, system, near):
    """Routes whose GTFS shapes pass within near ft of a stop without serving it: express tracks run here."""
    from shapely.geometry import LineString, Point
    at = Point(stop["x"], stop["y"])
    close = lambda ln: len(ln) > 1 and LineString([a[:2] for a in ln]).distance(at) < near
    return sorted(r["name"] for r in system["routes"] if r["name"] not in stop["routes"] and any(close(ln) for ln in r["lines"]))


def express_stop(stop, system, along, skip=()):
    """An express stop (library platform type.express: two islands): a route stopping here skips the next stop along
    the line, either way, that another route from here serves. Skip-stop routes skip by pattern, not by track."""
    rs = set(stop["routes"]) - set(skip)
    nxt = {}
    for s in system["stations"]:
        if s["id"] == stop["id"] or not rs & set(s["routes"]):
            continue
        a, d = along(s["x"], s["y"]), math.hypot(s["x"] - stop["x"], s["y"] - stop["y"])
        k = a > 0
        if a and (k not in nxt or d < nxt[k][0]):
            nxt[k] = (d, set(s["routes"]))
    return len(rs) > 1 and any(rs - r for _, r in nxt.values())


def surveyed(divisions):
    """{GTFS stop: (platform z, levels or None, note)} of every rail height the laser survey gives clearly
    (library/heights.json), a platform's height added for the stop's division {stop: IRT | BMT | IND | SIR}."""
    import library
    from template import LEVEL_DROP
    lib = library.load()
    doc = lib["heights"]
    title = lib["sources"][doc["src"]]["title"]
    out = {}
    for sid, rail in doc["clear"].items():
        z, two = round(rail + library.v(lib, "platform", f"height.{'A' if divisions[sid] == 'IRT' else 'B'}"), 1), sid in doc["top"]
        out[sid] = (z, [z, round(z - LEVEL_DROP, 1)] if two else None, f"The rails lie {abs(rail)} ft {'above' if rail > 0 else 'below'} the street beside them: {title}" + ("; the lower deck is estimated" if two else ""))
    return out


def label(st):
    return st["structure"].split(";")[0].strip()


def raised(st):
    """Whether a stop is drawn over the street: filed so, or measured further above it than a measurement can be out.
    The MTA files a whole stretch of line under one label, so a label alone never puts a stop in a cut."""
    return label(st) in UP or st["z"] > RAISED


def banked(st):
    """Whether a raised stop stands on filled ground: filed so, or filed as lying on or in the ground and measured above it."""
    return raised(st) and label(st) not in ("Elevated", "Viaduct")


def open_air(st, tunnel):
    """How a stop on or below the street stands in the open (library/typology.json elevated): in a cut, or on the ground
    where a windscreen on its platform reaches over the street. None for a tunnel, a raised stop, and one filed in a cut
    whose article puts it under a roof (library/tunnel.json `cover.underground`)."""
    if raised(st) or label(st) not in ("Open Cut", "At Grade") or st["id"] in tunnel["by_id"]["cover.underground"]["stops"]:
        return None
    return "open_cut" if st["z"] <= -WINDSCREEN else "at_grade"


def rises_by_stop():
    """depth_from_rises for every fetched complex, keyed by GTFS stop id."""
    out = {}
    for cx in open_complexes():
        out.update(depth_from_rises(cx))
    return out


def osm_platforms(stop_ids):
    """OpenStreetMap platform outlines ({length_ft, pts in the system frame}) of every fetched complex that serves
    one of these GTFS stops."""
    return [p for cx in open_complexes() if {s["gtfs_stop_id"] for s in cx.get("stops", [])} & set(stop_ids)
            for p in cx.get("osm_platforms", []) if p.get("pts")]


def length_lint(rooms, lines, osm, to_uv, tol=30):
    """Drawn platforms against the OpenStreetMap outline that matches them best (most overlap for its size, and
    naming the platform's routes when the outline names any): one warning per platform whose length differs by
    more than `tol` ft. Outlines at other levels overlap in plan, hence the name check."""
    from shapely.geometry import Polygon, box
    shapes = [(Polygon([to_uv(x, y) for x, y in p["pts"]]).buffer(0), p["length_ft"], set(re.findall(r"\b([1-7A-Z])\b", p.get("name", "").partition("(")[2])))
              for p in osm if len(p["pts"]) > 2]
    out = []
    for r in rooms:
        if r.get("kind") != "platform" or r.get("mate"):
            continue
        b, routes = box(*r["rect"]), set(lines.get(r.get("line"), {}).get("routes", []))
        iou = lambda s: s[0].intersection(b).area / s[0].union(b).area
        hit = max([s for s in shapes if not s[2] or s[2] & routes], key=iou, default=None)
        if not hit or iou(hit) < 0.05:
            continue
        drawn = max(r["rect"][2] - r["rect"][0], r["rect"][3] - r["rect"][1])
        if abs(drawn - hit[1]) > tol:
            out.append(f"length: {r['id']} is drawn {drawn:.0f} ft, OpenStreetMap maps {hit[1]} ft")
    return out


def platform_length(consist_ft, osm_ft=None, margin=10):
    """A platform's length: the mapped outline when OpenStreetMap has one, else the longest train in service plus
    `margin` ft. Returns (ft, class, note)."""
    if osm_ft:
        return osm_ft, "derived", f"OpenStreetMap platform outline, {osm_ft} ft"
    return math.ceil(consist_ft + margin), "estimated", f"Longest train in service ({consist_ft:.0f} ft) plus {margin} ft"


def roof(line, tunnel):
    """What the roof of a line's box is made of (library/tunnel.json `roof.*`): its stop's own entry, else the steel
    beams and jack arches of the cut-and-cover lines. None for a line in the open."""
    if line.get("structure", "subway") != "subway":
        return None
    e = next((e for e in tunnel["entries"] if e["id"].startswith("roof.") and line.get("stop") in e.get("stops", [])), tunnel["by_id"]["roof.jack_arch"])
    note = " ".join(x for x in (e["applies"][0].upper() + e["applies"][1:] + ".", e.get("note")) if x)
    size = tunnel["by_id"]["vault.size"]["v"].get(line.get("stop"), {}) if e["v"]["kind"] == "vault" else {}
    return {**e["v"], **({"size": size} if size else {}), "note": note, "refs": e.get("src", [])}


def clear(line, room, rooms, tunnel):
    """Why a platform has no columns (library/tunnel.json `columns.*` and `roof.vault`), or None where it has them."""
    stop, mine = line.get("stop"), [r for r in rooms if r["kind"] == "platform" and r.get("line") == room.get("line")]
    said = {"columns.none": True, "columns.none_north": room["rect"][0] == max(r["rect"][0] for r in mine),  # +v is north, and trains keep right
            "columns.none_lower": room["z"] < max(r["z"] for r in mine) - 6, "roof.vault": True, "roof.vault_twin": True}
    return next((k for k, here in said.items() if here and stop in tunnel["by_id"][k]["stops"]), None)


def track_src(track, shape_uv, near=20.0):
    """A track's provenance from the GTFS shapes of its routes (already in the complex frame, [[(u, v)...]...]):
    derived when its centreline typically (median of 11 samples along its range) lies within `near` ft of a shape,
    else estimated. One shape runs down the middle of a line's tracks and system.json simplifies it to 12 ft, so
    `near` allows half a track spacing plus that."""
    a0, a1 = track["range"]
    samples = [a0 + (a1 - a0) * k / 10 for k in range(11)]
    pts = [(track["at"], s) if track["axis"] == "v" else (s, track["at"]) for s in samples]

    def dist(p, line):
        best = math.inf
        for (x0, y0), (x1, y1) in zip(line, line[1:]):
            dx, dy = x1 - x0, y1 - y0
            t = max(0.0, min(1.0, ((p[0] - x0) * dx + (p[1] - y0) * dy) / (dx * dx + dy * dy or 1)))
            best = min(best, math.hypot(p[0] - x0 - t * dx, p[1] - y0 - t * dy))
        return best

    if not shape_uv:
        return {"class": "estimated", "note": "Placed by hand; not in the subway GTFS"}
    off = min(statistics.median(dist(p, ln) for p in pts) for ln in shape_uv)
    if off <= near:
        return {"class": "derived", "note": f"Follows its GTFS route shape (typically {off:.0f} ft off its centreline)"}
    return {"class": "estimated", "note": f"Placed by hand; its GTFS route shape runs {off:.0f} ft away"}


GRADE = 1.0  # ft: an end this near the street's level is at the street


def flight_type(z0, z1, width, wide):
    """Which stair a flight is (library/typology.json, family stair), from the levels it joins and how wide it is drawn:
    down from the sidewalk, up to an el, or inside; inside, one wider than `wide` ft is the kind with a middle rail."""
    lo, hi = sorted((z0, z1))
    return "el_stair" if lo > -GRADE else "street_stair" if abs(hi) < GRADE else "wide_stair" if width > wide else "internal_stair"


def entrance_type(lib, stop, way_in=""):
    """What stands round a stop's street stairs: a plain railing where the MTA's type says it is in a building, else the
    kind its photo shows (library/entrances.json), else the usual one."""
    if "Easement" in way_in:
        return "in_building"
    shown = lib["entrances"]["by_id"]["shown"]["v"]
    return next((t for t, stops in shown.items() if stop in stops), lib["typology"]["families"]["entrance"]["default"])


def house_type(lib, stop):
    """The building over a stop's elevators, where a source describes it (library/entrances.json), else None."""
    return next((t for t, stops in lib["entrances"]["by_id"]["house"]["v"].items() if stop in stops), None)


if __name__ == "__main__":
    got = rises_by_stop()
    print(f"{len(got)} stops get a platform level from summed rises")
    for sid, (z, note) in sorted(got.items())[:12]:
        print(f"  {sid:5} {z:+7.1f}  {note}")


UNDER = 20.0   # ft: platform to platform where one line passes under another (box roof, slab, trackbed and car floor)
BETWEEN = 34.0 # and where one lies along the other, with a mezzanine between them (W 4 St)
MEZZ = 28.0    # ft: a platform with a mezzanine over it lies at least this deep (9 ft of headroom each, slabs, and cover)


SEEN = {"columns": "columns", "trim": "tile band", "tablet": "name tablet", "field": "wall"}  # what a photo adds to a station's paint


LEGIBLE = 3.0  # contrast, lighter to darker, that large letters need (WCAG 2.2, 1.4.3)


def legible(a, b):
    """The contrast between two colours, words or hex: 1 (the same) to 21."""
    import library
    def light(c):
        c = c if c.startswith("#") else library.shade(c)
        return sum(k * (x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for k, x in zip((0.2126, 0.7152, 0.0722), (int(c[i:i + 2], 16) / 255 for i in (1, 3, 5))))
    lo, hi = sorted((light(a), light(b)))
    return (hi + 0.05) / (lo + 0.05)


def paint(said, color, elevated, usual, seen={}):
    """The colours a station is drawn in, {part: (colour words or hex, why)}: what its article says (library/colors.json),
    else what its photo shows (library/seen.json; an article that gives the tile band speaks for the wall), else `usual`,
    the word most articles use for that part of an el, else its line's colour. A guess never covers a large surface: a
    canopy no article describes stays bare metal."""
    out = {k: (v, "") for k, v in said.items() if k not in ("name", "src")}
    for k, part in SEEN.items():
        if k in seen and (k == "columns" or "trim" not in said):
            out.setdefault(k, (seen[k], f"In its {'photo' if 'photo' in seen else 'article'}: {part} {seen[k]}."))
    if elevated:
        out.setdefault("canopy", ("silver", "No record of the canopy's colour: drawn as bare metal."))
        for k in ("windscreen", "frame"):
            out.setdefault(k, (usual[k], f"No record of the {k}: {usual[k]}, as most articles on elevated stations say."))
        out.setdefault("columns", (out["frame"][0], "Columns painted like the canopy frame."))
        return out
    band = out.get("trim", (None,))[0]
    out.setdefault("trim", (color, "No record of the tile band: drawn in the line's colour."))
    out.setdefault("border", (color if not band else "white" if band == "white" else "black", ""))  # a white band is no band
    # nobody hangs a name that cannot be read: of the tablet and its letters, the one no source gives is the one that gives way
    for part, other, usual_, else_ in (("tablet", "letters", "black", "white"), ("letters", "tablet", "white", "black")):
        reads = other not in out or legible(usual_, out[other][0]) >= LEGIBLE
        out.setdefault(part, (usual_ if reads else else_, ""))
    out.setdefault("columns", (out["trim"][0], "No record of the column paint: it follows the tile band."))
    return out


def floor(seen, elevated):
    """(type, colour, panel or None, why): what a station's platforms are laid with. Its photo or article where one says
    (library/seen.json); else concrete, the commonest floor in the photos: grey in the open air, warmer under lamps."""
    if "floor" in seen:
        what = f"{seen['color']} {seen['floor']}" + (f" framed in {seen['panel']}" if "panel" in seen else "")
        return seen["floor"], seen["color"], seen.get("panel"), f"Platform floor: {what}, as {'its photo shows' if 'photo' in seen else 'its article says'}. The shade is approximate."
    return "concrete", "grey" if elevated else "tan", None, "No record of the floor: drawn as concrete, the commonest."


def settle(stations, complexes, share):
    """Depths nobody has published, made to fit together. A platform whose elevator records name a mezzanine over it lies
    deep enough for one; and where two lines of a complex cross, the one OpenStreetMap maps lower passes under the other.
    A stop whose neighbours on its line are both known, and both far deeper, lies on the grade between them.
    Only a depth that is the default for its kind of line moves; it becomes an estimate, with the reason in its note."""
    from shapely.geometry import Polygon
    by, soft = {s["id"]: s for s in stations}, {s["id"] for s in stations if s["depth_src"] == "default"}
    def move(s, z, why):
        s.update(z=round(z, 1), depth_src="estimated", depth_note=(s["depth_note"] + "; " if s["depth_note"] else "") + why)
    known = {s["id"]: s["z"] for s in stations if s["id"] not in soft}
    for s in [by[i] for i in sorted(soft)]:
        # the stops next to it on its line: the nearest, and the nearest of those on its other side
        gap = lambda o: math.dist((s["x"], s["y"]), (o["x"], o["y"]))
        line = sorted((o for o in stations if o["line"] == s["line"] and o is not s), key=gap)
        a = line[0] if line else None
        b = next((o for o in line if (o["x"] - s["x"]) * (a["x"] - s["x"]) + (o["y"] - s["y"]) * (a["y"] - s["y"]) < 0), None)
        if s["z"] < 0 and b and a["id"] in known and b["id"] in known and s["z"] > max(known[a["id"]], known[b["id"]]) + UNDER:
            move(s, known[a["id"]] + (known[b["id"]] - known[a["id"]]) * gap(a) / (gap(a) + gap(b)), f"between {a['name']} and {b['name']}, which lie deeper")
    for cx in complexes:
        ids = {s["station_mrn"]: s["gtfs_stop_id"] for s in cx["stops"]}
        for e in cx.get("equipment", []):
            s = by.get(ids.get(e.get("station_mrn")))
            if s and s["id"] in soft and -MEZZ < s["z"] < 0 and e.get("links") == ["mezzanine_1", "platform"]:
                move(s, -MEZZ, f"deep enough for the mezzanine {e['code']} serves")
        if len(cx["stops"]) < 2:
            continue
        parts = []
        for sid, (outlines, _) in share(cx, by).items():
            if outlines and by[sid]["z"] < 0:
                parts.append((max(-float(p.get("level", "0")) for p in outlines), sid, [Polygon(p["pts"]).buffer(8) for p in outlines]))
        parts.sort(key=lambda p: p[0])
        for i, (lb, b, gb) in enumerate(parts):
            for la, a, ga in parts[:i]:
                gap = BETWEEN if math.dist((by[a]["x"], by[a]["y"]), (by[b]["x"], by[b]["y"])) < 5 else UNDER
                if la == lb or not any(x.intersects(y) for x in ga for y in gb) or by[a]["z"] - by[b]["z"] >= gap:
                    continue
                if b in soft:
                    move(by[b], by[a]["z"] - gap, f"passes under {by[a]['line']}")
                elif a in soft:
                    move(by[a], min(-15.0, by[b]["z"] + gap), f"passes over {by[b]['line']}")
    # and two lines whose tracks cross just off their platforms: the one already deeper goes under
    groups = {}
    for s in stations:
        if s["z"] < 0 and "bearing" in s:
            groups.setdefault(s["complex"], []).append(s)
    for s, o in ((s, o) for g in groups.values() for i, s in enumerate(g) for o in g[:i]):
        hi, lo = sorted((s, o), key=lambda x: -x["z"])
        if hi["z"] - lo["z"] < UNDER and lines_cross(hi, lo):
            if lo["id"] in soft:
                move(lo, hi["z"] - UNDER, f"passes under {hi['line']}")
            elif hi["id"] in soft:
                move(hi, min(-15.0, lo["z"] + UNDER), f"passes over {lo['line']}")


def halls_over(stations, facts):
    """An island platform between its tracks is reached from a hall over them, unless its article puts the turnstiles at
    platform level: a stair straight down to it would cross a track at train height. So a subway island whose depth
    nobody has published lies deep enough for that hall. facts: {GTFS stop: its entry in library/stations}. Returns the ids moved."""
    moved = []
    for s in stations:
        if s["id"] not in facts:
            continue
        f = facts[s["id"]]
        kind = str(f.get("platform", ""))
        if s["depth_src"] == "default" and s["structure"] == "Subway" and -MEZZ < s["z"] < 0 and "island" in kind and "side" not in kind and f.get("fare") != "platform level":
            s.update(z=-MEZZ, depth_src="estimated", depth_note=(s["depth_note"] + "; " if s["depth_note"] else "") + "deep enough for the hall over its tracks")
            moved.append(s["id"])
    return moved


def station_facts(complexes, root=os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "library")):
    """{GTFS stop: what its station file says}, for every stop with stairs of its own to the street and no interior mapped (library/interiors)."""
    files = [json.load(open(f)) for f in glob.glob(os.path.join(root, "stations", "*.json"))]
    by = {str(d["complex"]): d["stations"] for d in files if "complex" in d}
    return {s["gtfs_stop_id"]: got for cx in complexes if any(e["type"] != "Station House" for e in cx.get("entrances", [])) and not os.path.exists(os.path.join(root, "interiors", f"{cx['id']}.json"))
            for s in cx["stops"] for d in [by.get(str(cx["id"]), {})] if (got := d.get(str(s["station_mrn"])) or d.get(s["gtfs_stop_id"]))}


def lines_cross(a, b, reach=400.0):
    """Whether two stops' tracks cross within reach (ft, half a platform and its approach) of both stops."""
    (ax, ay), (bx, by) = ((math.sin(math.radians(s["bearing"])), math.cos(math.radians(s["bearing"]))) for s in (a, b))
    x, dx, dy = ax * by - ay * bx, b["x"] - a["x"], b["y"] - a["y"]
    return abs(x) > 0.42 and max(abs(dx * by - dy * bx), abs(dx * ay - dy * ax)) <= reach * abs(x)  # 0.42: 25 degrees


def station_rows(raw):
    """MTA Subway Stations, one dict per stop, keyed as the data.ny.gov API names them ("GTFS Stop ID" or gtfs_stop_id)."""
    import csv
    with open(os.path.join(raw, "mta_stations.csv")) as f:
        return [{k.lower().replace(" ", "_"): v for k, v in r.items()} for r in csv.DictReader(f)]
