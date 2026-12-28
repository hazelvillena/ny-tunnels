"""A straight station's halls and stairs as its published plan has them (library/read/<stop id>.json), in place of the
template's. The platforms and tracks stay the template's own; facts are read off the plan, never traced.

    platforms  their names, in the template's order
    halls   `box` in the sheet's px, at the level of the platform it is `flat` with; `gate` [line, from, to]: its turnstiles
    ways    from a hall or platform (`from`), a chain of legs: `go` +u/-u/+v/-v up or down so many `risers`, `w` ft wide;
            `land` [length, width], a floor between flights (`shift` ft across); a list of legs is a branch off that floor.
            `at`: ft across from the floor's middle. The last leg down ends at platform `to`, by a passage if it is not over it.
"""
import json, os
import library

RISER = 7 / 12
HEAD = 9.0   # ft: a hall's ceiling where no plan gives it
OFF = 0.3    # ft between a stair and the platform wall it runs along


def file(stop):
    path = os.path.join(library.ROOT, "read", f"{stop}.json")
    return json.load(open(path)) if os.path.exists(path) else None


def source(plan):
    return {"id": plan["src"], "class": "derived", "note": f"{plan['read']} (page {plan['page']}: {plan['url']})"}


def rooms(plan, plats, key, stair_run):
    """(rooms, landings as template.draft keeps them, {hall id: (line, from, to)}) of a plan, on the drawn platforms."""
    q = lambda x: round(x * 2) / 2
    out, landings, gates, floors = [], [], {}, {}

    def uv(sheet, x, y):
        s = plan["sheets"][sheet]
        return s["uv"][0] + (y - s["px"][1]) * s["ft"], s["uv"][1] + (x - s["px"][0]) * s["ft"]

    def add(id_, name, kind, rect, **more):
        out.append({"id": f"{key}-{id_}", "name": name, "line": key, "kind": kind, "rect": [q(c) for c in rect], "src": ["plan"], **more})
        return out[-1]

    def floor(id_, name, kind, rect, z):
        return add(id_, name, kind, rect, z=round(z, 2), ceil=HEAD, shell=True)

    for p, name in zip(plats, plan.get("platforms", [])):
        p["name"] = name
    for h in plan["halls"]:
        (u0, v0), (u1, v1) = uv(h["sheet"], *h["box"][:2]), uv(h["sheet"], *h["box"][2:])
        p, high = plats[h["flat"]], (u0 + u1) / 2 > (plats[h["flat"]]["rect"][0] + plats[h["flat"]]["rect"][2]) / 2
        rect = [p["rect"][2], v0, u1, v1] if high else [u0, v0, p["rect"][0], v1]
        floors[h["id"]] = floor(h["id"], h["name"], "mezzanine", rect, p["z"])
        (at, a), (_, b) = uv(h["sheet"], h["gate"][1], h["gate"][0]), uv(h["sheet"], h["gate"][2], h["gate"][0])
        gates[floors[h["id"]]["id"]] = (q(at), q(a), q(b))
        landings.append((floors[h["id"]], -1 if high else 1, "v", []))

    def walk(w, legs, u, v, z, base, n, back=None):
        """Lay `legs` from the floor `base` (or the point u, v); each floor and flight in turn."""
        for leg in legs:
            if isinstance(leg, list):
                n = walk(w, leg, u, v, z, base, n)
            elif "land" in leg:
                (long, wide), (k, d) = leg["land"], back
                mid = [u, v]
                mid[k] += d * long / 2
                mid[1 - k] += leg.get("shift", 0)
                half = [wide / 2, wide / 2]
                half[k] = long / 2
                n += 1
                base = floor(f"{w['id']}-{n}", leg.get("name", "Stair landing"), "passage", [mid[0] - half[0], mid[1] - half[1], mid[0] + half[0], mid[1] + half[1]], z)["rect"]
            else:
                k, d, rise = "uv".index(leg["go"][1]), 1 if leg["go"][0] == "+" else -1, leg["risers"] * RISER
                if base:
                    p = [(base[0] + base[2]) / 2, (base[1] + base[3]) / 2]
                    p[1 - k] += leg.get("at", 0)
                    p[k] = base[k + 2] if d > 0 else base[k]
                    u, v = p
                run, a = stair_run(abs(rise)), [u, v]
                b = list(a)
                b[k] += d * run
                rect = [min(a[0], b[0]), min(a[1], b[1]), max(a[0], b[0]), max(a[1], b[1])]
                rect[1 - k], rect[3 - k] = a[1 - k] - leg["w"] / 2, a[1 - k] + leg["w"] / 2
                end = 0 if "entrance" in leg else plats[w["to"]]["z"] if leg is w["legs"][-1] and "to" in w else round(z + rise, 2)
                n += 1
                add(f"{w['id']}-{n}", f"Street stair {leg['entrance'] + 1}" if "entrance" in leg else f"Stair to {plats[w['to']]['name'][0].lower() + plats[w['to']]['name'][1:]}" if "to" in w else "Lower flight of the street stairs", "stair", rect,
                    ramp={"axis": "uv"[k], "z0": z if d > 0 else end, "z1": end if d > 0 else z}, **({"entrance": leg["entrance"]} if "entrance" in leg else {}))
                (u, v), z, back, base = b, end, (k, d), None
        return n

    for w in plan["ways"]:
        u, v = uv(w["sheet"], *w["at"])
        start = floors[w["from"]] if isinstance(w["from"], str) else plats[w["from"]]
        go, wide = w["legs"][0]["go"], w["legs"][0]["w"]
        if isinstance(w["from"], int):  # along its platform's outer wall
            r, low = start["rect"], "u0" in start["edge"]
            u = r[2] - wide / 2 - OFF if low else r[0] + wide / 2 + OFF
        elif go[1] == "v":  # off the end of its hall
            v = start["rect"][3 if go[0] == "+" else 1]
        n = walk(w, w["legs"], u, v, start["z"], None, 0)
        last = out[-1]["rect"]
        if "to" in w and isinstance(w["from"], str):  # the passage from its foot onto the platform
            r = plats[w["to"]]["rect"]
            rect = [last[2], last[1], r[0], last[3]] if last[2] < r[0] else [r[2], last[1], last[0], last[3]]
            floor(f"{w['id']}-{n + 1}", f"Passage from {plats[w['to']]['name'][0].lower() + plats[w['to']]['name'][1:]}", "passage", rect, plats[w["to"]]["z"])
    return out, landings, gates
