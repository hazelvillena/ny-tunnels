"""The ground between a deep station's elevator house and the entrance its passage reaches: library/heights.json `hills`.

    python3 pipeline/hills.py <complex id>...     asks USGS 3DEP for the ground every STEP ft along the straight line between them

Heights elsewhere are from the street at the station, as if the city were flat. Here the hill is why the station is deep.
"""
import json, math, os, re, sys, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
LIB, APP = os.path.join(HERE, "..", "library", "heights.json"), os.path.join(HERE, "..", "web", "public", "data", "complexes")
STEP = 25.0  # ft
FT = 0.3048  # m, as the survey counts
SURVEY = "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/getSamples"


def ground(points):
    """Ground height in ft at each (lat, lon), in one request."""
    where = {"points": [[lon, lat] for lat, lon in points], "spatialReference": {"wkid": 4326}}
    ask = urllib.parse.urlencode({"geometry": json.dumps(where), "geometryType": "esriGeometryMultipoint", "interpolation": "RSP_BilinearInterpolation", "f": "json"})
    with urllib.request.urlopen(f"{SURVEY}?{ask}", timeout=50) as f:
        got = {s["locationId"]: float(s["value"]) / FT for s in json.load(f)["samples"]}
    return [round(got[i], 1) for i in range(len(points))]


def profile(a, b):
    """[[ft from a, ground in ft]...] from entrance a to entrance b."""
    d = math.hypot(b["u"] - a["u"], b["v"] - a["v"])
    n = max(1, round(d / STEP))
    zs = ground([[a[k] + (b[k] - a[k]) * i / n for k in ("lat", "lon")] for i in range(n + 1)])
    return [[round(d * i / n), z] for i, z in enumerate(zs)]


def main(ids):
    text = open(LIB).read()
    hills = json.loads(text).get("hills", {})
    for id_ in ids:
        spec = json.load(open(os.path.join(APP, f"{id_}.json")))
        rooms, ents = {r["id"]: r for r in spec["rooms"]}, [e for e in spec["entrances"] if e["room"]]
        for far in (e for e in ents if "-way" in e["room"]):
            near = min((e for e in ents if "-way" not in e["room"]), key=lambda e: math.hypot(e["u"] - far["u"], e["v"] - far["v"]))
            hills.setdefault(rooms[far["room"]]["line"] and spec["lines"][rooms[far["room"]]["line"]]["stop"], {})[re.search(r"-way(\d+)", far["room"])[1]] = profile(near, far)
    body = ",\n".join(f'  "{s}": {json.dumps(h)}' for s, h in sorted(hills.items()))
    text = re.sub(r',\n "hills": \{.*?\n \}', "", text, flags=re.S)
    open(LIB, "w").write(text.rstrip().removesuffix("}").rstrip() + ',\n "hills": {\n' + body + "\n }\n}\n")
    json.load(open(LIB))


if __name__ == "__main__":
    main(sys.argv[1:])
