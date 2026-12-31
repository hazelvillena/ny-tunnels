"""Load the reference library (library/) and lint a complex against it.
    python3 pipeline/library.py            # check the library itself
Lint findings are warnings: they flag where a layout disagrees with records or standards."""
import collections, json, os, re, sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "library")
CONF = ("record", "source", "standard", "historic", "vendor", "inferred")
TOPICS = ("track", "tunnel", "platform", "cars", "circulation", "fittings", "entrances")

PAINTS = json.load(open(os.path.join(ROOT, "paints.json")))


def route_colors(system):
    """The MTA's colour of every route: the map's own; one it does not draw (W, Z) takes the colour found at every stop it makes."""
    drawn, out = {r["name"]: r["color"] for r in system["routes"]}, {}
    for s in system["stations"]:
        for r in s["routes"]:
            here = [drawn[x] for x in s["routes"] if x in drawn]
            out[r] = [drawn[r]] if r in drawn else [c for c in out.get(r, here) if c in here]
    return {r: c[0] for r, c in out.items() if c}


def shade(words):
    """The hex a colour name is drawn in: its named paints mixed, then lightened or deepened by its tone words."""
    names = re.findall(r"[a-z]+", words.lower())
    paints, tones = [PAINTS["paint"][n] for n in names if n in PAINTS["paint"]], [PAINTS["tone"][n] for n in names if n in PAINTS["tone"]]
    named = [n for n in names if n in PAINTS["own"]]  # "hunter green" is hunter
    if named:
        paints = [PAINTS["paint"][named[-1]]]
    if not paints:
        return None
    rgb = [sum(int(p[i:i + 2], 16) for p in paints) / len(paints) for i in (1, 3, 5)]
    for t in tones:
        rgb = [c + (255 - c) * t if t > 0 else c * (1 + t) for c in rgb]
    return "#" + "".join(f"{round(c):02x}" for c in rgb)


def load():
    lib = {"sources": json.load(open(os.path.join(ROOT, "sources.json"))),
           "typology": json.load(open(os.path.join(ROOT, "typology.json"))),
           "people": json.load(open(os.path.join(ROOT, "people.json")))}
    # what most articles say of an elevated station's frame and windscreen: the rule where one says nothing
    lib["colors"] = json.load(open(os.path.join(ROOT, "colors.json")))
    lib["heights"] = json.load(open(os.path.join(ROOT, "heights.json")))
    lib["seen"] = json.load(open(os.path.join(ROOT, "seen.json")))
    lib["usual"] = {k: collections.Counter(c[k] for c in lib["colors"].values() if k in c).most_common(1)[0][0] for k in ("windscreen", "frame")}
    for t in TOPICS:
        doc = json.load(open(os.path.join(ROOT, f"{t}.json")))
        lib[t] = doc
        doc["by_id"] = {e["id"]: e for e in doc.get("entries", [])}
    return lib


def save_typology(doc):
    """Write typology.json in its house form: one family header per line, one type per line."""
    j = lambda o: json.dumps(o, ensure_ascii=False)
    fams = ",\n".join(f'  {j(f)}: {{{", ".join(f"{j(k)}: {j(v)}" for k, v in fam.items() if k != "types")}{", " if len(fam) > 1 else ""}"types": [\n'
                       + ",\n".join(f"   {j(t)}" for t in fam["types"]) + "]}" for f, fam in doc["families"].items())
    head = "".join(f" {j(k)}: {j(v)},\n" for k, v in doc.items() if k != "families")
    open(os.path.join(ROOT, "typology.json"), "w").write("{" + head[1:] + ' "families": {\n' + fams + "\n }\n}\n")


