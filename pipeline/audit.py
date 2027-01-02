"""What is wrong with every drawing, checked against its records, and what to fix next.

    python3 pipeline/audit.py                   every check's count, and the twenty drawings to fix first
    python3 pipeline/audit.py <drawing id>      each fault of one drawing, by name
    python3 pipeline/audit.py --keep            keep these counts: a test fails when a later change makes one worse

Each drawing scores 100 less what its faults cost; the list is ordered by riders times what is lost. Writes
data/audit.csv, one row per drawing. What is *known* of a station, beside what is wrong with it, is pipeline/known.py.
"""
import collections, csv, itertools, json, os, sys
import fare, library, rules

HERE = os.path.dirname(os.path.abspath(__file__))
APP, KEPT = os.path.join(HERE, "..", "web", "public", "data", "complexes"), os.path.join(HERE, "..", "data", "audit.json")
STAIRS = ("stair", "escalator")
HEAD = 7.5   # ft over a floor or a tread that belongs to whoever stands on it
CAR = (5, 13)  # half the width and the height a train takes over its rails
# check -> (what one costs the score, what it finds)
CHECKS = {
    "no_fare": (25, "no fare line"),
    "open_fare": (15, "a turnstile row someone can walk round"),
    "wrong_side": (20, "a way from the street to the trains that passes no turnstile"),
    "lift_side": (10, "a street elevator that lands past the turnstiles of a hall"),
    "clash": (15, "two rooms in one place"),
    "stairs_cross": (15, "a stair through another stair or a floor it does not serve"),
    "train_way": (20, "a room or stair in the way of the trains"),
    "entrances": (5, "an entrance the MTA lists, not drawn"),
    "elevators": (5, "an elevator the MTA lists, not drawn, or one it does not list"),
    "escalators": (5, "an escalator the MTA lists, not drawn, or one it does not list"),
}


def height(s, p):
    """The tread of a stair under a point of its footprint."""
    from shapely.affinity import rotate
    from shapely.geometry import Point
    run = s.get("run") or s["rect"]
    p = rotate(Point(p), -s.get("turn", 0), origin=((run[0] + run[2]) / 2, (run[1] + run[3]) / 2))
    k = 0 if s["ramp"]["axis"] == "u" else 1
    t = ((p.x, p.y)[k] - run[k]) / ((run[k + 2] - run[k]) or 1)
    return s["ramp"]["z0"] + min(1, max(0, t)) * (s["ramp"]["z1"] - s["ramp"]["z0"])


def pieces(r, rooms, dims, shapes):
    """The floor a room is part of, cut by its turnstile rows and the stairs that open in it: every room at its level that
    touches it, as separate pieces."""
    from shapely.geometry import LineString
    from shapely.ops import unary_union
    level = [q for q in rooms if not q.get("ramp") and abs(q["z"] - r["z"]) < 1]
    walls, wells = [], [shapes[q["id"]] for q in rooms if q.get("ramp") and min(q["ramp"]["z0"], q["ramp"]["z1"]) - 1 < r["z"] < max(q["ramp"]["z0"], q["ramp"]["z1"]) + 1]
    for q in level:
        for f in q.get("fare", []):
            (u, v), (du, dv) = fare.frame(f)
            walls += [LineString([(u + du * s, v + dv * s) for s in (a - 0.9, b + 0.9)]).buffer(0.2) for a, b in [fare.stand(f, dims), *f.get("rail", [])]]
    cut = unary_union([shapes[q["id"]].buffer(0.3) for q in level]).difference(unary_union(walls + wells))
    return [p for p in getattr(cut, "geoms", [cut]) if p.area > 4 and p.intersects(shapes[r["id"]])]


def leaks(r, rooms, doors, dims, shapes, lifts=()):
    """Whether someone gets from the street to the trains through this room without passing its turnstiles."""
    from shapely.geometry import Point
    street, paid = [], []
    for q in rooms:
        if q.get("ramp"):
            if min(abs(r["z"] - z) for z in (q["ramp"]["z0"], q["ramp"]["z1"])) < 1:
                if q["id"] in doors or outside(q, r["z"], rooms, shapes):
                    street.append(mouth(q, r["z"]))
                elif to_trains(q, r["z"], rooms, doors, dims, shapes, set()):
                    paid.append(mouth(q, r["z"]))
        elif abs(q["z"] - r["z"]) < 1 and (q["kind"] == "platform" or q.get("transfer")):
            paid.append(shapes[q["id"]])
    beside = any(q["kind"] == "platform" and abs(q["z"] - r["z"]) < 1 for q in rooms)  # (one straight to a platform has a gate of its own there)
    for e in lifts:  # an elevator from the street lands outside the turnstiles of a hall
        if not beside and any(abs(z) < 1 for z in e["stops"]) and any(abs(z - r["z"]) < 1 for z in e["stops"]):
            street.append(Point(e["u"], e["v"]))
    cut = [(any(p.intersects(x) for x in street), any(p.intersects(x) for x in paid)) for p in pieces(r, rooms, dims, shapes)]
    # a house at street level has its door in the wall of a side no train is on
    return any(a and b for a, b in cut) or r["id"] in doors and all(b for _, b in cut)


