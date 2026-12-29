"""A whole MTA complex by template: one station per stop, each at its own true angle, and the transfers between them.

    python3 pipeline/hub.py <open complex id>          what it drafts, without writing

Every stop is drafted on its own (template.draft), nearest the street first, each keeping clear of the ones before it.
The MTA lets riders change between all of them inside fare control; no open record says along which passage. So the
transfers are estimated: the shortest set of passages that joins every station, each leaving a mezzanine or underpass
by a doorway and routed clear of every platform box. They land in web/public/data/complexes/hub-<id>.json, in the
system.json frame, because the stations they join do not share one.
"""
import heapq, itertools, json, math, os, re, sys
import interior, template

DOOR_W, DOOR_L, HEAD = 10.0, 8.0, 9.0   # a transfer passage: width, its doorway's length, headroom (ft)
SLOPE = 0.5                             # the steepest a passage runs, stairs and all, over its length
REACH = (10, 30, 60, 100)               # ft a passage may run straight out of its doorway before it turns
SIDESTEPS = (0, 40, -40, 80, -80, 140, -140, 220, -220)  # ft a passage may swing out to pass another line


def slug(text):
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def corners(rect, to_xy):
    from shapely.geometry import Polygon
    a, b, c, d = rect
    return Polygon([to_xy(a, b), to_xy(c, b), to_xy(c, d), to_xy(a, d)])


def fills(lay, to_xy):
    """What a drafted station takes up: [(footprint, z0, z1)]."""
    out = [(corners(s["rect"], to_xy), s["floor"] - 1.5, s["ceil"] + 1) for s in lay["shells"]]
    for r in lay["rooms"]:
        if r.get("ramp"):  # by eighths, so a stair takes only its own slope
            k, (u0, v0, u1, v1) = 0 if r["ramp"]["axis"] == "u" else 1, r["rect"]
            for i in range(8):
                part, z = [u0, v0, u1, v1], r["ramp"]["z0"] + (r["ramp"]["z1"] - r["ramp"]["z0"]) * (i + 0.5) / 8
                part[k], part[k + 2] = r["rect"][k] + (r["rect"][k + 2] - r["rect"][k]) * i / 8, r["rect"][k] + (r["rect"][k + 2] - r["rect"][k]) * (i + 1) / 8
                out.append((corners(part, to_xy), z - 2, z + 8))
        elif r.get("shell"):
            out.append((corners(r["rect"], to_xy), r["z"] - 1.5, r["z"] + r.get("ceil", 9) + 1))
    return out


def drafts(c, system):
    """[(layout id, layout)] for every stop of a complex, and its hub file (None for a single stop)."""
    from shapely.ops import nearest_points, unary_union
    from shapely.geometry import Polygon
    if interior.file(c["id"]):
        return interior.drafts(c, system)
    cx = json.load(open(os.path.join(template.OPEN, "complexes", f"{c['id']}.json")))
    stations = {s["id"]: s for s in system["stations"]}
    stops = [stations[s] for s in c["stops"] if s in stations]
    name = re.sub(r"\s*\(.*$", "", c["name"])
    files = template.hub_file(str(c["id"]))
    shared = template.station_file(files[0]).get("shared") if files else None  # lines on two sides of the same platforms: one drawing
    if shared:
        return [(files[0], template.draft(str(c["id"]), files[0], shared=shared))], None
    if len(stops) == 1:
        lid = slug(f"{name} {''.join(c['routes'])}")
        return [(lid, template.draft(str(c["id"]), lid))], None
    known = template.hub_file(str(c["id"]))
    hub, name = known or (slug(name), name)
    own = {k: unary_union([Polygon(p["pts"]).buffer(0) for p in v[0]]) for k, v in template.share(cx, stations).items()}
    out, taken, done = [], [], set()
    for s in sorted(stops, key=lambda s: abs(s["z"])):
        rest = unary_union([g for k, g in own.items() if k != s["id"] and not g.is_empty])
        meet = nearest_points(own[s["id"]], rest)[0] if not own[s["id"]].is_empty else None
        lid = f"{hub}-{slug(''.join(s['routes']))}"
        # the stops still to draft, as boxes round their outlines
        later = [(own[t["id"]].buffer(18), z - 6, z + template.BOX_HEAD + 1) for t in stops if t["id"] not in done | {s["id"]} and not own[t["id"]].is_empty for z in t.get("levels", [t["z"]])]
        done.add(s["id"])
        lay = template.draft(str(c["id"]), lid, s["id"], {"id": hub, "name": name}, (meet.x, meet.y) if meet else (s["x"], s["y"]), taken + later)
        lay["view"]["short"] = f"{lay['name']} {' '.join(s['routes'])}"
        to_xy = template.unframe((s["x"], s["y"]), lay["bearing_deg"])
        mine = fills(lay, to_xy)
        out.append({"id": lid, "lay": lay, "to_xy": to_xy, "fills": mine})
        taken = taken + mine
    links = join(out)
    for o in out:
        for r in o["lay"]["rooms"]:
            r.pop("door", None)
    return [(o["id"], o["lay"]) for o in out], {"id": hub, "name": name, "complex": str(c["id"]), "stations": [o["id"] for o in out], "links": links}


