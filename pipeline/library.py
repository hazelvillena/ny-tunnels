"""Load the reference library (library/) and lint a complex against it.
    python3 pipeline/library.py            # check the library itself
Lint findings are warnings: they flag where a layout disagrees with records or standards."""
import json, os, sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "library")
CONF = ("record", "source", "standard", "historic", "vendor", "inferred")
TOPICS = ("track", "tunnel", "platform", "cars", "circulation", "fittings", "entrances")


def load():
    lib = {"sources": json.load(open(os.path.join(ROOT, "sources.json")))}
    for t in TOPICS:
        doc = json.load(open(os.path.join(ROOT, f"{t}.json")))
        lib[t] = doc
        doc["by_id"] = {e["id"]: e for e in doc.get("entries", [])}
    return lib


def check(lib):
    errs = []
    for t in TOPICS:
        for e in lib[t].get("entries", []):
            if e.get("conf") not in CONF:
                errs.append(f"{t}.{e['id']}: bad conf {e.get('conf')}")
            if e["conf"] != "inferred" and not e.get("src"):
                errs.append(f"{t}.{e['id']}: {e['conf']} entry needs a source")
            errs += [f"{t}.{e['id']}: unknown source {s}" for s in e.get("src", []) if s not in lib["sources"]]
    for k, c in lib["cars"]["classes"].items():
        errs += [f"cars.{k}: unknown source {s}" for s in c["src"] if s not in lib["sources"]]
    return errs


def v(lib, topic, key):
    return lib[topic]["by_id"][key]["v"]


def division(lib, routes):
    divs = {lib["cars"]["classes"][lib["cars"]["routes"][r]["cls"]]["div"] for r in routes if r in lib["cars"]["routes"]}
    return divs.pop() if len(divs) == 1 else None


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
    return out


if __name__ == "__main__":
    errs = check(load())
    print("\n".join(errs) or "library ok")
    sys.exit(1 if errs else 0)
