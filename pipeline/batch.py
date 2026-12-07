"""Add the next batch of template-drafted stations to the app, busiest first (MTA ridership, last 12 months).

    python3 pipeline/batch.py 20

Skips complexes already in the registry and the ones a template refuses. Writes each layout to
pipeline/complexes/<id>.layout.json and builds it into web/public/data/complexes/, which registers it. Each one needs
its station file (library/stations/<id>.json: platforms and tracks from its Wikipedia infobox) before it is committed;
with one, the template follows it. Then lint, capture and look (docs/scaling-up.md).
"""
import contextlib, io, json, os, re, sys
import build_complex, template

WEB = os.path.join(template.HERE, "..", "web", "public", "data")


def layout_id(c):
    """'Astoria-Ditmars Blvd (N,W)' -> 'astoria-ditmars-blvd-nw'"""
    name = re.sub(r"\s*\(.*\)$", "", c["name"])
    return re.sub(r"[^a-z0-9]+", "-", f"{name} {''.join(c['routes'])}".lower()).strip("-")


def main(n):
    reg = json.load(open(os.path.join(WEB, "complexes", "index.json")))["complexes"]
    drawn = {s for c in reg for s in c["stops"]}
    todo = sorted(json.load(open(os.path.join(template.OPEN, "index.json")))["complexes"], key=lambda c: -(c.get("riders_12mo") or 0))
    added = []
    for c in todo:
        if len(added) == n:
            break
        if drawn & set(c["stops"]):
            continue
        lid = layout_id(c)
        try:
            lay = template.draft(str(c["id"]), lid)
        except SystemExit:
            continue
        path = os.path.join(template.HERE, "complexes", f"{lid}.layout.json")
        json.dump(lay, open(path, "w"), indent=1, ensure_ascii=False)
        open(path, "a").write("\n")
        with contextlib.redirect_stdout(io.StringIO()):
            build_complex.build(lid, os.path.join(WEB, "system.json"), os.path.join(WEB, "complexes", f"{lid}.json"))
        added.append(lid)
        fact = "" if template.station_fact(lid, lay["lines"][next(iter(lay["lines"]))]["mrn"]) else ", no station file yet"
        print(f"{lid}: {lay['template']}, {c.get('riders_12mo') or 0:,} riders{fact}, lint: {'; '.join(lay.get('lint', [])) or 'none'}")
    print(",".join(added))


if __name__ == "__main__":
    main(int(sys.argv[1]))