def doors(o):
    """Where a transfer may leave a station: each side of its mezzanines and underpasses: (room, sign, u, v, z, x, y, dx, dy)."""
    got = []
    for r in o["lay"]["rooms"]:
        if "door" not in r:
            continue
        for sg in (1, -1):
            u, v = (r["rect"][2] if sg > 0 else r["rect"][0]) + sg * DOOR_L, r["door"]
            (x, y), (x0, y0) = o["to_xy"](u, v), o["to_xy"](u - sg * DOOR_L, v)
            rect = [min(u, u - sg * DOOR_L), v - DOOR_W / 2, max(u, u - sg * DOOR_L), v + DOOR_W / 2]
            if any(template.overlap(rect, q["rect"]) for q in o["lay"]["rooms"] if q.get("ramp") and min(q["ramp"]["z0"], q["ramp"]["z1"]) < r["z"] + 8 and max(q["ramp"]["z0"], q["ramp"]["z1"]) > r["z"] - 1):
                continue
            got.append({"o": o, "room": r, "rect": rect, "xyz": (x, y, r["z"]), "out": ((x - x0) / DOOR_L, (y - y0) / DOOR_L), "street": abs(r["z"]) < 1})
    return got


def profile(pts, za, zb, early):
    """Heights along a passage: level, then down (or up) at SLOPE as early or as late as it can. None if too steep."""
    run = [0.0]
    for a, b in zip(pts, pts[1:]):
        run.append(run[-1] + math.dist(a, b))
    need = abs(zb - za) / SLOPE
    if need > run[-1] - 8:
        return None
    s0 = 4 if early else run[-1] - 4 - need
    cut = sorted({*run, s0, s0 + need})
    def at(s):
        for (a, b), (r0, r1) in zip(zip(pts, pts[1:]), zip(run, run[1:])):
            if s <= r1 + 1e-6:
                k = (s - r0) / ((r1 - r0) or 1)
                return a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k
    return [(*at(s), za + (zb - za) * min(1, max(0, (s - s0) / (need or 1)))) for s in cut]


def clear(path, stuff, skip):
    """Whether a passage misses everything the stations fill (its own two landings apart)."""
    from shapely.geometry import LineString
    for a, b in zip(path, path[1:]):
        n = max(1, math.ceil(math.dist(a, b) / 20))
        for i in range(n):
            p, q = ([a[k] + (b[k] - a[k]) * t / n for k in range(3)] for t in (i, i + 1))
            g, lo, hi = LineString([p[:2], q[:2]]).buffer(DOOR_W / 2 + 0.5, cap_style=2), min(p[2], q[2]) - 1, max(p[2], q[2]) + HEAD
            if any(lo < zb and za < hi and g.intersects(f) for f, za, zb in stuff if (za, zb, f) not in skip):
                return False
    return True


