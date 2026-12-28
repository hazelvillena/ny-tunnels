"""The stairs, escalators and corridors OpenStreetMap maps inside each underground station.

    python3 pipeline/fetch/interiors.py [--raw data_raw]      writes web/public/data/open/interiors.json

{complex id: [{osm_id, kind: stair | escalator | walk, pts (feet, system.json frame), levels, width_ft, platforms}]}.
`platforms` are the outlines (osm_id in complexes/<id>.json) a flight lands on. Run by normalize.py after the complexes.
"""
import argparse, glob, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import normalize

NEAR = 160.0    # ft round a platform, or inside the MTA's own station outline: a flight there is the station's
LANDS = 8.0     # ft: a flight whose lower end comes this close to a platform outline lands on it
UNDER = ("yes", "building_passage", "covered")


def levels(tags):
    """The levels a way joins, lowest first ("-2;-1", "-1-0")."""
    text = re.sub(r"(?<=\d)-(?=\d)", ";", tags.get("level", "").replace(",", "."))
    return sorted({float(x) if "." in x else int(x) for x in re.findall(r"-?\d+(?:\.\d+)?", text)})


def inside(tags):
    """Whether a way is under the street: by its level, else its layer or tunnel tag."""
    ls = levels(tags)
    return ls[0] < 0 if ls else tags.get("layer", "").startswith("-") or tags.get("tunnel") in UNDER or tags.get("location") == "underground"


def feet(text):
    m = re.match(r"\s*(\d+(?:\.\d+)?)\s*(ft|')?", text or "")
    return round(float(m.group(1)) * (1 if m.group(2) else 3.28084), 1) if m else None


def attach(complexes, elements):
    from shapely.geometry import LineString, Point, Polygon
    from shapely.ops import unary_union
    from shapely.strtree import STRtree
    ways = [(e, LineString([normalize.xy(p["lat"], p["lon"]) for p in e["geometry"]])) for e in elements if len(e.get("geometry", [])) > 1 and inside(e.get("tags", {}))]
    tree, best = STRtree([g for _, g in ways]), {}
    for cx in complexes:
        plats = {p["osm_id"]: (Polygon(p["pts"]).buffer(0), p.get("level")) for p in cx.get("osm_platforms", []) if len(p.get("pts", [])) > 3}
        if not plats or not re.search("Subway|Open Cut", cx.get("structure", "")):
            continue
        zone = unary_union([g.buffer(NEAR) for g, _ in plats.values()] + [Polygon(r).buffer(0) for e in cx.get("envelope", []) for r in e["rings"][:1] if len(r) > 3])
        for k in tree.query(zone, "intersects"):
            e, g = ways[k]
            ls, near = levels(e["tags"]), [i for i, (p, _) in plats.items() if min(p.distance(Point(g.coords[0])), p.distance(Point(g.coords[-1]))) < LANDS]
            on = [i for i in near if not ls or plats[i][1] is None or float(plats[i][1]) in ls]
            if near and not on and ls[-1] < 0:  # mappers number a station's levels differently: a flight wholly below ground at a platform is its stair
                on = near
            d = min(p.distance(g) for p, _ in plats.values())
            if k not in best or (d, -len(on)) < best[k][0]:
                best[k] = ((d, -len(on)), cx["id"], on)
    out = {}
    for k in sorted(best, key=lambda k: ways[k][0]["id"]):
        (e, g), (_, cid, on), t = ways[k], best[k], ways[k][0]["tags"]
        kind = "walk" if t["highway"] != "steps" else "escalator" if t.get("conveying") not in (None, "no") else "stair"
        out.setdefault(cid, []).append(normalize.compact({"osm_id": f"way/{e['id']}", "kind": kind, "pts": [[round(x, 1), round(y, 1)] for x, y in g.coords],
                                                          "levels": levels(t), "width_ft": feet(t.get("width")), "platforms": on if kind != "walk" else None}))
    return out


def write(raw, out):
    ways = normalize.load(raw, "osm_interiors.json", {"elements": []})["elements"]
    if not ways:
        return
    got = attach([json.load(open(f)) for f in sorted(glob.glob(os.path.join(out, "complexes", "*.json")))], ways)
    json.dump({"_sources": ["osm-subway-interiors"], "_credit": "© OpenStreetMap contributors (ODbL)", "complexes": got},
              open(os.path.join(out, "interiors.json"), "w"), separators=(",", ":"))
    flat = [f for v in got.values() for f in v]
    print(f"interiors: {len(got)} complexes, " + ", ".join(f"{sum(f['kind'] == k for f in flat)} {k}s" for k in ("stair", "escalator", "walk"))
          + f", {sum(bool(f.get('platforms')) for f in flat)} on a platform")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", default=os.path.join(normalize.ROOT, "data_raw"))
    write(ap.parse_args().raw, os.path.join(normalize.ROOT, "web", "public", "data", "open"))
