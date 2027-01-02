"""Join the raw open-data downloads into one record per MTA station complex.

    python3 pipeline/fetch/normalize.py [--raw data_raw] [--out web/public/data/open]

Writes (all coordinates also given as x, y feet in the system.json frame: x east, y north, origin near Fulton St):
  open/index.json             one light row per complex (name, stops, routes, position, ridership): loads with the city
  open/complexes/<mta_id>.json  everything per complex: stops, entrances, elevators and escalators with rise in ft,
                              fare-array counts, 13 months of ridership, station envelope outline, OSM platforms and
                              the OSM tracks within TRACK_NEAR ft of a stop
  open/rolling-stock.json     active car classes with counts and years
  open/streets/<id>.json      curbs and sidewalks around each complex the app draws in full (complexes/index.json)
Each file says which sources fed it (ids in pipeline/fetch/sources.json) and when they were fetched.
Exits non-zero when a sanity check fails, so a broken download never reaches the site.
Standard library only.
"""
import argparse, collections, json, math, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import rules
ROOT = os.path.normpath(os.path.join(HERE, "..", ".."))
LAT0, LON0 = 40.7100, -74.0080  # same frame as build_system.py
FT_PER_DEG_LAT = 364_000.0
FT_PER_DEG_LON = FT_PER_DEG_LAT * math.cos(math.radians(LAT0))


def xy(lat, lon):
    return [round((float(lon) - LON0) * FT_PER_DEG_LON, 1), round((float(lat) - LAT0) * FT_PER_DEG_LAT, 1)]


def num(v, cast=float):
    try:
        return cast(float(v))
    except (TypeError, ValueError):
        return None


def rise_ft(text):
    """MTA rise strings -> feet: "27'", "78' 6 1/4in", "10'-3in", "21' 6-1/8in", "172’9”", "24,892 mm (81' 8in)" (the
    millimetres count), "29.35 ft", "83.3". None for a whole number with no unit, and for inches where the feet should be."""
    t = re.sub(r"[’′]", "'", re.sub(r"[”″]|inch(?:es)?\b", "in", text or "")).replace("\xa0", " ").strip()
    if m := re.match(r"([\d,]+)\s*mm\b", t):
        return round(int(m[1].replace(",", "")) / 304.8, 2)
    if m := re.fullmatch(r"(\d+\.\d+)|(\d+(?:\.\d+)?)\s*(?:ft|feet)", t):
        return float(m[1] or m[2])
    m = re.match(r"(\d+(?:\.\d+)?)\s*(?:'|feet|ft|-(?=\d+ \d+/\d+\s*in))(.*)", t)
    if not m:
        return None
    part = r"(\d+)?[\s-]*(?:(\d+)/(\d+))?\s*"
    i = re.search(part + "in", m[2]) or re.fullmatch(r"[\s-]*" + part, m[2])  # "25'11 3/4": the unit left out
    return round(float(m[1]) + ((int(i[1] or 0) + (int(i[2]) / int(i[3]) if i[2] else 0)) / 12 if i else 0), 2)


def mrn(v):
    """Station and complex MRNs: the amenities set zero-pads them ('088'), the others don't."""
    v = (v or "").strip()
    return str(int(v)) if v.isdigit() else v


def split(v, sep=None):
    return [s.strip() for s in (v or "").replace(";", " ").split(sep) if s.strip()] if v else []


def load(raw, name, default=None):
    p = os.path.join(raw, name)
    if not os.path.exists(p):
        if default is not None:
            print(f"  (missing {name}; skipped)")
            return default
        sys.exit(f"missing {p}: run pipeline/fetch/fetch.py first")
    return json.load(open(p))


# OSM tracks kept per complex: ways with a point this close to one of its stops, and the tags that say what a way is
TRACK_NEAR = 1500
TRACK_TAGS = ("name", "service", "tunnel", "bridge", "layer", "level", "railway:track_ref", "usage")

VOLATILE = {"mta-ridership-monthly", "mta-elevator-availability"}


def compact(v):
    """Drop nulls, empty strings and empty lists so the per-complex files stay small."""
    if isinstance(v, dict):
        return {k: compact(x) for k, x in v.items() if x not in (None, "", [], {})}
    if isinstance(v, list):
        return [compact(x) for x in v]
    return v


def point_in_ring(x, y, ring):
    inside = False
    for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1]):
        if (y0 > y) != (y1 > y) and x < (x1 - x0) * (y - y0) / ((y1 - y0) or 1e-12) + x0:
            inside = not inside
    return inside


