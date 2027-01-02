"""What is known of every station complex, and what is missing: the table a redraw starts from.

    python3 pipeline/known.py [out.csv]        default data/known.csv, busiest first

mapped stairs    flights OpenStreetMap maps from a platform (open/interiors.json)
drawn stairs     stairs and escalators from a platform in the drawing now
plan             a published plan (library/plans.json)
depths           how the least certain platform level is known (system.json)
ready            plan | map | rule: what the station's inside can be drawn from
"""
import csv, json, os, sys
import bend, library, rules

MAPPED = 2   # flights to a platform, for each platform on average, before the map can say where a station's stairs are
SURE = ("documented", "rises", "inside", "survey", "estimated", "default")
HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "web", "public", "data")


def ready(platforms, stairs, plan):
    return "plan" if plan else "map" if platforms and stairs >= MAPPED * platforms else "rule"


def rows():
    read = lambda *p: json.load(open(os.path.join(*p)))
    inside, reg = read(rules.OPEN, "interiors.json")["complexes"], read(DATA, "complexes", "index.json")["complexes"]
    index = {c["id"]: c for c in read(rules.OPEN, "index.json")["complexes"]}
    plans = {}
    for p in read(library.ROOT, "plans.json")["plans"]:
        for c in p["complexes"]:
            plans.setdefault(c, []).append(p["src"])
    depth, summed = {s["id"]: s for s in read(DATA, "system.json")["stations"]}, rules.rises_by_stop()
    drawn = {}
    for c in reg:
        spec = read(DATA, "complexes", c["file"])
        levels = [r["z"] for r in spec["rooms"] if r["kind"] == "platform"]
        n = sum(1 for r in spec["rooms"] if r.get("ramp") and any(abs(z - e) < 1 for z in levels for e in (r["ramp"]["z0"], r["ramp"]["z1"])))
        for s in c["stops"]:
            drawn[s] = (c["id"], n, len(spec["equipment"]))
    out = []
    for cx in rules.open_complexes():
        flights, stops = inside.get(cx["id"], []), [s["gtfs_stop_id"] for s in cx["stops"]]
        plats, eq = [p for p in cx.get("osm_platforms", []) if len(p.get("pts", [])) > 2], cx.get("equipment", [])
        mapped = [f for f in flights if f.get("platforms")]
        mine = {drawn[s] for s in stops if s in drawn}
        out.append({"id": cx["id"], "station": cx["name"], "borough": cx["borough"], "riders": index[cx["id"]].get("riders_12mo") or 0,
                    "structure": cx["structure"], "platforms mapped": len(plats), "curved platforms": sum(bend.off_straight(p["pts"]) > bend.BENT for p in plats),
                    "mapped stairs": len(mapped), "drawn stairs": sum(d[1] for d in mine), "mapped corridors": sum(f["kind"] == "walk" for f in flights),
                    "entrances": len(cx.get("entrances", [])), "elevators": sum(e["kind"] == "elevator" for e in eq), "escalators": sum(e["kind"] == "escalator" for e in eq),
                    "machines drawn": sum(d[2] for d in mine), "machines with a rise": sum(bool(e.get("rise_ft")) for e in eq),
                    "depths": max((depth[s]["depth_src"] for s in stops if s in depth), key=SURE.index, default="default"),
                    "depth by rises": "; ".join(f"{s} {summed[s][0]:g} ft" for s in stops if s in summed),
                    "plan": " ".join(plans.get(cx["id"], [])), "ready": ready(len(plats), len(mapped), cx["id"] in plans)})
    return sorted(out, key=lambda r: -r["riders"])


if __name__ == "__main__":
    got = rows()
    with open(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "data", "known.csv"), "w", newline="") as f:
        w = csv.DictWriter(f, got[0])
        w.writeheader()
        w.writerows(got)
    total = sum(r["riders"] for r in got)
    for k in ("plan", "map", "rule"):
        of = [r for r in got if r["ready"] == k]
        print(f"{k:5} {len(of):4} complexes, {sum(r['riders'] for r in of) / total:.0%} of riders")
