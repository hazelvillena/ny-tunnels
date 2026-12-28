"""The city over the tunnels: every street, the parks and the neighbourhoods' names. web/public/data/ground.json.

    python3 pipeline/build_ground.py <folder>          # downloads what the folder lacks from NYC Open Data, then builds

All of it is sourced (NYC Open Data): street centrelines (inkn-q76z), park properties (enfh-gkve), neighbourhood
tabulation areas (9nt8-h7nd). Streets of one name and class are joined end to end and simplified; `wide` streets, the
city's frame, are its highways, bridges and any street WIDE ft across. A line is [ft across, x, y, dx, dy, ...], the
points in UNIT ft.
"""
import json, os, re, sys, urllib.parse, urllib.request
from collections import defaultdict

from shapely.geometry import shape
from shapely.ops import linemerge, unary_union

from build_land import FT_PER_DEG_LAT, FT_PER_DEG_LON, LAT0, LON0

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "web", "public", "data", "ground.json")
OPEN = "https://data.cityofnewyork.us/resource/"
UNIT, TOL = 4, 8.0  # ft: the grid points sit on; how far a simplified line may stray
WIDE = 60           # ft across: an avenue, not a side street
USUAL = 30          # ft across, where the record gives none: the city's commonest side street
ACRES = 2           # the smallest park drawn
SOURCES = {
    "streets": ("inkn-q76z", {"$select": "the_geom,rw_type,streetwidth,full_street_name,boroughcode",
                              "$where": "status='2' AND rw_type in('1','2','3')", "$limit": 200000}),
    "parks": ("enfh-gkve", {"$select": "multipolygon,signname,acres,typecategory", "$limit": 5000}),
    "nta": ("9nt8-h7nd", {"$select": "the_geom,ntaname,ntatype,boroname", "$limit": 500}),
}


def read(folder, name):
    path = os.path.join(folder, name + ".geojson")
    if not os.path.exists(path):
        table, query = SOURCES[name]
        urllib.request.urlretrieve(OPEN + table + ".geojson?" + urllib.parse.urlencode(query), path)
    return [f for f in json.load(open(path))["features"] if f["geometry"]]


def feet(g):
    from shapely import transform
    return transform(shape(g), lambda p: (p - [LON0, LAT0]) * [FT_PER_DEG_LON, FT_PER_DEG_LAT])


def steps(coords):
    """[x, y, dx, dy, ...] in UNIT ft, without points that round to the one before."""
    pts = []
    for x, y in coords:
        p = (round(x / UNIT), round(y / UNIT))
        if not pts or p != pts[-1]:
            pts.append(p)
    return [v for i, p in enumerate(pts) for v in (p if not i else (p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]))]


def across(p):
    return float(p.get("streetwidth") or 0) or USUAL


def wide(p):
    return p["rw_type"] != "1" or across(p) >= WIDE


def streets(features):
    runs = defaultdict(list)
    for f in features:
        p = f["properties"]
        for g in getattr(feet(f["geometry"]), "geoms", []):
            runs[wide(p), p.get("full_street_name"), p["boroughcode"]].append((across(p), g))
    out = {True: [], False: []}
    for (w, *_), parts in sorted(runs.items(), key=lambda r: str(r[0])):
        ft = round(sorted(a for a, _ in parts)[len(parts) // 2])
        joined = linemerge([g for _, g in parts]) if len(parts) > 1 else parts[0][1]
        for line in getattr(joined, "geoms", [joined]):
            s = steps(line.simplify(TOL).coords)
            if len(s) > 2:
                out[w].append([ft, *s])
    return out[True], out[False]


def parks(features):
    green = unary_union([feet(f["geometry"]).buffer(0) for f in features if float(f["properties"].get("acres") or 0) >= ACRES])
    out = []
    for g in green.geoms:
        g = g.simplify(TOL * 2)
        if g.geom_type == "Polygon" and g.area > 40000:
            out.append([steps(r.coords) for r in [g.exterior, *g.interiors]])
    return out


def hoods(features):
    """One name a neighbourhood: the city splits some ("Astoria (Central)"), and its parks are areas of their own."""
    by = defaultdict(list)
    for f in features:
        p = f["properties"]
        if p["ntatype"] in ("0", "9"):
            by[re.sub(r"\s*\(.*\)", "", p["ntaname"]), p["boroname"], p["ntatype"] == "9"].append(feet(f["geometry"]).buffer(0))
    out = []
    for (name, boro, park), gs in sorted(by.items()):
        g = max(getattr(unary_union(gs), "geoms", [unary_union(gs)]), key=lambda q: q.area)
        c = g.centroid if g.contains(g.centroid) else g.representative_point()
        out.append({"name": name, "boro": boro, **({"park": True} if park else {}), "x": round(c.x), "y": round(c.y), "acres": round(sum(q.area for q in gs) / 43560)})
    return out


def build(folder):
    w, s = streets(read(folder, "streets"))
    return {"source": [t for t, _ in SOURCES.values()], "unit": UNIT, "wide": w, "streets": s,
            "parks": parks(read(folder, "parks")), "hoods": hoods(read(folder, "nta"))}


if __name__ == "__main__":
    os.makedirs(sys.argv[1], exist_ok=True)
    g = build(sys.argv[1])
    json.dump(g, open(OUT, "w"), separators=(",", ":"))
    print(len(g["wide"]), "wide,", len(g["streets"]), "streets,", len(g["parks"]), "parks,", len(g["hoods"]), "neighbourhoods,",
          sum(len(l) // 2 for l in g["wide"] + g["streets"]), "points,", os.path.getsize(OUT) // 1024, "KB")