def check(lib):
    errs = []
    for t in TOPICS:
        for e in lib[t].get("entries", []):
            if e.get("conf") not in CONF:
                errs.append(f"{t}.{e['id']}: bad conf {e.get('conf')}")
            if e["conf"] != "inferred" and not e.get("src"):
                errs.append(f"{t}.{e['id']}: {e['conf']} entry needs a source")
            errs += [f"{t}.{e['id']}: unknown source {s}" for s in e.get("src", []) if s not in lib["sources"]]
    for f, fam in lib["typology"]["families"].items():
        for t in fam["types"]:
            if t.get("conf") not in CONF:
                errs.append(f"typology.{f}.{t['id']}: bad conf {t.get('conf')}")
            src = type_src(lib, f, t)
            if t.get("conf") != "inferred" and not src:
                errs.append(f"typology.{f}.{t['id']}: {t['conf']} type needs a source")
            errs += [f"typology.{f}.{t['id']}: unknown source {s}" for s in src if s not in lib["sources"]]
            # every type is checked by eye (docs/typology-protocol.md section 3): against its photo, else its note
            seen = t.get("review", {}).get("against")
            if seen != (t["photo"]["file"] if t.get("photo") else "note"):
                errs.append(f"typology.{f}.{t['id']}: no review against its {'photo' if t.get('photo') else 'note'}")
        errs += [f"typology.{f}: unknown ref {r}" for r in fam.get("ref", []) if not _entry(lib, r)]
    tiles = {t["id"] for t in lib["typology"]["families"]["wall_tile"]["types"]}
    errs += [f"typology.wall.{t['id']}: unknown tile {t['tile']}" for t in lib["typology"]["families"]["wall"]["types"] if t.get("tile") and t["tile"] not in tiles]
    floors = {t["id"] for t in lib["typology"]["families"]["floor"]["types"]}
    for k, c in lib["seen"].items():  # what a station's photo shows
        errs += [f"seen.{k}: unknown floor {c.get('floor')}"] * (c.get("floor") not in (None, *floors))
        errs += [f"seen.{k}: no floor shade for {c[f]}" for f in ("color", "panel") if f in c and c[f] not in PAINTS["floor"]]
        errs += [f"seen.{k}: no shade for {c[f]}" for f in ("columns", "trim", "tablet", "field") if f in c and not shade(c[f])]
        errs += [f"seen.{k}: needs a photo or a source"] * (not c.get("photo") and c.get("src") not in lib["sources"])
    errs += [f"colors.{k}: unknown source {c['src']}" for k, c in lib["colors"].items() if c["src"] not in lib["sources"]]
    # people (library/people.json): each persona says who they are, and no colour list is empty
    ps = lib["people"]["personas"] + lib["people"]["guests"]
    errs += [f"people.{p['id']}: needs a name, a note, a height in ft and a share" for p in ps if not (p.get("name") and p.get("note") and (0 if p.get("animal") else 3) < p.get("h", 0) < 7 and "share" in p)]
    errs += [f"people.{p['id']}: no colours for {k}" for p in ps for k, v in p["color"].items() if not v]
    if len({p["id"] for p in ps}) != len(ps):
        errs.append("people: duplicate id")
    for k, c in lib["cars"]["classes"].items():
        errs += [f"cars.{k}: unknown source {s}" for s in c["src"] if s not in lib["sources"]]
    return errs


def _entry(lib, key):
    topic, k = key.split(".", 1)
    return lib.get(topic, {}).get("by_id", {}).get(k)


def type_src(lib, family, t):
    """Source ids for a type: its own, then the standards its family cites, then the family's record."""
    fam = lib["typology"]["families"][family]
    ids = [*t.get("src", []), *(s for r in fam.get("ref", []) for s in (_entry(lib, r) or {}).get("src", [])),
           *([fam["record"]] if fam.get("record") else [])]
    return list(dict.fromkeys(ids))


def typ(lib, family, tid):
    """A typology entry by family and id; unknown ids stop the build."""
    for t in lib["typology"]["families"][family]["types"]:
        if t["id"] == tid:
            return t
    raise SystemExit(f"unknown {family} type {tid}: add it to library/typology.json")


def v(lib, topic, key):
    return lib[topic]["by_id"][key]["v"]


def division(lib, routes):
    divs = {lib["cars"]["classes"][lib["cars"]["routes"][r]["cls"]]["div"] for r in routes if r in lib["cars"]["routes"]}
    return divs.pop() if len(divs) == 1 else None


def car_key(route, stop=None):
    """The library/cars.json key of a route bullet: the three shuttles share a bullet, not a train."""
    return {"9": "GS", "S": "FS", "H": "H"}.get((stop or "")[:1], route) if route == "S" else route


def consist(lib, route):
    """R-train: the class and car count a route runs, with the body dimensions the drawing needs."""
    r = lib["cars"]["routes"][route]
    c = lib["cars"]["classes"][r["cls"]]
    keys = ("div", "len", "w", "h", "floor", "doors", "door_in")
    return {"cls": r["cls"], "cars": r["cars"], **{k: c[k] for k in keys if c.get(k) is not None},
            "conf": r.get("conf", "source"), "src": r["src"]}


