"""Draft and build every complex a template takes, into a scratch registry, so the web lints can run on all of them.

    python3 pipeline/draft_all.py <out dir>
    NYT_COMPLEXES=<out dir> npx vitest run test/detail.test.js test/geometry.test.js     (in web/)

Prints how many drafted, and why the rest need a hand layout. Writes nothing in the repo.
"""
import collections, contextlib, io, json, os, sys
import build_complex, hub, template

SYSTEM = os.path.join(template.HERE, "..", "web", "public", "data", "system.json")


def main(out):
    os.makedirs(out, exist_ok=True)
    system = json.load(open(SYSTEM))
    why, families = collections.Counter(), collections.Counter()
    for c in json.load(open(os.path.join(template.OPEN, "index.json")))["complexes"]:
        try:
            lays, _ = hub.drafts(c, system)
        except SystemExit as e:
            why[str(e).split(": ", 1)[-1].split(";")[0]] += 1
            continue
        for lid, lay in lays:
            lid = f"open-{c['id']}-{lid}"  # a scratch name, never a drawn station's layout
            path = os.path.join(template.HERE, "complexes", f"{lid}.layout.json")
            json.dump({**lay, "id": lid}, open(path, "w"))
            try:
                with contextlib.redirect_stdout(io.StringIO()):
                    build_complex.build(lid, SYSTEM, os.path.join(out, f"{lid}.json"))
                families[lay["template"]] += 1
            except SystemExit as e:
                why[f"build: {str(e).splitlines()[0]}"] += 1
            finally:
                os.remove(path)
    print(f"stations drafted {sum(families.values())}:", dict(families.most_common()))
    print("complexes for a hand layout:", dict(why.most_common()))


if __name__ == "__main__":
    main(sys.argv[1])