def to_trains(s, z, rooms, doors, dims, shapes, seen):
    """Whether a stair from the floor at z leads to the trains with no more turnstiles on the way: not when it only lands
    on the street side of another hall's row (Bowling Green's underpass). One that lands on no floor counts as if it did."""
    far = max((s["ramp"]["z0"], s["ramp"]["z1"]), key=lambda q: abs(q - z))
    land = [(q, p) for q in rooms if not q.get("ramp") and abs(q["z"] - far) < 1 for p in pieces(q, rooms, dims, shapes) if p.intersects(mouth(s, far))]
    if not land or any(q["kind"] == "platform" or q.get("transfer") for q, _ in land):
        return True
    seen = seen | {s["id"]}
    near = [q for q in rooms if not q.get("ramp") and abs(q["z"] - far) < 1 and (q["kind"] == "platform" or q.get("transfer"))]
    if any(p.intersects(shapes[q["id"]]) for q in near for _, p in land):
        return True
    on = [q for q in rooms if q.get("ramp") and q["id"] not in seen | doors and min(abs(far - h) for h in (q["ramp"]["z0"], q["ramp"]["z1"])) < 1
          and any(p.intersects(mouth(q, far)) for _, p in land) and not outside(q, far, rooms, shapes)]
    return any(to_trains(q, far, rooms, doors, dims, shapes, seen) for q in on)


def outside(s, z, rooms, shapes):
    """Whether a stair up from the floor at z comes out on the street: at its level, where no room stands."""
    top = max(s["ramp"]["z0"], s["ramp"]["z1"])
    return z < -1 and abs(top) < 1 and not any(not q.get("ramp") and abs(q["z"]) < 1 and shapes[q["id"]].intersects(mouth(s, top)) for q in rooms)


def mouth(s, z):
    """The end of a stair that opens on the floor at z, and a step beyond it."""
    from shapely.affinity import rotate
    from shapely.geometry import box
    a, b, c, d = s.get("run") or s["rect"]
    low, up = abs(s["ramp"]["z0"] - z) < abs(s["ramp"]["z1"] - z), s["ramp"]["axis"] == "u"
    end = (a - 2, b + 1, a + 0.1, d - 1) if up and low else (c - 0.1, b + 1, c + 2, d - 1) if up else (a + 1, b - 2, c - 1, b + 0.1) if low else (a + 1, d - 0.1, c - 1, d + 2)
    return rotate(box(*end), s.get("turn", 0), origin=((a + c) / 2, (b + d) / 2))


def drawn(spec):
    """{kind: the codes of the machines a drawing has}; one without a code goes by its room."""
    return {"elevator": {e.get("code") or e["id"] for e in spec["equipment"] if e["kind"] == "elevator"} | {r["code"] for r in spec["rooms"] if r["kind"] == "ramp" and r.get("code")},  # (one on a slope is a room)
            "escalator": {r.get("code") or r["id"] for r in spec["rooms"] if r["kind"] == "escalator" and not r.get("mate")}}


