"""Replace the land outlines in system.json from the borough boundaries (shoreline clipped). Usage:
    python3 pipeline/build_land.py <boroughs.geojson> web/public/data/system.json [cb_2022_us_county_500k.shp]
The Census county shapefile adds `neighbors`: New Jersey, Westchester and Nassau, so the map knows ground from water.
Tolerance ~15 ft keeps the coast smooth down to street zoom (the old 0.0003°, ~100 ft, read as jagged)."""
import json, math, sys
from shapely.geometry import box, shape
from shapely.ops import unary_union

LAT0, LON0 = 40.7100, -74.0080
FT_PER_DEG_LAT = 364_000.0
FT_PER_DEG_LON = FT_PER_DEG_LAT * math.cos(math.radians(LAT0))
TOL = 0.00004
AROUND = 0.9  # degrees of the neighbours kept round the city
SEAM = 0.0006  # degrees, ~200 ft: the gap closed where a county meets a borough, two surveys of one border
NYC = {"36005", "36047", "36061", "36081", "36085"}


def ring_ft(ring):
    return [[round((lon - LON0) * FT_PER_DEG_LON), round((lat - LAT0) * FT_PER_DEG_LAT)] for lon, lat in ring.coords]


def neighbors(boro, shp):
    import shapefile
    city = unary_union([shape(f["geometry"]).buffer(0) for f in boro["features"]])
    x0, y0, x1, y1 = city.bounds
    around = box(x0 - AROUND, y0 - AROUND, x1 + AROUND, y1 + AROUND)
    land = unary_union([shape(s.shape.__geo_interface__).buffer(0).intersection(around)
                        for s in shapefile.Reader(shp).iterShapeRecords(fields=["GEOID"], bbox=around.bounds) if s.record["GEOID"] not in NYC])
    land = land.union(land.buffer(SEAM).intersection(city.buffer(SEAM))).difference(city).simplify(TOL * 4)
    return [{"pts": ring_ft(p.exterior)} for p in getattr(land, "geoms", [land]) if p.area >= 2e-6]


def land_lines(boro):
    out = []
    for f in boro["features"]:
        g = shape(f["geometry"]).simplify(TOL)
        for p in (list(g.geoms) if g.geom_type == "MultiPolygon" else [g]):
            if p.area < 2e-6:
                continue
            out.append({"boro": f["properties"]["BoroName"], "pts": ring_ft(p.exterior)})
    return out


if __name__ == "__main__":
    sysj = json.load(open(sys.argv[2]))
    boro = json.load(open(sys.argv[1]))
    sysj["land"] = land_lines(boro)
    if len(sys.argv) > 3:
        sysj["neighbors"] = neighbors(boro, sys.argv[3])
    json.dump(sysj, open(sys.argv[2], "w"), separators=(",", ":"))
    print(len(sysj["land"]), "rings,", sum(len(r["pts"]) for r in sysj["land"]), "points")