def polygons(geom):
    if geom["type"] == "Polygon":
        return [geom["coordinates"]]
    if geom["type"] == "MultiPolygon":
        return geom["coordinates"]
    return []


def attach_tracks(recs, allstops, elements):
    """OSM tracks: each way's run of points within TRACK_NEAR ft of a complex's stops, one track per way."""
    for el in elements:
        if not el.get("geometry"):
            continue
        pts = [xy(p["lat"], p["lon"]) for p in el["geometry"]]
        t = el.get("tags", {})
        x0, x1 = min(p[0] for p in pts) - TRACK_NEAR, max(p[0] for p in pts) + TRACK_NEAR
        y0, y1 = min(p[1] for p in pts) - TRACK_NEAR, max(p[1] for p in pts) + TRACK_NEAR
        for cid, (sx, sy) in allstops:
            if not (x0 < sx < x1 and y0 < sy < y1):
                continue
            near = [i for i, (x, y) in enumerate(pts) if math.hypot(x - sx, y - sy) < TRACK_NEAR]
            if not near or any(w["osm_id"] == f"way/{el['id']}" for w in recs[cid]["osm_tracks"]):
                continue
            run = pts[max(0, near[0] - 1):near[-1] + 2]  # one point past each end, so the run crosses the circle
            recs[cid]["osm_tracks"].append({"osm_id": f"way/{el['id']}", **{k: t[k] for k in TRACK_TAGS if k in t},
                                            "pts": [[round(x), round(y)] for x, y in run]})


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", default=os.path.join(ROOT, "data_raw"))
    ap.add_argument("--out", default=os.path.join(ROOT, "web", "public", "data", "open"))
    a = ap.parse_args()
    raw, out = a.raw, a.out
    manifest = json.load(open(os.path.join(ROOT, "data", "manifest.json")))
    fetched = lambda *ids: {i: manifest.get(i, {}).get("retrieved") for i in ids}

    stations = rules.station_rows(raw)
    complexes = load(raw, "mta_complexes.json")
    entrances = load(raw, "mta_entrances.json")
    inventory = load(raw, "mta_elevator_inventory.json")
    ene = {e["equipmentno"]: e for e in load(raw, "mta_ene_equipments.json", [])}
    avail_rows = load(raw, "mta_elevator_availability.json", [])
    amen_rows = load(raw, "mta_amenities.json", [])
    rider_rows = load(raw, "mta_ridership_monthly.json", [])
    envelopes = load(raw, "mta_station_envelopes.json", [])
    osm = load(raw, "osm_platforms.json", {"elements": []})["elements"]
    osm_tracks = load(raw, "osm_tracks.json", {"elements": []})["elements"]
    stock = load(raw, "mta_rolling_stock.json", [])

    # ---- stops and complexes ----
    station_to_complex = {}
    stops_by_complex = collections.defaultdict(list)
    for s in stations:
        cid = s["complex_id"]
        station_to_complex[s["station_id"]] = cid
        stops_by_complex[cid].append({
            "gtfs_stop_id": s["gtfs_stop_id"], "station_mrn": s["station_id"], "name": s["stop_name"], "line": s["line"],
            "division": s["division"], "routes": split(s["daytime_routes"]), "structure": s["structure"],
            "ada": s["ada"], "ada_north": s["ada_northbound"], "ada_south": s["ada_southbound"],
            "north_label": s["north_direction_label"], "south_label": s["south_direction_label"],
            "lat": float(s["gtfs_latitude"]), "lon": float(s["gtfs_longitude"]), "xy": xy(s["gtfs_latitude"], s["gtfs_longitude"])})
    recs = {}
    for c in complexes:
        cid = c["complex_id"]
        recs[cid] = {
            "id": cid, "name": c["display_name"], "stop_name": c["stop_name"], "borough": c["borough"], "cbd": c["cbd"] == "true",
            "routes": split(c["daytime_routes"]), "structure": c["structure_type"], "ada": c["ada"],
            "ada_notes": None if c.get("ada_notes") in (None, "NaN") else c["ada_notes"],
            "lat": float(c["latitude"]), "lon": float(c["longitude"]), "xy": xy(c["latitude"], c["longitude"]),
            "stops": stops_by_complex.get(cid, []), "entrances": [], "equipment": [], "fare": {},
            "envelope": [], "osm_platforms": [], "osm_tracks": []}

    # ---- entrances ----
    for e in entrances:
        r = recs.get(mrn(e["complex_id"]))
        if r:
            r["entrances"].append({"type": e["entrance_type"], "entry": e["entry_allowed"] == "YES", "exit": e["exit_allowed"] == "YES",
                                   "gtfs_stop_id": e["gtfs_stop_id"], "station_mrn": e["station_id"],
                                   "lat": float(e["entrance_latitude"]), "lon": float(e["entrance_longitude"]),
                                   "xy": xy(e["entrance_latitude"], e["entrance_longitude"])})

    # ---- elevators and escalators ----
    status = {}
    avail = collections.defaultdict(list)
    for v in avail_rows:
        avail[v["equipment_code"]].append(v)
    for q in inventory:
        r = recs.get(mrn(q.get("station_complex_mrn"))) or recs.get(station_to_complex.get(mrn(q.get("station_mrn"))))
        if not r:
            continue
        elev = q["elevator_or_escalator"] == "Elevator"
        links = [k for k, f in (("street", q.get("street_access") == "YES"), ("mezzanine_1", q.get("elevator_mezzanine_1_access") == "+"),
                                ("mezzanine_2", q.get("elevator_mezzanine_2_access") == "+"), ("platform", q.get("elevator_platform_access") == "+")) if f]
        live = ene.get(q["equipment_code"], {})
        hist = avail.get(q["equipment_code"], [])
        a24 = [num(h.get("_24_hour_availability")) for h in hist if num(h.get("_24_hour_availability")) is not None]
        lat, lon = num(q.get("x_coordinate")), num(q.get("y_coordinate"))  # the dataset stores lat in x and lon in y
        r["equipment"].append({
            "code": q["equipment_code"], "kind": "elevator" if elev else "escalator", "station_mrn": mrn(q.get("station_mrn")),
            "rise_ft": rise_ft(q.get("elevator_rise") if elev else q.get("escalator_rise")), "rise_text": q.get("elevator_rise") if elev else q.get("escalator_rise"),
            "steps": num(q.get("escalator_number_of_steps"), int), "step_width_in": num(q.get("escalator_step_width"), int),
            "landings": num(q.get("elevator_number_of_landings"), int), "capacity_lb": num(q.get("elevator_capacity"), int),
            "links": links if elev else None, "notes": q.get("notes"),
            "serving": live.get("serving"), "short": live.get("shortdescription"), "gtfs_stop_id": live.get("elevatorsgtfsstopid"),
            "ada": q.get("ada_compliant") == "YES" or live.get("ADA") == "Y", "street_access": q.get("street_access") == "YES",
            "weather_exposed": q.get("exposed_to_weather") == "YES",
            "installed": (q.get("original_installation_date") or "")[:10] or None,
            "lat": lat, "lon": lon, "xy": xy(lat, lon) if lat and lon else None})
        status[q["equipment_code"]] = {"complex": r["id"], "status": q.get("service_status"),
                                       "availability_24h_13mo": round(sum(a24) / len(a24), 4) if a24 else None,
                                       "outages_13mo": sum(num(h.get("total_outages"), int) or 0 for h in hist) if hist else None}

    # ---- fare arrays and other amenities (latest month per station, summed per complex) ----
    keys = {"TURNSTILE": "turnstile", "HIGH_ENTRY_EXIT_TURNSTILE": "heet", "ADA_FARE_ACCESS_SYSTEM_ENTRANCE": "ada_gate_entry",
            "ADA_FARE_ACCESS_SYSTEM_EXIT": "ada_gate_exit", "PILOT_FARE_GATE": "pilot_fare_gate", "ELEVATOR": "elevator",
            "ESCALATOR": "escalator", "HELP_POINT": "help_point", "COUNTDOWN_CLOCK": "countdown_clock",
            "PUBLIC_RESTROOM": "public_restroom", "OMNY_VENDING_MACHINE": "omny_vending"}
    latest = {}
    for m in amen_rows:
        latest[mrn(m["station_mrn"])] = max(latest.get(mrn(m["station_mrn"]), ""), m["month"])
    for m in amen_rows:
        sm = mrn(m["station_mrn"])
        if m["month"] != latest[sm] or m["amenity_type"] not in keys:
            continue
        r = recs.get(station_to_complex.get(sm))
        if r:
            f = r["fare"]
            by = f.setdefault("by_station", {}).setdefault(sm, {})
            k = keys[m["amenity_type"]]
            by[k] = by.get(k, 0) + 1
            f[k] = f.get(k, 0) + 1

    # ---- ridership (its own file: it changes every month, the complex files should not) ----
    ridership = {}
    for m in sorted(rider_rows, key=lambda m: m["month"]):
        r = recs.get(mrn(m["station_complex_id"]))
        if r:
            ridership.setdefault(r["id"], []).append({"month": m["month"][:7], "riders": num(m.get("ridership"), int), "transfers": num(m.get("transfers"), int)})

    # ---- station envelopes: assign each NYCT outline to the complex whose stop it contains, else the nearest within 400 ft ----
    allstops = [(r["id"], s["xy"]) for r in recs.values() for s in r["stops"]]
    unmatched_env = 0
    for v in envelopes:
        if "NYCT" not in v.get("agency", "") or not v.get("shape"):
            continue
        polys = [[[xy(lat, lon) for lon, lat in ring] for ring in poly] for poly in polygons(v["shape"])]
        hit = next((cid for cid, (x, y) in allstops for p in polys if point_in_ring(x, y, p[0])), None)
        if not hit:
            pts = [p for poly in polys for p in poly[0]]
            cx, cy = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
            d, cid = min((math.hypot(x - cx, y - cy), cid) for cid, (x, y) in allstops)
            hit = cid if d < 400 else None
        if hit:
            recs[hit]["envelope"].append({"name": v["station_name"], "shape_id": v["shape_id"],
                                          "rings": [[[round(x), round(y)] for x, y in ring] for poly in polys for ring in poly]})
        else:
            unmatched_env += 1

    # ---- OSM platforms: nearest stop within 600 ft of the outline's centre ----
    for el in osm:
        g = el.get("geometry")
        if not g:
            continue
        pts = [xy(p["lat"], p["lon"]) for p in g]
        cx, cy = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
        d, cid = min((math.hypot(x - cx, y - cy), cid) for cid, (x, y) in allstops)
        if d > 600:
            continue
        length = max(math.hypot(p[0] - q[0], p[1] - q[1]) for p in pts for q in pts)
        t = el.get("tags", {})
        recs[cid]["osm_platforms"].append({"osm_id": f"way/{el['id']}", "name": t.get("name"), "ref": t.get("ref") or t.get("route_ref"),
                                           "level": t.get("level"), "length_ft": round(length), "area": t.get("area") == "yes",
                                           "pts": [[round(x), round(y)] for x, y in pts]})

    attach_tracks(recs, allstops, osm_tracks)

    # ---- sanity checks (fail rather than ship a broken download) ----
    errs = []
    n_ent = sum(len(r["entrances"]) for r in recs.values())
    n_eq = sum(len(r["equipment"]) for r in recs.values())
    if len(recs) < 400: errs.append(f"only {len(recs)} complexes")
    if n_ent < 1800: errs.append(f"only {n_ent} entrances")
    if n_eq < 600: errs.append(f"only {n_eq} elevators and escalators")
    nostops = [c for c, r in recs.items() if not r["stops"]]
    if nostops: errs.append(f"complexes without stops: {nostops[:10]}")
    if errs:
        sys.exit("sanity check failed: " + "; ".join(errs))

    # ---- write ----
    src_ids = ["mta-stations", "mta-complexes", "mta-entrances", "mta-elevator-inventory", "mta-elevator-equipment",
               "mta-elevator-availability", "mta-amenities", "mta-ridership-monthly", "mta-station-envelopes", "osm-subway-platforms",
               "osm-subway-tracks"]
    cdir = os.path.join(out, "complexes")
    os.makedirs(cdir, exist_ok=True)
    keep = set()
    index = []
    for cid, r in sorted(recs.items(), key=lambda kv: int(kv[0])):
        r["entrances"].sort(key=lambda e: (e["gtfs_stop_id"], e["lat"], e["lon"]))
        r["equipment"].sort(key=lambda e: e["code"])
        r["osm_platforms"].sort(key=lambda p: p["osm_id"])
        r["osm_tracks"].sort(key=lambda p: p["osm_id"])
        rid = ridership.get(cid, [])
        doc = {"_sources": [i for i in src_ids if i not in VOLATILE], **compact(r)}
        name = f"{cid}.json"
        keep.add(name)
        json.dump(doc, open(os.path.join(cdir, name), "w"), separators=(",", ":"))
        index.append({"id": cid, "name": r["name"], "borough": r["borough"], "routes": r["routes"], "structure": r["structure"],
                      "ada": r["ada"], "xy": r["xy"], "stops": [s["gtfs_stop_id"] for s in r["stops"]],
                      "entrances": len(r["entrances"]), "elevators": sum(e["kind"] == "elevator" for e in r["equipment"]),
                      "escalators": sum(e["kind"] == "escalator" for e in r["equipment"]),
                      "riders_12mo": sum(m["riders"] or 0 for m in rid[-12:]) if rid else None,
                      "has_envelope": bool(r["envelope"]), "osm_platforms": len(r["osm_platforms"]),
                      "osm_tracks": len(r["osm_tracks"]), "file": f"complexes/{name}"})
    for f in os.listdir(cdir):  # a complex the MTA retired goes away too
        if f.endswith(".json") and f not in keep:
            os.remove(os.path.join(cdir, f))
    json.dump({"_note": "Generated by pipeline/fetch/normalize.py. One row per MTA station complex; details in file.",
               "frame": {"lat0": LAT0, "lon0": LON0, "units": "ft", "axes": "x=east y=north"},
               "fetched": fetched(*src_ids), "complexes": index},
              open(os.path.join(out, "index.json"), "w"), separators=(",", ":"))

    json.dump({"_sources": ["mta-ridership-monthly"], "fetched": fetched("mta-ridership-monthly"), "complexes": ridership},
              open(os.path.join(out, "ridership.json"), "w"), separators=(",", ":"))
    json.dump({"_sources": ["mta-elevator-inventory", "mta-elevator-availability"], "fetched": fetched("mta-elevator-inventory", "mta-elevator-availability"),
               "note": "Slow-changing status per machine. For live outages read https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fnyct_ene.json from the browser (no key, CORS open).",
               "equipment": dict(sorted(status.items()))}, open(os.path.join(out, "equipment-status.json"), "w"), separators=(",", ":"))

    # rolling stock
    active = [c for c in stock if c.get("retirement_date") == "In-Service"]
    classes = collections.defaultdict(lambda: {"cars": 0, "years": set(), "division": set()})
    for c in active:
        k = classes[c["car_class"]]
        k["cars"] += 1
        if num(c.get("object_year_built"), int): k["years"].add(num(c["object_year_built"], int))
        k["division"].add(c.get("division"))
    json.dump({"_sources": ["mta-rolling-stock"], "fetched": fetched("mta-rolling-stock"),
               "classes": [{"class": k, "cars": v["cars"], "built": [min(v["years"]), max(v["years"])] if v["years"] else None,
                            "division": sorted(filter(None, v["division"]))} for k, v in sorted(classes.items())]},
              open(os.path.join(out, "rolling-stock.json"), "w"), indent=1)

    # streets around drawn complexes
    sdir = os.path.join(out, "streets")
    n_streets = 0
    cdir_raw = os.path.join(raw, "streets_curbs")
    if os.path.isdir(cdir_raw):
        os.makedirs(sdir, exist_ok=True)
        for f in sorted(os.listdir(cdir_raw)):
            curbs = json.load(open(os.path.join(cdir_raw, f)))
            sw_path = os.path.join(raw, "streets_sidewalks", f)
            walks = json.load(open(sw_path)) if os.path.exists(sw_path) else []
            ft = lambda lat, lon: [round(v) for v in xy(lat, lon)]
            line = lambda g: [[ft(lat, lon) for lon, lat in part] for part in (g["coordinates"] if g["type"] == "MultiLineString" else [g["coordinates"]])]
            doc = {"_sources": ["nyc-planimetric-curbs", "nyc-planimetric-sidewalks"], "fetched": fetched("nyc-planimetric-curbs", "nyc-planimetric-sidewalks"),
                   "curbs": [{"feat": c.get("feat_code"), "lines": line(c["the_geom"])} for c in curbs if c.get("the_geom")],
                   "sidewalks": [{"feat": w.get("feat_code"), "rings": [[ft(lat, lon) for lon, lat in ring] for poly in polygons(w["the_geom"]) for ring in poly]}
                                 for w in walks if w.get("the_geom")]}
            json.dump(doc, open(os.path.join(sdir, f), "w"), separators=(",", ":"))
            n_streets += 1

    import interiors  # it reads the complexes just written
    interiors.write(raw, out)

    print(f"complexes {len(recs)}, stops {sum(len(r['stops']) for r in recs.values())}, entrances {n_ent}, "
          f"elevators+escalators {n_eq} (rise known {sum(e['rise_ft'] is not None for r in recs.values() for e in r['equipment'])}), "
          f"with fare counts {sum(bool(r['fare']) for r in recs.values())}, with ridership {len(ridership)}, "
          f"with envelope {sum(bool(r['envelope']) for r in recs.values())} (unmatched {unmatched_env}), "
          f"with OSM platforms {sum(bool(r['osm_platforms']) for r in recs.values())}, with OSM tracks {sum(bool(r['osm_tracks']) for r in recs.values())}, car classes {len(classes)}, street files {n_streets}")


if __name__ == "__main__":
    main()
