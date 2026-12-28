"""A station on a curve, drawn in a frame that follows it: v runs along the curve, u square across it.

`spine` is a list of [v, U, V, heading] (feet; heading in radians, clockwise from +V) every STEP ft in the station's
straight frame; past its ends the frame runs on straight. `bent` takes (u, v) to the straight (U, V) and `unbend` brings
it back. The app does the same (web/src/core/bend.js), so everything is laid out and walked as if the station were straight.
"""
import math

STEP, EASE = 25.0, 60.0   # ft between samples; a heading is the mean over this much track either side
BENT = 12.0               # ft: an outline this much out of straight is a curved platform, not a loose drawing


def off_straight(pts):
    """How far an outline bends, ft: its smallest rectangle's width past the platform's own."""
    from shapely.geometry import Polygon
    g = Polygon(pts).buffer(0)
    if g.is_empty:
        return 0.0
    c = list(g.minimum_rotated_rectangle.exterior.coords)
    w, l = sorted((math.dist(c[0], c[1]), math.dist(c[1], c[2])))
    return w - g.area / l


def spine(line, lo, hi):
    """The spine along `line` [(U, V)...] (running +V), kept curved between V = lo and hi; v = 0 where V = 0."""
    from shapely.geometry import LineString, Point
    g = LineString(line)
    at = lambda V: g.project(min((Point(g.interpolate(s)) for s in range(0, int(g.length), 5)), key=lambda p: abs(p.y - V)))
    s0, a, b = at(0), at(lo), at(hi)
    def heading(s):
        s = min(max(s, a), b)
        p, q = g.interpolate(max(0, s - EASE)), g.interpolate(min(g.length, s + EASE))
        return math.atan2(q.x - p.x, q.y - p.y)
    n = max(1, math.ceil((b - a) / STEP))
    vs = [a + (b - a) * i / n for i in range(n + 1)]
    # walked from the middle out by its own headings, so the samples and the headings always agree
    mid = min(range(n + 1), key=lambda i: abs(vs[i] - s0))
    p = g.interpolate(vs[mid])
    pts = {mid: (p.x, p.y)}
    for way in (1, -1):
        i = mid
        while 0 <= i + way <= n:
            h, d = (heading(vs[i]) + heading(vs[i + way])) / 2, vs[i + way] - vs[i]
            pts[i + way] = (pts[i][0] + math.sin(h) * d, pts[i][1] + math.cos(h) * d)
            i += way
    return [[round(vs[i] - s0, 2), round(pts[i][0], 3), round(pts[i][1], 3), round(heading(vs[i]), 6)] for i in range(n + 1)]


def _at(sp, v):
    """Point and heading of the spine at v."""
    if v <= sp[0][0] or v >= sp[-1][0]:
        v0, x, y, h = sp[0] if v <= sp[0][0] else sp[-1]
        return x + math.sin(h) * (v - v0), y + math.cos(h) * (v - v0), h
    i = next(i for i in range(1, len(sp)) if v <= sp[i][0])
    a, b = sp[i - 1], sp[i]
    k = (v - a[0]) / (b[0] - a[0])
    return tuple(a[j] + (b[j] - a[j]) * k for j in (1, 2, 3))


def bent(sp, u, v):
    x, y, h = _at(sp, v)
    return x + u * math.cos(h), y - u * math.sin(h)


def unbend(sp, U, V):
    near = min(sp, key=lambda p: math.dist((U, V), p[1:3]))
    i, ahead = sp.index(near), lambda v: (lambda x, y, h: (U - x) * math.sin(h) + (V - y) * math.cos(h))(*_at(sp, v))
    # the foot of the perpendicular: ahead() falls through zero there, between the samples either side (or past an end)
    lo, hi = sp[max(0, i - 1)][0], sp[min(len(sp) - 1, i + 1)][0]
    if i == 0 and ahead(sp[0][0]) < 0:
        v = sp[0][0] + ahead(sp[0][0])
    elif i == len(sp) - 1 and ahead(sp[-1][0]) > 0:
        v = sp[-1][0] + ahead(sp[-1][0])
    else:
        for _ in range(50):
            v = (lo + hi) / 2
            lo, hi = (v, hi) if ahead(v) > 0 else (lo, v)
    x, y, h = _at(sp, v)
    return (U - x) * math.cos(h) - (V - y) * math.sin(h), v


def settle(sp, outlines):
    """The spine moved onto the platforms themselves: a surveyed track swings about where their outlines [(U, V)...] run true."""
    from shapely.geometry import LineString, Polygon
    shapes = [Polygon([unbend(sp, *c) for c in pts]).buffer(0) for pts in outlines]
    lo, hi = (f(g.bounds[i] for g in shapes) for f, i in ((min, 1), (max, 3)))
    vs = [lo + (hi - lo) * k / 60 for k in range(61)]
    def middles(g):
        cut = {v: g.intersection(LineString([(-1e3, v), (1e3, v)])) for v in vs if g.bounds[1] + 10 < v < g.bounds[3] - 10}
        cut = {v: c.centroid.x for v, c in cut.items() if not c.is_empty}
        mean = sum(cut.values()) / len(cut)
        return {v: u - mean for v, u in cut.items()}
    rows = [middles(g) for g in shapes]
    off = [(v, sum(got) / len(got)) for v in vs if (got := [r[v] for r in rows if v in r])]
    line = [bent(sp, 0, lo - 200)] + [bent(sp, u, v) for v, u in off] + [bent(sp, off[-1][1], hi + 200)]
    return spine(line, sp[0][2], sp[-1][2])


def outline(rect, to_xy, step=STEP):
    """A rect's outline in the city frame, cut fine enough along v to follow a curve."""
    u0, v0, u1, v1 = rect
    n = max(1, math.ceil((v1 - v0) / step))
    vs = [v0 + (v1 - v0) * i / n for i in range(n + 1)]
    return [to_xy(u0, v) for v in vs] + [to_xy(u1, v) for v in reversed(vs)]