def faults(spec, listed=None, hub=None):
    """[(check, what is wrong)] in one drawing. `listed`: the codes of the MTA's machines there, {kind: codes}; `hub`:
    ({kind: codes} listed, {kind: codes} drawn) in every drawing of its complex, where it shares halls with others."""
    rooms = [r for r in spec["rooms"] if r["kind"] != "street"]
    own, dims, out = [r for r in rooms if not r.get("mate")], spec["types"].get("fare_control", {}), []
    shapes, doors = {r["id"]: fare.shape(r) for r in rooms}, {e["room"] for e in spec["entrances"]} | {r["id"] for r in rooms if "entrance" in r}
    for r in own:
        for f in r.get("fare", []):
            left = fare.gaps(r, rooms, f, dims, f.get("rail", []))
            if left:
                out.append(("open_fare", f"{r['id']}: {sum(b - a for a, b in left):.0f} ft open"))
        if r.get("fare") and leaks(r, rooms, doors, dims, shapes):
            out.append(("wrong_side", r["id"]))
        elif r.get("fare") and leaks(r, rooms, doors, dims, shapes, [e for e in spec["equipment"] if e.get("stops")]):
            out.append(("lift_side", r["id"]))
    if doors & {r["id"] for r in rooms} and not any(r.get("fare") for r in rooms):  # (a platform reached only by transfer has none)
        out.append(("no_fare", spec["id"]))
    for a, b in itertools.combinations(rooms, 2):
        both = shapes[a["id"]].intersection(shapes[b["id"]]) if shapes[a["id"]].intersects(shapes[b["id"]]) else None
        if both is None or both.area < 6:
            continue
        (s, o), n = ((a, b) if a.get("ramp") else (b, a)), sum(bool(x.get("ramp")) for x in (a, b))
        p, name = both.representative_point(), f"{a['id']} and {b['id']}, {both.area:.0f} sq ft"
        if n == 2 and abs(height(a, p) - height(b, p)) < HEAD:
            out.append(("stairs_cross", name))
        elif n == 1 and min(abs(o["z"] - z) for z in (s["ramp"]["z0"], s["ramp"]["z1"])) > 1.5 and -1 < height(s, both.centroid) - o["z"] + 1 < HEAD:
            out.append(("stairs_cross", name))
        elif n == 0 and abs(a["z"] - b["z"]) < HEAD:
            out.append(("clash", name))
    from shapely.geometry import box
    for t in spec["tracks"]:
        if t.get("axis") != "v":
            continue
        way = box(t["at"] - CAR[0], t["range"][0], t["at"] + CAR[0], t["range"][1])
        for r in (r for r in rooms if r["kind"] != "platform"):
            on = shapes[r["id"]].intersection(way)
            if on.area > 8 and t["rail"] - 1 < (height(r, on.centroid) if r.get("ramp") else r["z"]) < t["rail"] + CAR[1]:
                out.append(("train_way", f"{r['id']} over {t['id']}"))
    out += [("entrances", e["id"]) for e in spec["entrances"] if not e["room"]]
    if listed is not None:
        mine = drawn(spec)
        for k in mine:
            theirs, everywhere = (listed, mine) if hub is None else hub
            out += [(k + "s", f"{c} not drawn") for c in sorted(listed[k] - everywhere[k])] + [(k + "s", f"{c} is on no list of the MTA's") for c in sorted(mine[k] - theirs[k])]
    return out


def score(got):
    """100 less what each kind of fault costs: twice for several of one kind, never more."""
    n = collections.Counter(k for k, _ in got)
    return max(0, 100 - sum(CHECKS[k][0] * min(2, c) for k, c in n.items()))


def read(name):
    with open(os.path.join(APP, name)) as f:
        return json.load(f)


def rows():
    """Every drawing with its faults and score, what to fix first on top."""
    join = lambda sets: {k: set().union(*(x[k] for x in sets)) for k in ("elevator", "escalator")}
    has = {s: {k: {e["code"] for e in on if e["kind"] == k} for k in ("elevator", "escalator")} for cx in rules.open_complexes() for s, on in rules.machines(cx).items()}
    every = [(c, read(c["file"]), join([has[s] for s in c["stops"] if s in has])) for c in read("index.json")["complexes"]]
    hubs, out = collections.defaultdict(list), []
    for c, spec, listed in every:
        if any(r.get("shared") for r in spec["rooms"]):
            hubs[c["hub"]["id"]].append((listed, drawn(spec)))
    hubs = {h: tuple(map(join, zip(*got))) for h, got in hubs.items()}
    for c, spec, listed in every:
        got = faults(spec, listed, hubs.get((c.get("hub") or {}).get("id")))
        out.append({"id": c["id"], "riders": c.get("riders") or 0, "score": score(got), "faults": got})
    return sorted(out, key=lambda r: (-r["riders"] * (100 - r["score"]), r["score"]))


def totals(every):
    """{check: drawings with at least one}."""
    return {k: sum(any(f == k for f, _ in r["faults"]) for r in every) for k in CHECKS}


if __name__ == "__main__":
    every = rows()
    if sys.argv[1:] and not sys.argv[1].startswith("-"):
        r = next(r for r in every if r["id"] == sys.argv[1])
        print(f"{r['id']}: {r['score']}")
        for k, what in r["faults"]:
            print(f"  {CHECKS[k][1]}: {what}")
        sys.exit()
    n = totals(every)
    if "--keep" in sys.argv:
        with open(KEPT, "w") as f:
            f.write(json.dumps(n, indent=1) + "\n")
    with open(os.path.join(HERE, "..", "data", "audit.csv"), "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["drawing", "riders", "score", *CHECKS])
        w.writerows([r["id"], r["riders"], r["score"], *(sum(k == x for x, _ in r["faults"]) for k in CHECKS)] for r in every)
    for k, c in n.items():
        print(f"{c:4} drawings  {CHECKS[k][1]}")
    print(f"{sum(r['score'] for r in every) / len(every):.0f} of 100 on average; {sum(not r['faults'] for r in every)} of {len(every)} clean. First to fix:")
    for r in every[:20]:
        print(f"  {r['score']:3}  {r['id']}: {', '.join(f'{c} {k}' for k, c in collections.Counter(k for k, _ in r['faults']).items())}")