def route(a, b, stuff):
    """The shortest passage from door a to door b, or None."""
    from shapely.geometry import LineString
    (ax, ay, az), (bx, by, bz) = a["xyz"], b["xyz"]
    d = math.dist((ax, ay), (bx, by))
    if d > 1500:
        return None
    best = None
    for far, off in sorted(itertools.product(REACH, SIDESTEPS), key=lambda x: 2 * x[0] + abs(x[1])):
        p0, p1 = (ax + a["out"][0] * far, ay + a["out"][1] * far), (bx + b["out"][0] * far, by + b["out"][1] * far)
        dx, dy = p1[0] - p0[0], p1[1] - p0[1]
        l = math.hypot(dx, dy) or 1
        mid = [((p0[0] + p1[0]) / 2 - dy / l * off, (p0[1] + p1[1]) / 2 + dx / l * off)] if off else []
        pts = [(ax, ay), p0, *mid, p1, (bx, by)]
        # no hairpins: every corner turns less than 120 degrees
        if any((q[0] - p[0]) * (r[0] - q[0]) + (q[1] - p[1]) * (r[1] - q[1]) < -0.5 * math.dist(p, q) * math.dist(q, r) for p, q, r in zip(pts, pts[1:], pts[2:])):
            continue
        for early in (False, True):
            path = profile(pts, az, bz, early)
            if path and (not best or LineString(pts).length < best[0]) and clear(path, stuff, ()):
                best = (LineString(pts).length, path)
    return best


def join(stations):
    """The passages that join every station of a complex, shortest first (Kruskal), each with a doorway room at both ends."""
    stuff = [f for o in stations for f in o["fills"]]
    tries, links, group = [], [], {o["id"]: o["id"] for o in stations}
    for o, p in itertools.combinations(stations, 2):
        for a, b in itertools.product(doors(o), doors(p)):
            tries.append((math.dist(a["xyz"], b["xyz"]) + 400 * (a["street"] + b["street"]), len(tries), a, b))
    heapq.heapify(tries)
    used = []
    while tries and len(set(group.values())) > 1:
        _, _, a, b = heapq.heappop(tries)
        ga, gb = group[a["o"]["id"]], group[b["o"]["id"]]
        if ga == gb:
            continue
        got = route(a, b, stuff + used)
        if not got:
            continue
        for e, other in ((a, b), (b, a)):
            lay, key = e["o"]["lay"], next(iter(e["o"]["lay"]["lines"]))
            if not any(r["rect"] == e["rect"] for r in lay["rooms"]):
                lay["rooms"].append({"id": f"{key}-to-{next(iter(other['o']['lay']['lines']))}", "name": f"Transfer to the {' '.join(other['o']['lay']['lines'][next(iter(other['o']['lay']['lines']))]['routes'])}",
                                     "line": key, "kind": "passage", "rect": e["rect"], "z": e["room"]["z"], "ceil": 9, "shell": True, "src": ["est"], "transfer": other["o"]["id"]})
        links.append({"a": a["o"]["id"], "b": b["o"]["id"], "w": DOOR_W, "h": HEAD, "pts": [[round(c, 1) for c in p] for p in got[1]]})
        from shapely.geometry import LineString
        used += [(LineString([p[:2], q[:2]]).buffer(DOOR_W / 2), min(p[2], q[2]) - 1, max(p[2], q[2]) + HEAD) for p, q in zip(got[1][1:], got[1][2:-1]) if p[:2] != q[:2]]
        group = {k: ga if v == gb else v for k, v in group.items()}
    if len(set(group.values())) > 1:
        apart = [k for k, v in group.items() if v != group[stations[0]["id"]]]
        stations[0]["lay"].setdefault("lint", []).append(f"no transfer passage found clear of the other lines to {', '.join(apart)}")
    return links


if __name__ == "__main__":
    system = json.load(open(os.path.join(template.OPEN, "..", "system.json")))
    c = next(c for c in json.load(open(os.path.join(template.OPEN, "index.json")))["complexes"] if str(c["id"]) == sys.argv[1])
    lays, hub = drafts(c, system)
    for lid, lay in lays:
        print(f"{lid}: {lay['template']}, {len(lay['tracks'])} tracks, bearing {lay['bearing_deg']}, lint: {'; '.join(lay.get('lint', [])) or 'none'}")
    for l in (hub or {}).get("links", []):
        print(f"  {l['a']} to {l['b']}: {sum(math.dist(p, q) for p, q in zip(l['pts'], l['pts'][1:])):.0f} ft, {l['pts'][0][2]:.0f} to {l['pts'][-1][2]:.0f}")
