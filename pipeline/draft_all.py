"""Draft and build every complex a template takes, into a scratch registry, so the web lints can run on all of them.

    python3 pipeline/draft_all.py <out dir>
    NYT_COMPLEXES=<out dir> npx vitest run test/detail.test.js test/geometry.test.js     (in web/)

Prints how many drafted, and why the rest need a hand layout. Writes nothing in the repo.
"""
import collections, contextlib, io, json, os, sys
import build_complex, template

SYSTEM = os.path.join(template.HERE, "..", "web", "public", "data", "system.json")


def main(out):
    os.makedirs(out, exist_ok=True)
    why, families = collections.Counter(), collections.Counter()
    for c in json.load(open(os.path.join(template.OPEN, "index.json")))["complexes"]:
        oid, lid = str(c["id"]), f"open-{c['id']}"
        try:
            lay = template.draft(oid, lid)
        except SystemExit as e:
            why[str(e).split(": ", 1)[-1].split(";")[0]] += 1
            continue
        path = os.path.join(template.HERE, "complexes", f"{lid}.layout.json")
        json.dump(lay, open(path, "w"))
        try:
            with contextlib.redirect_stdout(io.StringIO()):
                build_complex.build(lid, SYSTEM, os.path.join(out, f"{lid}.json"))
            families[lay["_note"].split("(")[1].split(")")[0]] += 1
        except SystemExit as e:
            why[f"build: {str(e).splitlines()[0]}"] += 1
        finally:
            os.remove(path)
    print(f"drafted {sum(families.values())}:", dict(families.most_common()))
    print("hand layout:", dict(why.most_common()))


if __name__ == "__main__":
    main(sys.argv[1])
