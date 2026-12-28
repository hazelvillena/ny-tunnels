"""A row of turnstiles, and the railing that shuts what it leaves open: nobody walks round a fare line.

A row runs along an axis (`at`, `from`) or a `line` of its own. `rail` is where railing closes it (a row of railing alone has no devices), each [from, to] measured
along the row like its devices: up to the walls, and to any stair opening in its way.
"""
import math

GAP = 0.5   # ft: a gap narrower than this is shut
POST = 0.3  # an emergency gate's post (web/src/kit/fittings.js)


def shape(r):
    """A room's outline on the floor."""
    from shapely.affinity import rotate
    from shapely.geometry import Polygon, box
    if r.get("poly"):
        return Polygon(r["poly"]).buffer(0)
    return rotate(box(*r["run"]), r["turn"], origin="center") if r.get("turn") else box(*r["rect"])


def width(devices, dims):
    """How long a row stands (as fittings.js draws it): turnstiles share cabinets, so n of them have n + 1; any other
    device stands between two of its own."""
    each = lambda d: d["pitch"] if "pitch" in d else d["clear"] + 2 * d["w"] if "clear" in d else d["w"] if "aisle" in d else d["w"] + 2 * POST
    return sum(n * each(d) + d["w"] * ("pitch" in d) for t, n in devices for d in [dims[t]["dims"]])


def aisle(devices, dims):
    """The middle of the row's middle way through, from its start: where a walker passes."""
    t, n = devices[0]
    d = dims[t].get("dims") or {}
    step = d["pitch"] if "pitch" in d else d["w"] * (2 if "clear" in d else 1) + d.get("clear", 0)
    way = (d["w"] + d["pitch"]) / 2 if "pitch" in d else d["w"] + d["clear"] / 2 if "clear" in d else d["w"] / 2
    return way + step * ((n - 1) // 2)


def frame(f):
    """(a point the row's measure starts from, the way it runs)."""
    if isinstance(f.get("line"), list):
        a, b, c, d = f["line"]
        n = math.dist((a, b), (c, d))
        return (a, b), ((c - a) / n, (d - b) / n)
    return ((0, f["at"]), (1, 0)) if f["axis"] == "u" else ((f["at"], 0), (0, 1))


def stand(f, dims):
    """[from, to] of its devices along the row."""
    a = 0 if isinstance(f.get("line"), list) else f["from"]
    return [a, a + width(f["devices"], dims)]


def gaps(r, rooms, f, dims, shut=()):
    """[[from, to]] along a row where someone could walk round it: from its devices, and the railing in `shut`, to the
    walls of its room, or the ends of its `span` where a plan shows them, less the stairs whose openings stand in the way."""
    from shapely.geometry import LineString
    from shapely.ops import unary_union
    (u, v), (du, dv) = frame(f)
    at, mine = lambda s: (u + du * s, v + dv * s), stand(f, dims)
    wells = [shape(s).buffer(0.2, join_style=2) for s in rooms if s.get("ramp") and min(s["ramp"]["z0"], s["ramp"]["z1"]) - 0.1 <= r["z"] <= max(s["ramp"]["z0"], s["ramp"]["z1"]) + 0.1]
    floor = shape(r)
    line = LineString([at(-3000), at(3000)])
    along = lambda g: sorted((min(q), max(q)) for p in getattr(g, "geoms", [g]) if p.geom_type == "LineString" and not p.is_empty for q in [[(x - u) * du + (y - v) * dv for x, y in p.coords]])
    # only the stretch of floor the row stands on: a hall's other arm is another place
    here = [s for s in along(floor.intersection(line)) if s[0] < mine[1] and mine[0] < s[1]]
    if f.get("span"):
        lo, hi = f["span"]
        here = [(max(a, lo), min(b, hi)) for a, b in along(floor.intersection(line)) if a < hi and lo < b]
    free = [p for a, b in here for p in along(LineString([at(a), at(b)]).difference(unary_union(wells)))] if wells else here
    for a, b in [mine, *shut]:
        free = [p for x, y in free for p in ((x, min(y, a)), (max(x, b), y)) if p[1] - p[0] > 1e-6]
    return [[round(a, 2), round(b, 2)] for a, b in free if b - a > GAP]
