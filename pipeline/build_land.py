"""Replace the land outlines in system.json from the borough boundaries (shoreline clipped). Usage:
    python3 pipeline/build_land.py <boroughs.geojson> web/public/data/system.json
Tolerance ~15 ft keeps the coast smooth down to street zoom (the old 0.0003°, ~100 ft, read as jagged)."""
import json, math, sys
from shapely.geometry import shape

LAT0, LON0 = 40.7100, -74.0080
FT_PER_DEG_LAT = 364_000.0
FT_PER_DEG_LON = FT_PER_DEG_LAT * math.cos(math.radians(LAT0))
TOL = 0.00004


def land_lines(boro):
    out = []
    for f in boro["features"]:
        g = shape(f["geometry"]).simplify(TOL)
        for p in (list(g.geoms) if g.geom_type == "MultiPolygon" else [g]):
            if p.area < 2e-6:
                continue
            ring = [((lon - LON0) * FT_PER_DEG_LON, (lat - LAT0) * FT_PER_DEG_LAT) for lon, lat in p.exterior.coords]
            out.append({"boro": f["properties"]["BoroName"], "pts": [[round(x), round(y)] for x, y in ring]})
    return out


if __name__ == "__main__":
    sysj = json.load(open(sys.argv[2]))
    sysj["land"] = land_lines(json.load(open(sys.argv[1])))
    json.dump(sysj, open(sys.argv[2], "w"), separators=(",", ":"))
    print(len(sysj["land"]), "rings,", sum(len(r["pts"]) for r in sysj["land"]), "points")
