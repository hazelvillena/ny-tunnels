"""What is on record for each stop, for the whole network drawing (web/src/ui/network.js): its layout (a station file),
its colours (seen in a photo) and its depth (published, or summed from MTA records).
Usage: python3 pipeline/build_record.py   (after station files, colours or depths change)"""
import glob
import json
import os

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
DEPTH = {"documented", "rises"}  # as web/src/data/depth.js reads them


def record(stations, files, colours):
    """{source: [stop id]}, stops in the order they come"""
    drawn = {str(k) for f in files for k in [f["complex"], *f["stations"]]}
    seen = {s for s, c in colours.items() if set(c) - {"name", "src"}}
    has = {"layout": lambda s: s["complex"] in drawn or s["id"] in drawn, "colours": lambda s: s["id"] in seen, "depth": lambda s: s["depth_src"] in DEPTH}
    return {k: [s["id"] for s in stations if f(s)] for k, f in has.items()}


def load(*p):
    with open(os.path.join(ROOT, *p)) as f:
        return json.load(f)


def main():
    files = [load(p) for p in sorted(glob.glob(os.path.join(ROOT, "library", "stations", "*.json")))]
    out = record(load("web", "public", "data", "system.json")["stations"], files, load("library", "colors.json"))
    with open(os.path.join(ROOT, "web", "public", "data", "record.json"), "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print({k: len(v) for k, v in out.items()})


if __name__ == "__main__":
    main()
