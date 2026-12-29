"""Every subway track in the city, where it really runs: web/public/data/tracks.json.

    pip install pyogrio
    python3 pipeline/build_tracks.py <Subways_Track_LRS.gdb> [system.json] [tracks.json]

The alignment is sourced: the MTA's own track centrelines (data.ny.gov dyuj-5if7, 1,923 tracks, main line and yards).
The dataset has no heights, so depth is estimated: each point takes the depth of the nearest route of its division
that runs its way (system.json: station depths, interpolated between stops), eased to a buildable grade along the track.
A track no route runs on (yards, connections) starts from the tracks it touches and climbs to the surface. Where two
lines cross below ground closer than a tunnel's height, they are moved apart, never at a station (apart()).
"""
import heapq, json, math, os, sys
from collections import defaultdict

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "web", "public", "data")
CFG = json.load(open(os.path.join(HERE, "depth_overrides.json")))
LAT0, LON0 = 40.7100, -74.0080  # same frame as build_system.py
KY = 364_000.0
KX = KY * math.cos(math.radians(LAT0))
STEP, ON_ROUTE, TOL = 40.0, 130.0, 1.0  # ft: sampling; how near a route a track must lie to take its depth and colour; simplification
ACROSS = math.sin(math.radians(25))  # two tracks at less than this to each other are joining, not crossing
CLEAR, RAMP, STOP = 16.0, 0.02, 330.0  # ft: rail to rail where one tunnel passes over another (library/typology.json tunnel_box: its walls, floor and roof); the extra grade a line may take to make that room; half a platform and its approach
DIVISION = {"IRT": set("1234567") | {"GS"}, "BMT": set("BDJLMNQR") | {"FS"}, "IND": set("ACEFGBDMNQR") | {"H", "FS"}}


def read(gdb):
    """[(track id, [parts of [x, y] in ft, the system.json frame])]"""
    import shapely
    from pyogrio.raw import read as rd
    from pyogrio import read_info
    import pyproj
    crs = read_info(gdb, layer="DOS_Track_Centerline")["crs"]
    _, _, geom, f = rd(gdb, layer="DOS_Track_Centerline")
    _, _, _, q = rd(gdb, layer="DOS_Track_CL_Sequence", columns=["RouteId", "CenterlineId"])
    name = dict(zip(q[1], q[0]))
    to = pyproj.Transformer.from_crs(crs, 4326, always_xy=True)
    out = []
    for gid, w in zip(f[0], geom):
        if w is None:
            continue
        for part in shapely.get_parts(shapely.force_2d(shapely.from_wkb(w))):
            lon, lat = to.transform(*np.array(part.coords).T)
            out.append((name.get(gid, "?"), np.column_stack([(lon - LON0) * KX, (lat - LAT0) * KY])))
    return out


class Nearest:
    """The nearest of a set of points: distances and indices, one per query point."""

    def __init__(self, xy):
        import shapely
        self.sh, self.xy = shapely, xy
        self.tree = shapely.STRtree(shapely.points(xy))

    def query(self, q):
        (a, b), d = self.tree.query_nearest(self.sh.points(q), return_distance=True, all_matches=False)
        o = np.argsort(a)
        return d[o], b[o]


def heading(p):
    """The unit direction at each point of a line."""
    d = np.gradient(p[:, :2], axis=0)
    return d / np.maximum(np.hypot(*d.T), 1e-9)[:, None]


class Along:
    """The routes of a division: the depth and colour of the nearest one that runs a track's own way. A line passing
    over or under is nearer there, and is not it."""

    def __init__(self, lines, colors):
        self.pts, self.way = np.vstack(lines), np.vstack([heading(p) for p in lines])
        self.col = [c for p, c in zip(lines, colors) for _ in p]
        self.near = Nearest(self.pts[:, :2])

    def of(self, q):
        """(known, z, index) per point of q: known where such a route is within ON_ROUTE."""
        near, w = self.near, heading(q)
        a, b = near.tree.query(near.sh.points(q), predicate="dwithin", distance=ON_ROUTE)
        ok = np.abs(w[a, 0] * self.way[b, 1] - w[a, 1] * self.way[b, 0]) < ACROSS
        a, b = a[ok], b[ok]
        d = np.hypot(*(q[a] - self.pts[b, :2]).T)
        i = near.query(q)[1]
        known = np.zeros(len(q), bool)
        order = np.argsort(-d)  # the nearest is written last
        i[a[order]], known[a] = b[order], True
        return known, self.pts[i, 2], i


