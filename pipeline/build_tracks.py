"""Every subway track in the city, where it really runs: web/public/data/tracks.json.

    pip install pyogrio
    python3 pipeline/build_tracks.py <Subways_Track_LRS.gdb> [system.json] [tracks.json]

The alignment is sourced: the MTA's own track centrelines (data.ny.gov dyuj-5if7, 1,923 tracks, main line and yards).
The dataset has no heights, so depth is estimated: each point takes the depth of the nearest route of its division
(system.json: station depths, interpolated between stops), eased to a buildable grade along the track. A track no route
runs on (yards, connections) starts from the tracks it touches and climbs to the surface.
"""
import json, math, os, sys
from collections import defaultdict

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "web", "public", "data")
CFG = json.load(open(os.path.join(HERE, "depth_overrides.json")))
LAT0, LON0 = 40.7100, -74.0080  # same frame as build_system.py
KY = 364_000.0
KX = KY * math.cos(math.radians(LAT0))
STEP, ON_ROUTE, TOL = 40.0, 130.0, 1.0  # ft: sampling; how near a route a track must lie to take its depth and colour; simplification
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
                    pts[d].append(dense)
                    col[d] += [r["color"]] * len(dense)
    tree = {d: (Nearest(np.vstack(p)[:, :2]), np.vstack(p)[:, 2], col[d]) for d, p in pts.items()}
    g, done, wait = CFG["max_grade"], [], []
    for tid, p in read(gdb):
        s, q = sample(p)
        if s is None:
            continue
        d = tid.split("-")[0]
        if d not in tree:
            continue
        t, zs, cs = tree[d]
        dist, i = t.query(q)
        known = dist < ON_ROUTE
        if known.mean() > 0.3:
            c = max(set(cs[k] for k in i[known]), key=[cs[k] for k in i[known]].count)
            done.append((tid, q, grade(s, zs[i], known, g), c))
        else:
            wait.append((tid, s, q, zs[i], known))
    # yards and connections: where they touch a line they share its depth, and they climb to the yard at the surface
    main_t = Nearest(np.vstack([q for _, q, _, _ in done]))
    main_z = np.concatenate([z for _, _, z, _ in done])
    for tid, s, q, _, _ in wait:
        dist, i = main_t.query(q)
        near = dist < 25
        z = np.where(near, main_z[i], 0.0)
        far = dist > 25 + np.abs(main_z[i]) / g  # by here it can have reached the surface
        known = near | far
        if not known.any():
            z, known = np.where(dist < 400, main_z[i], 0.0), np.ones(len(s), bool)
        done.append((tid, q, grade(s, z, known, g), None))
    rows = []
    for tid, q, z, c in done:
        p = simplify(np.column_stack([q, z]))
        rows.append({"id": tid, **({"color": c} if c else {}), "pts": [[round(x), round(y), round(h, 1)] for x, y, h in p.tolist()]})
    miles = sum(np.hypot(*np.diff(q, axis=0).T).sum() for _, q, _, _ in done) / 5280
    json.dump({"source": "mta-track-lrs", "tracks": rows}, open(out, "w"), separators=(",", ":"))
    print(f"{len(rows)} tracks, {miles:.0f} miles, {sum(len(r['pts']) for r in rows)} points, {os.path.getsize(out)} bytes; {sum('color' in r for r in rows)} carry a route")


if __name__ == "__main__":
    main(*sys.argv[1:])