def lint(lib, lay, station):
    """Return warnings for a layout (pipeline/complexes/<id>.layout.json) against the library and the station file."""
    out = []
    rooms = {r["id"]: r for r in lay["rooms"]}
    # R-height: platform top above rail by division
    for t in lay["tracks"]:
        d = division(lib, lay["lines"][t["line"]].get("routes", []))
        if not d:
            continue
        want = v(lib, "platform", f"height.{d}")
        plats = [r for r in lay["rooms"] if r.get("line") == t["line"] and r.get("kind") == "platform"]
        best = min((abs(p["z"] - t["rail"] - want) for p in plats), default=99)
        if best > 0.1:
            out.append(f"height: track {t['id']} ({d} Div) platform should be {want} ft above rail, off by {best:.2f}")
    # recorded levels and rises from the station file
    for c in station.get("checks", []):
        a = rooms.get(c["room"])
        if not a:
            out.append(f"missing: {c['room']} ({c['why']})")
            continue
        z = a["z"] if "rel" not in c else a["z"] - rooms[c["rel"]]["z"] if c["rel"] in rooms else None
        if z is None:
            out.append(f"missing: {c['rel']} ({c['why']})")
        elif abs(z - c["z"]) > c.get("tol", 1.5):
            out.append(f"depth: {c['room']} is {z:+.1f} ft, record says {c['z']:+.2f} ({c['why']})")
    # platform lengths and widths from sources
    for k, s in station.get("platforms", {}).items():
        r = rooms.get(k)
        if not r:
            continue
        u0, v0, u1, v1 = r["rect"]
        ln, w = max(u1 - u0, v1 - v0), min(u1 - u0, v1 - v0)
        if "len" in s and abs(ln - s["len"]) > 5:
            out.append(f"length: {k} is {ln:.0f} ft, source says {s['len']}")
        if "w" in s:
            lo, hi = (s["w"], s["w"]) if isinstance(s["w"], (int, float)) else s["w"]
            if not lo - 0.5 <= w <= hi + 0.5:
                out.append(f"width: {k} is {w:.1f} ft, source says {s['w']}")
    # track and platform counts from the station's sources (infobox "Tracks", "Platforms")
    for k, ln in lay["lines"].items():
        f = station.get("stations", {}).get(str(ln.get("mrn")))
        if not f or "tracks" not in f:
            continue
        n, plats = sum(t["line"] == k for t in lay["tracks"]), sum(r.get("line") == k and r.get("kind") == "platform" for r in lay["rooms"])
        want = sum(int(n) for n in re.findall(r"\d+", f["platform"]))
        # (a track out of use may be gone: the MTA's survey says, pipeline/template.py)
        if not f.get("in_use", f["tracks"]) <= n <= f["tracks"] or plats != want:
            out.append(f"tracks: {k} draws {n} tracks and {plats} platforms, source says {f['tracks']} and {f['platform']}")
    # R-train: the longest consist must fit its platform
    for k, ln in lay["lines"].items():
        plats = [r for r in lay["rooms"] if r.get("line") == k and r.get("kind") == "platform"]
        if not plats:
            continue
        pl = max(max(r["rect"][2] - r["rect"][0], r["rect"][3] - r["rect"][1]) for r in plats)
        for rt in ln.get("routes", []):
            if rt in lib["cars"]["routes"]:
                c = consist(lib, rt)
                if c["cars"] * c["len"] > pl + 5:
                    out.append(f"train: {rt} {c['cars']} x {c['cls']} = {c['cars'] * c['len']:.0f} ft on a {pl:.0f} ft platform ({k})")
    # fare control: what is drawn never exceeds the MTA amenities record for that station (by MTA station id)
    # the scraped all-stations table (pipeline/scrape_amenities.py) wins over the station's own snapshot
    am = next((f for f in (os.path.join(ROOT, "data", "amenities.csv"), os.path.join(ROOT, station.get("amenities", "-")))
               if os.path.exists(f)), None)
    if am and os.path.exists(am):
        import csv
        rec = {r["station_mrn"]: r for r in csv.DictReader(open(am))}
        for k, ln in lay["lines"].items():
            r = rec.get(ln.get("mrn"))
            if not r:
                continue
            drawn = {}
            # an array counts for its room's line, or the line it names (an A C array in a shared concourse)
            fares = [fc for room in lay["rooms"] for fc in room.get("fare", []) if fc.get("serves", room.get("line")) == k]
            for fc in fares:
                for tid, n in fc["devices"]:
                    key = typ(lib, "fare_control", tid).get("record_key")
                    for kk in ([key] if isinstance(key, str) else key or [])[:1]:
                        drawn[kk] = drawn.get(kk, 0) + n
            for kk, n in drawn.items():
                if n > int(r.get(kk) or 0):
                    out.append(f"R-fare: {k} draws {n} {kk} but the MTA record counts {r.get(kk) or 0}")
            if not fares and int(r.get("turnstile") or 0):
                out.append(f"R-fare: {k} has {r['turnstile']} turnstiles on record and no fare array drawn yet")
    return out


if __name__ == "__main__":
    lib = load()
    errs = check(lib)
    note_only = sum(1 for fam in lib["typology"]["families"].values() for t in fam["types"] if not t.get("photo"))
    print("\n".join(errs) or f"library ok; {note_only} types checked against their note only, they need a photo")
    sys.exit(1 if errs else 0)