def beside(line, stops, division):
    """The parts of a route's line that belong to a division: between two of the route's stops, those of either's
    (stops: x, y, division). The N is no IND line where its viaduct passes over the IND's tunnel."""
    at = sorted((int(d.argmin()), v) for x, y, v in stops for d in [np.hypot(*(line[:, :2] - [x, y]).T)] if d.min() < STOP)
    if not at:
        return [line]
    i, own = np.array([k for k, _ in at]), np.array([v == division for _, v in at])
    n = np.arange(len(line))
    keep = own[np.clip(np.searchsorted(i, n, "right") - 1, 0, None)] | own[np.clip(np.searchsorted(i, n), None, len(i) - 1)]
    cut = np.flatnonzero(np.diff(keep.astype(int))) + 1
    return [p for p, k in zip(np.split(line, cut), np.split(keep, cut)) if k[0] and len(p) > 1]


def sample(p, step=STEP):
    seg = np.hypot(*np.diff(p, axis=0).T)
    cum = np.concatenate([[0], np.cumsum(seg)])
    if cum[-1] < 1:
        return None, None
    # keep the source's own vertices, so curves stay as surveyed
    s = np.unique(np.concatenate([cum, np.linspace(0, cum[-1], max(2, int(cum[-1] // step) + 1))]).round(2))
    return s, np.column_stack([np.interp(s, cum, p[:, 0]), np.interp(s, cum, p[:, 1])])


def simplify(p, tol=TOL):
    keep = np.zeros(len(p), bool)
    keep[[0, -1]] = True
    stack = [(0, len(p) - 1)]
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        ab = p[b] - p[a]
        t = np.clip(((p[a + 1:b] - p[a]) @ ab) / max(ab @ ab, 1e-9), 0, 1)
        d = np.linalg.norm(p[a + 1:b] - p[a] - t[:, None] * ab, axis=1)
        i = int(d.argmax())
        if d[i] > tol:
            keep[a + 1 + i] = True
            stack += [(a, a + 1 + i), (a + 1 + i, b)]
    return p[keep]


def grade(s, z, known, g):
    """Heights where they are known, straight between, then no steeper than g either way (the mean of the two envelopes)."""
    z = np.interp(s, s[known], z[known])
    hi, lo = z.copy(), z.copy()
    for order in (range(1, len(s)), range(len(s) - 2, -1, -1)):
        d = -1 if order.start and order.step == 1 else 1
        for i in order:
            r = g * abs(s[i] - s[i + d])
            hi[i] = max(hi[i], hi[i + d] - r)
            lo[i] = min(lo[i], lo[i + d] + r)
    return (hi + lo) / 2


def crossings(done):
    """[(track, point, track, point, angle's sine, height of the first over the second)] where tracks that carry a route
    cross below ground. Points index done's own; the crossing is just after them."""
    import shapely
    runs = [k for k, (_, _, _, c) in enumerate(done) if c]
    own = np.concatenate([[(k, i) for i in range(len(done[k][1]) - 1)] for k in runs])
    a, b = (np.concatenate([done[k][1][o:len(done[k][1]) - 1 + o] for k in runs]) for o in (0, 1))
    seg = shapely.linestrings(np.stack([a, b], axis=1))
    m, n = shapely.STRtree(seg).query(seg, predicate="intersects")
    keep = own[m, 0] < own[n, 0]
    out = []
    for m, n in zip(m[keep], n[keep]):
        r, s = b[m] - a[m], b[n] - a[n]
        x = r[0] * s[1] - r[1] * s[0]
        sin = abs(x) / max(math.hypot(*r) * math.hypot(*s), 1e-9)
        if sin < ACROSS:
            continue
        o = a[n] - a[m]
        t, u = (o[0] * s[1] - o[1] * s[0]) / x, (o[0] * r[1] - o[1] * r[0]) / x
        (j, i), (k, l) = own[m], own[n]
        za, zb = (done[j][2][i] * (1 - t) + done[j][2][i + 1] * t), (done[k][2][l] * (1 - u) + done[k][2][l + 1] * u)
        if max(za, zb) < -8:
            out.append((int(j), int(i), int(k), int(l), sin, za - zb))
    return out


def apart(done, stops, lines=()):
    """Where two lines cross closer than CLEAR, the upper is raised and the lower lowered to make it, on a ramp along
    each track and those it joins. A stop's own tracks stay where its depth puts them (stops: points; lines: the
    division and colour of each), so the other line moves the whole way there. Which is upper is what their depths
    already say; at the same depth the one built later is under (IRT, then BMT, then IND). All of it estimated."""
    start = np.concatenate([[0], np.cumsum([len(q) for _, q, _, _ in done])])
    xy, z = np.vstack([q for _, q, _, _ in done]), np.concatenate([z for _, _, z, _ in done]).astype(float)
    links = defaultdict(list)
    for k, (_, q, _, _) in enumerate(done):
        for i, d in enumerate(np.hypot(*np.diff(q, axis=0).T)):
            m = int(start[k]) + i
            links[m].append((m + 1, d)), links[m + 1].append((m, d))
    ends = np.concatenate([[start[k], start[k + 1] - 1] for k in range(len(done))]).astype(int)
    near = Nearest(xy)
    a, b = near.tree.query(near.sh.points(xy[ends]), predicate="dwithin", distance=5)  # a track ends where it joins another
    for m, n in zip(ends[a], b):
        if m != n and abs(z[m] - z[n]) < 3:
            links[int(m)].append((int(n), 0.0)), links[int(n)].append((int(m), 0.0))
    owner = np.repeat(np.arange(len(done)), np.diff(start))
    fixed = np.zeros(len(xy), bool)
    for p, ln in zip(stops, lines):
        for m in near.tree.query(near.sh.points(p), predicate="dwithin", distance=STOP):
            fixed[m] |= (done[owner[m]][0].split("-")[0], done[owner[m]][3]) == ln
    def spread(m, far):
        """{point: feet along the tracks from m}, as far as far."""
        got, heap = {}, [(0.0, m)]
        while heap:
            d, n = heapq.heappop(heap)
            if n in got:
                continue
            got[n] = d
            for o, w in links[n]:
                if d + w <= far and o not in got:
                    heapq.heappush(heap, (d + w, o))
        return got
    age = {"IRT": 0, "BMT": 1, "IND": 2}
    sites = crossings(done)
    over = []  # one answer for all the tracks of two lines that cross at one place
    for j, i, k, l, _, dz in sites:
        gap = [(d if (done[a][3], done[a][0].split("-")[:2]) == (done[j][3], done[j][0].split("-")[:2]) else -d)
               for a, m, b, n, _, d in sites if {tuple(done[a][0].split("-")[:2]), tuple(done[b][0].split("-")[:2])} == {tuple(done[j][0].split("-")[:2]), tuple(done[k][0].split("-")[:2])}
               and math.hypot(*(done[a][1][m] - done[j][1][i])) < 500]
        mean = sum(gap) / len(gap)
        ja, ka = done[j][0].split("-"), done[k][0].split("-")
        over.append(mean > 0 if abs(mean) > 1 else (age[ja[0]], ja[1]) < (age[ka[0]], ka[1]))
    room = {}
    for _ in range(4):
        up, down = np.zeros(len(z)), np.zeros(len(z))
        for (j, i, k, l, _, _), first in zip(sites, over):
            hi, lo = int(start[j] + i), int(start[k] + l)
            if not first:
                hi, lo = lo, hi
            want = CLEAR - min(z[hi], z[hi + 1]) + max(z[lo], z[lo + 1])
            if want <= 0.05:
                continue
            for m in (hi, lo):
                if m not in room:
                    got = spread(m, 2 * CLEAR / RAMP)
                    room[m] = got, min((d for n, d in got.items() if fixed[n]), default=math.inf) * RAMP
            joined = room[hi][0].get(lo, math.inf) * RAMP  # two tracks of one junction part no faster than its ramps
            want = min(want, joined)
            rise = min(max(want / 2, want - room[lo][1]), room[hi][1])
            for m, h, by in ((hi, rise, up), (lo, min(want - rise, room[lo][1]), down)):
                for n, d in room[m][0].items():
                    by[n] = max(by[n], h - RAMP * max(d - STEP, 0))
        z += up - down
    return [(t, q, z[start[k]:start[k + 1]], c) for k, (t, q, _, c) in enumerate(done)]


def main(gdb, system=os.path.join(DATA, "system.json"), out=os.path.join(DATA, "tracks.json")):
    S = json.load(open(system))
    pts, col = defaultdict(list), defaultdict(list)
    for r in S["routes"]:
        for ln in r["lines"]:
            a = np.array(ln, float)
            seg = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(a[:, :2], axis=0).T))])
            s = np.linspace(0, seg[-1], max(2, int(seg[-1] // 30)))
            dense = np.column_stack([np.interp(s, seg, a[:, k]) for k in range(3)])
            for d, ids in DIVISION.items():
                if r["id"] in ids:
                    parts = beside(dense, [(t["x"], t["y"], t["division"]) for t in S["stations"] if r["id"] in t["routes"] and r["id"] in DIVISION.get(t["division"], ())], d)  # the J keeps its own tracks into the IND's Jamaica Center
                    pts[d] += parts
                    col[d] += [r["color"]] * len(parts)
    tree = {d: Along(p, col[d]) for d, p in pts.items()}
    g, done, wait = CFG["max_grade"], [], []
    for tid, p in read(gdb):
        s, q = sample(p)
        if s is None:
            continue
        d = tid.split("-")[0]
        if d not in tree:
            continue
        known, zs, i = tree[d].of(q)
        cs = tree[d].col
        if known.mean() > 0.3:
            c = max(sorted({cs[k] for k in i[known]}), key=[cs[k] for k in i[known]].count)
            done.append((tid, q, grade(s, zs, known, g), c))
        else:
            wait.append((tid, s, q))
    # yards and connections: where they touch a line they share its depth, and they climb to the yard at the surface
    main_t = Nearest(np.vstack([q for _, q, _, _ in done]))
    main_z = np.concatenate([z for _, _, z, _ in done])
    for tid, s, q in wait:
        dist, i = main_t.query(q)
        near = dist < 25
        z = np.where(near, main_z[i], 0.0)
        far = dist > 25 + np.abs(main_z[i]) / g  # by here it can have reached the surface
        known = near | far
        if not known.any():
            z, known = np.where(dist < 400, main_z[i], 0.0), np.ones(len(s), bool)
        done.append((tid, q, grade(s, z, known, g), None))
    color = {r["id"]: r["color"] for r in S["routes"]}
    stops = [((s["x"], s["y"]), (s["division"], color[r])) for s in S["stations"] for r in {color[r]: r for r in s["routes"] if r in color}.values()]
    done = apart(done, np.array([p for p, _ in stops]), [ln for _, ln in stops])
    low = defaultdict(list)
    for j, i, k, _, _, dz in crossings(done):
        if abs(dz) < CLEAR - 1:
            low[" x ".join("-".join(done[a][0].split("-")[:2]) for a in (j, k))].append((round(abs(dz), 1), *done[j][1][i].round().tolist()))
    print("still under a tunnel's height apart, where a station or a junction holds both lines (ft apart, x, y):", *(f"\n  {k}: {len(v)}, {min(v)}" for k, v in low.items()))
    rows = []
    for tid, q, z, c in done:
        p = simplify(np.column_stack([q, z]))
        rows.append({"id": tid, **({"color": c} if c else {}), "pts": [[round(x), round(y), round(h, 1)] for x, y, h in p.tolist()]})
    miles = sum(np.hypot(*np.diff(q, axis=0).T).sum() for _, q, _, _ in done) / 5280
    json.dump({"source": "mta-track-lrs", "tracks": rows}, open(out, "w"), separators=(",", ":"))
    print(f"{len(rows)} tracks, {miles:.0f} miles, {sum(len(r['pts']) for r in rows)} points, {os.path.getsize(out)} bytes; {sum('color' in r for r in rows)} carry a route")


if __name__ == "__main__":
    main(*sys.argv[1:])
