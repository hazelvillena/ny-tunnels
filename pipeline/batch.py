"""Add the next batch of drafted complexes to the app, busiest first (MTA ridership, last 12 months).

    python3 pipeline/batch.py 20            the next 20 not drawn yet
    python3 pipeline/batch.py 611 610       these open complex ids (again), whatever is drawn

A complex is one station per stop (pipeline/hub.py); one a template refuses is skipped, with the reason. Writes each
layout to pipeline/complexes/<id>.layout.json and builds it into web/public/data/complexes/, which registers it, with the
transfers of a hub in hub-<id>.json. Each complex needs its station file (library/stations/<id>.json: platforms and
tracks from its Wikipedia infobox) before it is committed; with one, the template follows it. Then lint, capture and
look (docs/scaling-up.md).
"""
import contextlib, io, json, os, sys
import build_complex, hub, template

WEB = os.path.join(template.HERE, "..", "web", "public", "data")


def write(path, d, **kw):
    with open(path, "w") as f:
        json.dump(d, f, ensure_ascii=False, **kw)
        f.write("\n")


def main(args):
    reg = json.load(open(os.path.join(WEB, "complexes", "index.json")))["complexes"]
    drawn, system = {s for c in reg for s in c["stops"]}, json.load(open(os.path.join(WEB, "system.json")))
    every = sorted(json.load(open(os.path.join(template.OPEN, "index.json")))["complexes"], key=lambda c: -(c.get("riders_12mo") or 0))
    n = int(args[0]) if len(args) == 1 and int(args[0]) <= 100 else None
    todo = [c for c in every if not drawn & set(c["stops"])] if n else [c for c in every if str(c["id"]) in args]
    added = []
    for c in todo:
        if n and len(added) == n:
            break
        try:
            lays, joined = hub.drafts(c, system)
        except SystemExit as e:
            print(f"-- {c['name']}: {e}")
            continue
        for lid, lay in lays:
            write(os.path.join(template.HERE, "complexes", f"{lid}.layout.json"), lay, indent=1)
            with contextlib.redirect_stdout(io.StringIO()):
                build_complex.build(lid, os.path.join(WEB, "system.json"), os.path.join(WEB, "complexes", f"{lid}.json"))
            print(f"{lid}: {lay['template']}, lint: {'; '.join(lay.get('lint', [])) or 'none'}")
        if joined:
            write(os.path.join(WEB, "complexes", f"hub-{joined['id']}.json"), joined)
        if not template.hub_file(str(c["id"])):
            print(f"   {c['name']}: no station file yet")
        added.append(",".join(lid for lid, _ in lays))
    print(",".join(added))


if __name__ == "__main__":
    main(sys.argv[1:])
