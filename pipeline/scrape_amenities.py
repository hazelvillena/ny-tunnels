"""Scrape the MTA Subway Station Amenities dataset (data.ny.gov 6yjv-fk7g) into one row per station.
    python3 pipeline/scrape_amenities.py [out.csv]
Keeps the latest month for every station: turnstiles, HEETs, AutoGates, pilot gates, elevators, escalators,
help points, clocks, restrooms and OMNY machines. The fare typology (library/typology.json) maps each count to a
type through `record_key`, and the pipeline lints drawn arrays against it. Positions are not in the data."""
import csv, datetime, io, json, os, sys, urllib.request

URL = "https://data.ny.gov/resource/6yjv-fk7g.csv?$limit=500000"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "library", "data", "amenities.csv")
# dataset amenity values -> our column names (the ones typology record_key uses)
KEYS = {"TURNSTILE": "turnstile", "HIGH_ENTRY_EXIT_TURNSTILE": "heet", "ADA_FARE_ACCESS_SYSTEM_ENTRANCE": "ada_gate_entry",
        "ADA_FARE_ACCESS_SYSTEM_EXIT": "ada_gate_exit", "PILOT_FARE_GATE": "pilot_fare_gate", "ELEVATOR": "elevator",
        "ESCALATOR": "escalator", "HELP_POINT": "help_point", "COUNTDOWN_CLOCK": "countdown_clock",
        "PUBLIC_RESTROOM": "public_restroom", "OMNY_VENDING_MACHINE": "omny_vending"}


def col(header, *words):
    """The first column whose name holds all of `words`; the dataset's exact names are not documented."""
    for h in header:
        if all(w in h.lower() for w in words):
            return h
    raise SystemExit(f"no column with {words} in {header}")


def main(out=OUT):
    rows = list(csv.DictReader(io.StringIO(urllib.request.urlopen(URL, timeout=120).read().decode())))
    h = list(rows[0])
    c_st = col(h, "mrn") if any("mrn" in x.lower() for x in h) else col(h, "station", "id")
    c_line, c_type, c_n, c_month = col(h, "line"), col(h, "amenit", "type"), col(h, "count"), col(h, "month")
    latest = {}
    for r in rows:
        k = r[c_st]
        if r[c_month] >= latest.get(k, ""):
            latest[k] = r[c_month]
    table = {}
    for r in rows:
        if r[c_month] != latest[r[c_st]] or r[c_type] not in KEYS:
            continue
        t = table.setdefault(r[c_st], {"station_mrn": r[c_st], "line": r[c_line], "month": r[c_month][:7]})
        t[KEYS[r[c_type]]] = int(float(r[c_n] or 0))
    cols = ["station_mrn", "line", "month", *KEYS.values()]
    with open(out, "w", newline="") as f:
        w = csv.DictWriter(f, cols, restval=0)
        w.writeheader()
        w.writerows(sorted(table.values(), key=lambda t: t["station_mrn"]))
    meta = {"source": "mta-amenities", "url": URL, "retrieved": datetime.date.today().isoformat(), "stations": len(table)}
    json.dump(meta, open(out + ".json", "w"), indent=1)
    print(f"wrote {out}: {len(table)} stations")


if __name__ == "__main__":
    main(*sys.argv[1:2])
