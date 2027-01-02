"""A complex drawn from what is known of its inside: its real halls and stairs, not a template's.

    python3 pipeline/interior.py 602          what it draws, without writing

library/interiors/<open complex id>.json turns this on for a complex, and holds what was read from a published plan
(halls, stairs, gates, in the plan's own coordinates and how the plan lies on the city). What it leaves out comes from
OpenStreetMap's stairs (open/interiors.json), the MTA's entrances and its elevator records:

    levels      the hall below the street, and each platform below the hall, by the rises of the elevators between them
    platforms   template.draft, on their true curve
    flights     each stair where it is mapped, as long as its rise makes it, along the platform it lands on
    halls       one floor round the stairs' tops and the street stairs' feet: how far it reaches is estimated

All of it is worked out in the city's frame, then told to each station of the complex in its own. The halls and the
street stairs are `shared` (drawn once, by the station that is open); what lies in another station is its `mate`'s: walked
from here, drawn there.
"""
import itertools, json, math, os, re, statistics, sys
import bend, fare, library, read, rules, template

HERE = os.path.dirname(os.path.abspath(__file__))
W = template.STAIR_W        # ft: a stair whose width no source gives
ROUND = 10.0                # ft of floor kept round a stair in a hall
CLUSTER = 160.0             # ft: stairs further apart than this along a platform rise to different halls
FILL = 18.0                 # ft: a notch in a hall narrower than twice this is floor
CROSS = 20.0                # ft: a passage between two parts of a hall
LANDING = 5.0               # ft of floor between two street stairs
GAP = 1.0                   # ft between two stairs side by side
CEIL = 9.0
AT_DOOR = 40.0              # ft: a stair that ends this near an MTA entrance is that entrance
MACHINE = 60.0              # ft: an escalator recorded this near an entrance is its way down
GATE = 16.0                 # ft from a street stair's foot to its turnstiles
SHAFT = 4.0                 # ft from an elevator's middle to a stair


def file(open_id):
    path = os.path.join(library.ROOT, "interiors", f"{open_id}.json")
    return json.load(open(path)) if os.path.exists(path) else None


def sheet(s):
    """A plan sheet's own coordinates (px, down the page) to the city's: one point known in both, the way its x runs, its scale."""
    (px, py), (x, y), a, k = s["px"], s["xy"], math.radians(s["x_bearing"]), s["ft_per_px"]
    dx, dy = (math.sin(a), math.cos(a)), (-math.cos(a), math.sin(a))  # along the page, and up it
    return lambda p: (x + k * ((p[0] - px) * dx[0] - (p[1] - py) * dy[0]), y + k * ((p[0] - px) * dx[1] - (p[1] - py) * dy[1]))


def unit(a, b):
    d = math.dist(a, b) or 1
    return (b[0] - a[0]) / d, (b[1] - a[1]) / d


def along(p, d, s):
    return p[0] + d[0] * s, p[1] + d[1] * s


def strip(a, b, w):
    """A box of width w from a to b."""
    from shapely.geometry import LineString
    return LineString([a, b]).buffer(w / 2, cap_style=2)


def levels(cx, stops, flights, system):
    """({stop: z}, hall z, {stop: how it is known}). The MTA files a machine under any station of the complex: the lines its own words name say whose it is."""
    rises = lambda want, sid=None: [e["rise_ft"] for e in cx["equipment"] if e.get("rise_ft") and set(rules.landings(e)) == want
                                    and (sid is None or set(rules.named_routes(re.split(r" for ", e.get("serving", ""))[0])) & set(stops[sid]["routes"]))]
    hall = -statistics.median(rises({"street", "mezzanine_1"}))
    out, why = {}, {}
    for sid, s in stops.items():
        got, runs = rises({"mezzanine_1", "platform"}, sid), [math.dist(f["low"], f["high"]) for f in flights if f["down"] == sid and f["up"] == "hall"]
        if got:
            out[sid], why[sid] = hall - statistics.median(got), "MTA elevator rises"
        elif runs:  # a stair's length on the map gives its rise, at 7 in up for 11 in along
            out[sid], why[sid] = hall - statistics.median(runs) * 7 / 11, "the length of its mapped stairs"
        else:
            out[sid], why[sid] = system[sid]["z"], "an estimate"
    return {k: round(z, 2) for k, z in out.items()}, round(hall, 2), why


def mapped(cx, stations, shares, faces):
    """The flights OpenStreetMap maps: [{id, low, high, down, up}]; `down` and `up` are a stop, "hall" or "street"."""
    of = {p["osm_id"]: sid for sid, (outs, _) in shares.items() for p in outs}
    out = []
    for f in json.load(open(os.path.join(template.OPEN, "interiors.json")))["complexes"].get(str(cx["id"]), []):
        if f["kind"] == "walk" or len(f.get("levels", [])) < 2:
            continue
        a, b = f["pts"][0], f["pts"][-1]  # mappers draw a stair upwards
        on, door = sorted({of[p] for p in f.get("platforms", []) if p in of}, key=lambda s: stations[s]["z"]), None
        if f["levels"][-1] >= 0:
            near = lambda p: min(((math.dist(p, e["xy"]), i) for i, e in faces), default=(9e9, None))
            (da, ia), (db, ib) = near(a), near(b)
            if min(da, db) < AT_DOOR:
                a, b, door = (b, a, ia) if da < db else (a, b, ib)
            down, up = "hall", "street"
        elif not on:
            continue
        else:
            down, up = on[0], on[1] if len(on) > 1 else "hall"
        out.append({"id": f["osm_id"].split("/")[1], "kind": f["kind"], "low": a, "high": b, "pts": f["pts"], "down": down, "up": up, "w": f.get("width_ft") or W, "door": door, "src": ["osmin", "est"]})
    return out


def run_of(rise, kind, lib):
    """How long a flight is for its rise (the builder's own steps, web/src/station/stairs.js)."""
    if kind == "escalator":
        return math.ceil(rise * template.INCLINE + template.ESC_FLAT)
    rule = library.v(lib, "circulation", "stair.rule_1920")
    n = max(1, round(rise / (rule["riser_in"] / 12)))
    return math.ceil(n * rule["tread_in"] / 12 + (math.ceil(n / library.v(lib, "circulation", "stair.risers_per_run_max")) - 1) * library.v(lib, "circulation", "stair.landing_min") + 0.49)


class Complex:
    def __init__(self, c, system, drawn=True):
        self.id, self.lib, self.lint = str(c["id"]), library.load(), []
        self.cx = json.load(open(os.path.join(template.OPEN, "complexes", f"{self.id}.json")))
        self.stations = {s["id"]: s for s in system["stations"]}
        self.stops = {s: self.stations[s] for s in c["stops"] if s in self.stations}
        self.hub, self.name = template.hub_file(self.id)
        self.plan = file(self.id)
        self.shares = template.share(self.cx, self.stations)
        plats = [p for outs, _ in self.shares.values() for q in outs for p in q["pts"]]
        # an entrance far from every platform is another station's, misfiled
        self.doors = [(i, e) for i, e in enumerate(e for e in self.cx["entrances"] if e.get("xy") and e["type"] in template.ENTRY) if min(math.dist(e["xy"], p) for p in plats) < 2 * template.FAR]
        self.drawn = []
        if (self.plan or {}).get("halls"):
            self.read()
        else:
            self.flights = mapped(self.cx, self.stations, self.shares, self.doors)
            self.moving()
            self.z, self.hall_z, self.why = levels(self.cx, self.stops, self.flights, self.stations)
        if not drawn:
            return
        self.platforms()
        self.added()
        self.street_flights()
        self.street = []
        self.flights = [g for f in sorted(self.flights, key=lambda f: -math.dist(f["low"], f["high"]) if "low" in f else 0) for g in self.settle(f)]
        self.flights = [g for f in self.flights for g in self.abreast(f)]
        self.machines = self.elevators()
        self.halls = self.floors()
        self.gates = self.turnstiles()

    def read(self):
        """The plan's levels, halls and flights, laid on the city."""
        from shapely.geometry import Polygon
        p, to = self.plan, {k: sheet(s) for k, s in self.plan["sheets"].items()}
        self.z, self.why = {s: l["z"] for s, l in p["levels"].items()}, {s: l["why"] for s, l in p["levels"].items()}
        corners = lambda r: [(r[i], r[j]) for i, j in ((0, 1), (2, 1), (2, 3), (0, 3))]  # a hall is a `ring`, or a `box`: [x0, y0, x1, y1]
        self.drawn = [{**h, "ring": Polygon([to[h["sheet"]](c) for c in h.get("ring") or corners(h["box"])]), "ceil": h.get("ceil", CEIL), "src": ["plan"]} for h in p["halls"]]
        self.hall_z = self.drawn[0]["z"]
        self.flights = []
        for f in p["flights"]:
            pts = {k: to[f["sheet"]](f[k]) for k in ("at", "toward", "low", "high") if k in f}
            self.flights.append({"door": None, "src": ["plan"], **f, **pts})
        self.flights = [{**f, "door": next(i for i, e in self.doors if i == f["door"])} if f["door"] is not None else f for f in self.flights]
        self.rows = [{**g, **{k: [to[g["sheet"]](p) for p in g[k]] for k in ("line", "ends") if k in g}} for g in p["gates"]]
        self.moved = {c: {**m, **({"at": to[m["sheet"]](m["at"])} if "sheet" in m else {})} for c, m in p.get("machines", {}).items()}

    def platforms(self):
        """Every stop's platforms, tracks and boxes, nearest the street first, each box under what lies above it."""
        from shapely.geometry import Polygon
        self.lays, self.frames, self.plats = {}, {}, []
        near = Polygon([p for outs, _ in self.shares.values() for q in outs for p in q["pts"]]).convex_hull.buffer(100)
        above = [(h["ring"], h["z"] - 1.5, h["z"] + h["ceil"]) for h in self.drawn] or [(near, self.hall_z - 1.5, 0)]
        for sid in sorted(self.stops, key=lambda s: -self.z[s]):
            lid = self.hub if len(self.stops) == 1 else f"{self.hub}-{re.sub('[^a-z0-9]+', '-', ''.join(self.stops[sid]['routes']).lower())}"
            hub = {"id": self.hub, "name": self.name} if len(self.stops) > 1 else None
            lay = template.draft(self.id, lid, sid, hub, None, above, inside=self.z)
            if hub:
                lay["view"]["short"] = f"{lay['name']} {' '.join(self.stops[sid]['routes'])}"
            here, back = template.frame((self.stops[sid]["x"], self.stops[sid]["y"]), lay["bearing_deg"]), template.unframe((self.stops[sid]["x"], self.stops[sid]["y"]), lay["bearing_deg"])
            sp = lay.get("bend")
            to_uv = (lambda sp, f: lambda p: bend.unbend(sp, *f(*p)) if sp else f(*p))(sp, here)
            to_xy = (lambda sp, f: lambda u, v: f(*bend.bent(sp, u, v)) if sp else f(u, v))(sp, back)
            self.lays[sid], self.frames[sid] = lay, (to_uv, to_xy)
            above = above + [(Polygon(bend.outline(s["rect"], to_xy)), s["floor"] - 1.5, s["ceil"] + 1) for s in lay["shells"]]
            for r in lay["rooms"]:
                if r["kind"] == "platform":
                    self.plats.append({"sid": sid, "room": r, "ring": Polygon(bend.outline(r["rect"], to_xy)), "taken": []})

    def added(self):
        """What a plan shows and the map leaves out: its stairs and elevators, given in a stop's own frame (`along`)."""
        if self.drawn or not self.plan:
            return
        for f in self.plan.get("flights", []):
            low, high = (self.frames[f["along"]][1](*f[k]) for k in ("low", "high"))
            self.flights.append({"id": f["id"], "kind": f["kind"], "low": low, "high": high, "pts": [low, high], "down": f["along"], "up": "hall", "w": f["w"], "door": None, "src": ["plan2"]})
        for m in self.plan.get("machines", {}).values():
            if "along" in m:
                m["at"] = self.frames[m["along"]][1](*m["at"])

    def street_flights(self):
        """An entrance no mapped stair reaches gets one down towards the nearest stair inside, an escalator where the MTA records one there."""
        from shapely.geometry import Point
        from shapely.ops import nearest_points
        got, heads = {f["door"] for f in self.flights if f["door"] is not None}, [f["high"] for f in self.flights if f["up"] == "hall" and "high" in f]
        got |= {int(i) for i in (self.plan or {}).get("elsewhere", {})} | {i for h in (self.plan or {}).get("halls", []) for i in h.get("doors", [])}
        doorsteps = [h for h in self.drawn if h.get("street")]
        moving = [e["xy"] for e in self.cx["equipment"] if e["kind"] == "escalator" and e.get("street_access") is not False and "platform" not in (e.get("serving") or "").split(" to ")[0]]
        for i, e in self.doors:
            if i in got or not heads and not doorsteps:
                continue
            kind = "escalator" if any(math.dist(e["xy"], m) < MACHINE for m in moving) else "stair"
            hall = min(doorsteps, key=lambda h: h["ring"].distance(Point(e["xy"])), default={"id": "hall"})
            to = min(heads, key=lambda h: math.dist(h, e["xy"])) if not doorsteps else nearest_points(hall["ring"], Point(e["xy"]))[0].coords[0]
            if math.dist(to, e["xy"]) < 1:
                to = hall["ring"].centroid.coords[0]
            self.flights.append({"id": f"e{i}", "kind": kind, "low": to, "high": e["xy"], "pts": [to, e["xy"]], "down": hall["id"], "up": "street", "w": W if kind == "stair" else 8.0, "door": i, "src": ["ent", "est"]})

    def moving(self):
        """The mapped stairs that are escalators by the MTA's records: the nearest one between the same floors, as many
        abreast as are recorded at one spot."""
        spots = []
        for e in rules.machines(self.cx).values():
            for e in (e for e in e if e["kind"] == "escalator" and e.get("xy")):
                on = next((s for s, x in self.stops.items() if "platform" in rules.landings(e) and set(rules.named_routes(e.get("serving", ""))) & set(x["routes"])), None)
                ends = ("hall", "street") if "street" in rules.landings(e) else (on, "hall")
                near = next((s for s in spots if s[0] == ends and math.dist(s[1], e["xy"]) < CLUSTER), None)
                near[2].append(e["code"]) if near else spots.append((ends, e["xy"], [e["code"]]))
        for ends, at, codes in spots:
            f = min((f for f in self.flights if (f["down"], f["up"]) == ends and "codes" not in f), key=lambda f: min(math.dist(at, p) for p in f["pts"]), default=None)
            if f:
                f.update(kind="escalator", codes=codes, src=["ene", *f["src"]])
            else:
                self.lint.append(f"escalators {', '.join(codes)}: no flight between their floors is mapped; not drawn")

    def abreast(self, f):
        """A flight, or the escalators it stands for side by side."""
        codes = f.get("codes") or ([f["id"]] if f.get("kind") == "escalator" and str(f["id"]).startswith("ES") else [])
        if not codes:
            return [f]
        d, n = unit(f["low"], f["high"]), len(codes)
        side = lambda p, k: along(p, (-d[1], d[0]), (k - (n - 1) / 2) * (f["w"] + 1))
        return [{**f, "id": f["id"] if n == 1 else f"{f['id']}-{k}", "code": c, "low": side(f["low"], k), "high": side(f["high"], k)} for k, c in enumerate(codes)]

    def height(self, where):
        return 0.0 if where == "street" else self.z[where] if where in self.z else next((h["z"] for h in self.drawn if h["id"] == where), self.hall_z)

    def place(self, f, run):
        """A flight read from a plan: where it is drawn there. One in the middle of a platform is kept square to it, clear of the others."""
        from shapely.geometry import Point
        if "at" not in f:
            d = unit(f["low"], f["high"])
            ends = {"high": along(f["low"], d, run)} if f["fix"] == "low" else {"low": along(f["high"], d, -run)}
            return [{**f, **ends, "sid": next((s for s in (f["down"], f["up"]) if s in self.stops), None)}]
        sid = f["down"] if f["down"] in self.stops else f["up"]
        plat = min((p for p in self.plats if p["sid"] == sid), key=lambda p: p["ring"].distance(Point(f["at"])))
        (to_uv, to_xy), (a, b, c, e) = self.frames[sid], plat["room"]["rect"]
        (u, v), w, mid = to_uv(f["at"]), f["w"], (a + c) / 2
        up = 1 if to_uv(f["toward"])[1] > v else -1 if "toward" in f else 1
        tries = []
        for uu, s in itertools.product([mid] + [mid + k * (c - a - w - 5) / 2 for k in (1, -1)], range(-60, 61, 2)):
            r = [uu - w / 2, v + s - run / 2, uu + w / 2, v + s + run / 2]
            if r[1] >= b and r[3] <= e and not any(r[0] < t[2] + GAP and t[0] - GAP < r[2] and r[1] < t[3] + LANDING and t[1] - LANDING < r[3] for t in plat["taken"]):
                tries.append((abs(s) + 3 * abs(uu - mid), uu, v + s, r))
        if not tries:
            self.lint.append(f"stair {f['id']}: no room on its platform where the plan has it; not drawn")
            return []
        _, uu, vv, r = min(tries)
        plat["taken"].append(r)
        return [{**f, "low": to_xy(uu, vv - up * run / 2), "high": to_xy(uu, vv + up * run / 2), "sid": sid}]

    def settle(self, f):
        """The flight as drawn (and the passage it needs): its top where it is mapped, as long as its rise makes it."""
        z0, z1 = self.height(f["down"]), self.height(f["up"])
        run = run_of(z1 - z0, f["kind"], self.lib)
        f = {**f, "z0": z0, "z1": z1}
        if "sheet" in f:
            return self.place(f, run)
        if f["up"] == "street":
            d = unit(f["high"], f["low"])
            for back in range(0, 40, 2):  # two that come down foot to foot leave a landing between them
                a, b = along(f["high"], d, run - back), along(f["high"], d, -back)
                if not any(strip(a, b, f["w"]).distance(g) < LANDING for g in self.street):
                    break
            self.street.append(strip(a, b, f["w"]))
            return [{**f, "low": a, "high": b}]
        top, foot = f["pts"][-1], f["pts"][0]
        way = None
        if f["up"] != "hall":  # platform to platform: up along the lower one, then over its track to the upper
            top, way = f["pts"][1] if len(f["pts"]) > 2 else top, f["pts"][-1]
        from shapely.geometry import Point
        plat = min((p for p in self.plats if p["sid"] == f["down"]), key=lambda p: p["ring"].distance(Point(top)) + p["ring"].distance(Point(foot)))
        to_uv, to_xy = self.frames[plat["sid"]]
        (u, v), (_, v_foot), (a, b, c, e) = to_uv(top), to_uv(foot), plat["room"]["rect"]
        w = min(f["w"], c - a - 4)
        first = 1 if v_foot > v else -1
        clash = lambda r: any(r[0] < t[2] + GAP and t[0] - GAP < r[2] and r[1] < t[3] + GAP and t[1] - GAP < r[3] for t in plat["taken"])
        tries = []
        mid = (a + c) / 2
        spots = [mid] + ([mid - w / 2 - GAP, mid + w / 2 + GAP] if c - a > 2 * w + 8 else [])
        for shift, sg, dd, uu in itertools.product(range(0, 200, 4), (1, -1), (first, -first), spots):
            v0 = v + sg * shift
            rect = [uu - w / 2, min(v0, v0 + dd * run), uu + w / 2, max(v0, v0 + dd * run)]
            if rect[1] >= b and rect[3] <= e and not clash(rect):
                tries.append((shift + 60 * (dd != first) + abs(uu - u) / 2, v0, dd, uu, rect))
        if not tries:
            self.lint.append(f"stair {f['id']}: no room on its platform for a rise of {z1 - z0:.0f} ft; not drawn")
            return []
        _, v0, dd, uu, rect = min(tries)
        plat["taken"].append(rect)
        out = [{**f, "w": w, "low": to_xy(uu, v0 + dd * run), "high": to_xy(uu, v0), "sid": plat["sid"]}]
        if way:
            from shapely.ops import unary_union
            goal = min((p for p in self.plats if p["sid"] == f["up"]), key=lambda p: p["ring"].distance(Point(way)))
            head = to_xy(uu, v0 - dd * W)
            ring = unary_union([strip(to_xy(uu, v0), head, W + 2), strip(along(head, unit(way, head), W / 2), along(way, unit(head, way), 12), W)]).difference(goal["ring"])
            ring = max(getattr(ring, "geoms", [ring]), key=lambda g: g.area)
            out.append({"id": f"{f['id']}w", "ring": ring, "z": z1, "ceil": 8.0, "sid": plat["sid"], "passage": f"Passage to the {' '.join(self.stops[f['up']]['routes'])}"})
        return out

    def floors(self):
        """The halls: a floor round the head of every stair up from a platform, and the foot of every one from the street."""
        from shapely.geometry import Point, Polygon
        from shapely.ops import nearest_points, unary_union
        if self.drawn:
            return self.planned()
        if (self.plan or {}).get("floor"):
            return self.described()
        pads, groups = [], []
        for sid in self.stops:
            fs = sorted((f for f in self.flights if f.get("sid") == sid and f.get("up") == "hall"), key=lambda f: self.frames[sid][0](f["high"])[1])
            for f in fs:
                v = self.frames[sid][0](f["high"])[1]
                pad = strip(along(f["low"], unit(f["high"], f["low"]), 2), along(f["high"], unit(f["low"], f["high"]), ROUND + 4), f["w"] + 2 * ROUND)
                if groups and groups[-1][0] == sid and v - groups[-1][1] < CLUSTER:
                    groups[-1][1] = v
                    groups[-1][2].append(pad)
                else:
                    groups.append([sid, v, [pad]])
        for _, _, g in groups:  # neighbours along a platform share one floor
            pads.append(unary_union([a.union(b).convex_hull for a, b in zip(g, g[1:])] or g))
        for f in self.flights:
            if f.get("down") == "hall":
                pads.append(strip(f["low"], along(f["low"], unit(f["high"], f["low"]), 2 * ROUND), f["w"] + ROUND))
        pads += [Point(m["xy"]).buffer(ROUND, cap_style=3) for m in self.machines if self.hall_z in m["z"]]
        return [{"id": f"hall{k or ''}", "name": "Mezzanine" if not k else f"Mezzanine {k + 1}", "ring": g, "z": self.hall_z, "ceil": CEIL, "src": ["osmin", "est"]}
                for k, g in enumerate(self.joined(pads))]

    def laid(self, part):
        """A part of a hall described in one stop's own frame, on the city: a box, or a corridor of some width."""
        from shapely.geometry import LineString, Polygon
        _, to_xy = self.frames[part["along"]]
        g = LineString(part["line"]).buffer(part["w"] / 2, cap_style=2) if "line" in part else Polygon(bend.outline(part["rect"], lambda u, v: (u, v)))
        return Polygon([to_xy(*p) for p in g.segmentize(bend.STEP).exterior.coords])

    def described(self):
        """Halls as an article describes them, with floor round every stair and elevator that opens in them."""
        from shapely.geometry import Point
        from shapely.ops import unary_union
        halls = unary_union([self.laid(p) for p in self.plan["floor"]])
        pads = [strip(along(end, unit(end, other), math.dist(end, other) * (where == f["up"]) + 1), along(end, unit(other, end), LANDING), f["w"] + 2)
                for f in self.flights if "low" in f for end, other, where in ((f["low"], f["high"], f["down"]), (f["high"], f["low"], f["up"])) if where == "hall"]
        pads += [Point(m["xy"]).buffer(SHAFT + 3, cap_style=3) for m in self.machines if self.hall_z in m["z"]]
        for g in pads:
            if g.distance(halls) > LANDING:
                self.lint.append(f"a stair or elevator stands {g.distance(halls):.0f} ft from every hall described, near {self.near(g.centroid)}")
        parts = unary_union([halls, *pads])
        parts = sorted(getattr(parts, "geoms", [parts]), key=lambda g: -g.area)
        return [{"id": f"hall{k or ''}", "name": "Mezzanine" if not k else "Western mezzanine" if k == 1 else f"Mezzanine {k + 1}", "ring": type(g)(g.exterior).simplify(0.5), "z": self.hall_z, "ceil": CEIL, "src": ["plan", "osmin"]}
                for k, g in enumerate(parts)]

    def near(self, p):
        return "; ".join(f"{s} {u:.0f}, {v:.0f}" for s, (to_uv, _) in self.frames.items() for u, v in [to_uv((p.x, p.y))])

    def joined(self, pads):
        """Floors made one, the largest first, each a plain outline."""
        from shapely.geometry import Polygon
        from shapely.ops import nearest_points, unary_union
        parts = list(getattr(unary_union(pads), "geoms", None) or [unary_union(pads)])
        while len(parts) > 1:  # joined by the shortest passages, unless too far apart to be one hall
            a, b = min(itertools.combinations(parts, 2), key=lambda ab: ab[0].distance(ab[1]))
            if a.distance(b) > CLUSTER:
                break
            p, q = nearest_points(a, b)
            p, q = p.coords[0], q.coords[0]
            link = strip(along(p, unit(q, p), CROSS / 2), along(q, unit(p, q), CROSS / 2), CROSS)
            parts = [g for g in parts if g is not a and g is not b] + [unary_union([a, b, link])]
        fill = 0 if self.drawn else FILL
        return [Polygon(g.union(g.buffer(fill, join_style=2).buffer(-fill, join_style=2)).exterior).simplify(1 if fill == 0 else 4) for g in sorted(parts, key=lambda g: -g.area)]

    def planned(self):
        """The plan's halls, with floor under every flight's end, and the passages that reach the entrances it does not show."""
        from shapely.geometry import Point
        out = []
        for h in self.drawn:
            if "box" in h:  # as wide as it is given
                out.append(h)
                continue
            pads = [h["ring"]]
            for f in (f for f in self.flights if "low" in f):
                for end, other, where in ((f["low"], f["high"], f["down"]), (f["high"], f["low"], f["up"])):
                    if where == h["id"]:  # floor to step off onto, and either side of a stair that opens in it
                        pads.append(strip(along(end, unit(end, other), 1 if where == f["down"] else math.dist(end, other) + 2), along(end, unit(other, end), LANDING + 1), f["w"] + 2 * LANDING))
            pads += [Point(m["xy"]).buffer(SHAFT + 3, cap_style=3) for m in self.machines if h["z"] in m["z"] and h["ring"].distance(Point(m["xy"])) < CLUSTER]
            for k, g in enumerate(self.joined(pads)):
                for p in self.plats:  # a platform on the same level is its own floor
                    if abs(p["room"]["z"] - h["z"]) < 1:
                        g = max(getattr(g.difference(p["ring"]), "geoms", [g.difference(p["ring"])]), key=lambda x: x.area)
                if k:
                    self.lint.append(f"{h['id']}: a stair of it stands more than {CLUSTER:.0f} ft from the plan's floor")
                out.append({**h, "id": h["id"] + (str(k) if k else ""), "ring": g})
        return out

    def elevators(self):
        """The MTA's elevators: on the platform each one names, near where it is recorded and clear of the stairs."""
        out, moved = [], self.moved if self.drawn else (self.plan or {}).get("machines", {})
        for e in self.cx["equipment"]:
            lands = rules.landings(e)
            if e["kind"] != "elevator" or not {"platform", "street"} & set(lands):
                continue
            at, why = moved.get(e["code"], {}).get("at"), moved.get(e["code"], {}).get("why")
            if moved.get(e["code"], {}).get("skip") or not (at or e.get("xy")):
                continue
            if "floors" in moved.get(e["code"], {}):  # its landings, where a source names them
                on = moved[e["code"]]["floors"]
                out.append({"code": e["code"], "xy": at, "z": [self.height(f) for f in on], "sid": next((f for f in on if f in self.stops), None), "why": why})
                continue
            named = set(rules.named_routes(e.get("serving", "")))
            sid = next((s for s, x in self.stops.items() if "platform" in lands and named & set(x["routes"])), None)
            if sid:
                to_uv, to_xy = self.frames[sid]
                spots, want = [], to_uv(at or e["xy"])[1]
                for p in (p for p in self.plats if p["sid"] == sid):  # beside a stair, where there is a hall over it
                    a, b, c, d = p["room"]["rect"]
                    if at and a - 5 < to_uv(at)[0] < c + 5:  # where the plan has it, or as near as the stairs leave
                        for s in range(-40, 41, 2):
                            r = [(a + c) / 2 - SHAFT, want + s - SHAFT, (a + c) / 2 + SHAFT, want + s + SHAFT]
                            if not any(template.overlap(r, t) for t in p["taken"]):
                                spots.append((abs(s), want + s, (a + c) / 2, p, r))
                    for t, sg in itertools.product(p["taken"], (1, -1)):
                        vv = (t[3] if sg > 0 else t[1]) + sg * (SHAFT + 4)
                        r = [(a + c) / 2 - SHAFT, vv - SHAFT, (a + c) / 2 + SHAFT, vv + SHAFT]
                        if b < vv - 10 and vv + 10 < d and not any(template.overlap(r, t) for t in p["taken"]):
                            spots.append((abs(vv - want) + 1000 * len(p.get("lifts", [])), vv, (a + c) / 2, p, r))
                if not spots:
                    self.lint.append(f"{e['code']}: no clear place on its platform; not drawn")
                    continue
                _, vv, uu, p, r = min(spots, key=lambda x: x[0])
                p["taken"].append(r)
                p.setdefault("lifts", []).append(e["code"])
                out.append({"code": e["code"], "xy": to_xy(uu, vv), "z": [self.z[sid], self.hall_z], "sid": sid, "why": "on the platform its record names, near its recorded point"})
            elif at or min(math.dist(e["xy"], (s["x"], s["y"])) for s in self.stops.values()) < 1000:
                out.append({"code": e["code"], "xy": at or e["xy"], "z": [self.hall_z, 0], "sid": None, "why": why or "at its recorded point"})
            else:
                self.lint.append(f"{e['code']}: the MTA's point for it is at another station; not drawn")
        return out

    def street_level(self, sid):
        """The street over the whole complex: a box square to the station, whatever curve its platforms take."""
        from shapely.geometry import Polygon
        st, b = self.stops[sid], self.lays[sid]["bearing_deg"]
        here, back = template.frame((st["x"], st["y"]), b), template.unframe((st["x"], st["y"]), b)
        pts = [here(*p) for g in [h["ring"] for h in self.halls] + [p["ring"] for p in self.plats] for p in g.exterior.coords]
        r = [round(f(p[i] for p in pts) + s * 60) for f, i, s in ((min, 0, -1), (min, 1, -1), (max, 0, 1), (max, 1, 1))]
        if "bend" not in self.lays[sid]:
            return {"rect": r}
        return poly(Polygon([back(r[i], r[j]) for i, j in ((0, 1), (2, 1), (2, 3), (0, 3))]), self.frames[sid][0], True)

    def turnstiles(self):
        """A row of turnstiles before each cluster of street stairs: how many the MTA counts, where is estimated."""
        from shapely.geometry import LineString, Point
        if self.drawn:
            return self.planned_rows()
        n = sum(x.get("turnstile", 0) for x in self.cx["fare"]["by_station"].values())
        fam = {t["id"]: t.get("dims") for t in self.lib["typology"]["families"]["fare_control"]["types"]}
        pitch, gate = fam["turnstile"]["pitch"], fam["emergency_gate"]["w"]
        clusters = []
        for f in (f for f in self.flights if f.get("down") == "hall"):
            near = next((c for c in clusters if any(math.dist(f["low"], g["low"]) < 50 for g in c)), None)
            near.append(f) if near else clusters.append([f])
        if "floor" in (self.plan or {}):
            return self.described_rows(n, pitch, gate)
        out, hall = [], self.halls[0]
        heart = [f["high"] for f in self.flights if f.get("up") == "hall"]
        for k, c in enumerate(clusters):
            foot = tuple(sum(f["low"][i] for f in c) / len(c) for i in (0, 1))
            to = min(heart, key=lambda h: math.dist(h, foot))
            d = unit(foot, to)
            for far in range(int(GATE), 60, 4):
                m = along(foot, d, far)
                cut = LineString([along(m, (-d[1], d[0]), -90), along(m, (-d[1], d[0]), 90)]).intersection(hall["ring"].buffer(-1))
                cut = min(getattr(cut, "geoms", [cut]), key=lambda g: g.distance(LineString([m, foot])), default=None)
                if cut is not None and not cut.is_empty and not any(cut.buffer(4).intersects(strip(f["low"], f["high"], f["w"])) for f in self.flights if "low" in f):
                    break
            else:
                self.lint.append(f"no clear line for the turnstiles by the street stairs at {foot[0]:.0f}, {foot[1]:.0f}")
                continue
            want = max(2, round(n * len(c) / sum(map(len, clusters))))
            fits = max(1, min(want, int((cut.length - 2 - gate) / pitch)))
            w = fits * pitch + gate + 1
            s = min(max(cut.project(Point(m)) - w / 2, 0), max(0, cut.length - w))
            a, b = cut.interpolate(s).coords[0], cut.interpolate(s + w).coords[0]
            out.append({"hall": hall["id"], "line": [a, b], "devices": [["turnstile", fits], ["emergency_gate", 1]],
                        "why": f"The MTA counts {n} turnstiles in this complex; drawn {fits} here, before the street stairs (split and position estimated)"})
        return out

    def described_rows(self, n, pitch, gate):
        """The rows across a described hall: the line is the file's, the turnstiles the MTA's count shared by the street stairs behind each."""
        from shapely.geometry import LineString
        out, all_ = [], sum(g["stairs"] for g in self.plan["gates"])
        for g in self.plan["gates"]:
            line = LineString([self.frames[g["along"]][1](*p) for p in g["line"]])
            hall = max(self.halls, key=lambda h: h["ring"].intersection(line).length)
            cut = hall["ring"].buffer(-1).intersection(line)
            if cut.geom_type != "LineString" or cut.is_empty:
                self.lint.append(f"turnstiles {g['id']}: their line does not cross its hall once")
                continue
            fits = max(1, min(max(2, round(n * g["stairs"] / all_)), int((cut.length - 2 - gate) / pitch)))
            w = fits * pitch + gate + 1
            a, b = (cut.interpolate(cut.length / 2 + s * w / 2).coords[0] for s in (-1, 1))
            out.append({"hall": hall["id"], "line": [a, b], "devices": [["turnstile", fits], ["emergency_gate", 1]],
                        "why": f"The MTA counts {n} turnstiles in this complex; drawn {fits} here, between {g['stairs']} street stair{'s' * (g['stairs'] > 1)} and the trains (split and position estimated)"})
        return out

    def planned_rows(self):
        """The plan's fare line: its rows of turnstiles, as many as it draws, and the railing between them."""
        fam, out = {t["id"]: t for t in self.lib["typology"]["families"]["fare_control"]["types"]}, []
        for g in sorted(self.rows, key=lambda g: "devices" not in g):
            (p, q), devices = g["line"], g.get("devices", [])
            n, d, w = math.dist(p, q), unit(p, q), fare.width(devices, fam)
            s = (n - w) / 2
            if s < 0:
                self.lint.append(f"turnstiles {g['id']} are {-2 * s:.0f} ft longer than their line")
            row = strip(along(p, d, s), along(p, d, s + w), 4)
            if devices:
                self.lint += [f"turnstiles {g['id']} stand on stair {f['id']}" for f in self.flights if "low" in f and g["hall"] in (f["down"], f["up"]) and row.intersects(strip(f["low"], f["high"], f["w"] + 1))]
                if not next(h["ring"] for h in self.halls if h["id"] == g["hall"]).buffer(1).contains(row):
                    self.lint.append(f"turnstiles {g['id']} run past the wall of their hall")
            line = [along(p, d, s), along(p, d, s + w)] if devices else [p, q]
            out.append({"hall": g["hall"], "line": line, "span": [round(-s, 1), round(n - s, 1)] if devices else [0, round(n, 1)], "devices": devices, "src": ["plan"], **({"ends": g["ends"]} if "ends" in g else {}),
                        "why": f"Fare area {g['id']} on the station plan" + (f"; {g['note']}" if "note" in g else "")})
        return out


def room(f, to_uv):
    """A flight between two points of the city in a station's frame: square to its track where it lies so, else turned."""
    r = lambda xs: [round(x, 1) for x in xs]
    (a, b), (c, d) = to_uv(f["low"]), to_uv(f["high"])
    w, run, deg = f["w"] / 2, math.dist((a, b), (c, d)), math.degrees(math.atan2(d - b, c - a))
    if abs((deg + 45) % 90 - 45) < 1:  # square to it
        u, axis = abs(c - a) > abs(d - b), "v"
        rect = [min(a, c), (b + d) / 2 - w, max(a, c), (b + d) / 2 + w] if u else [(a + c) / 2 - w, min(b, d), (a + c) / 2 + w, max(b, d)]
        rising = c > a if u else d > b
        return {"rect": r(rect), "ramp": {"axis": "u" if u else "v", "z0": f["z0"] if rising else f["z1"], "z1": f["z1"] if rising else f["z0"]}}
    mu, mv = (a + c) / 2, (b + d) / 2
    run_ = [mu - run / 2, mv - w, mu + run / 2, mv + w]
    co, si = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    pts = [(mu + x * co - y * si, mv + x * si + y * co) for x in (-run / 2, run / 2) for y in (-w, w)]
    return {"rect": r([min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts)]), "run": r(run_), "turn": round(deg, 2),
            "ramp": {"axis": "u", "z0": f["z0"], "z1": f["z1"]}}


def poly(ring, to_uv, fine):
    """A ring of the city in a station's frame, cut fine enough where that frame is curved."""
    pts = list(ring.exterior.coords)[:-1]
    if fine:
        pts = [(p[0] + (q[0] - p[0]) * i / n, p[1] + (q[1] - p[1]) * i / n) for p, q in zip(pts, pts[1:] + pts[:1]) for n in [max(1, math.ceil(math.dist(p, q) / bend.STEP))] for i in range(n)]
    uv = [[round(c, 1) for c in to_uv(p)] for p in pts]
    us, vs = [p[0] for p in uv], [p[1] for p in uv]
    return {"rect": [min(us), min(vs), max(us), max(vs)], "poly": uv}


def depths(stations):
    """The depth of every platform whose inside is known, put in `stations` in place, so the map and the drawing agree:
    from its machines' rises where they say, else from its plan or its mapped stairs."""
    by = {s["id"]: s for s in stations}
    for c in json.load(open(os.path.join(template.OPEN, "index.json")))["complexes"]:
        plan = file(c["id"])
        if not plan:
            continue
        if "levels" in plan:
            got, title = {s: (l["z"], l["why"]) for s, l in plan["levels"].items()}, library.load()["sources"][plan["src"]]
        else:
            x, title = Complex(c, {"stations": stations}, drawn=False), library.load()["sources"]["osm-interiors"]
            got = {s: (z, x.why[s]) for s, z in x.z.items() if x.why[s] != "an estimate"}
        for s, (z, why) in got.items():
            mta = "MTA" in why
            by[s].update(z=z, depth_src="rises" if mta else "inside", depth_note=why[0].upper() + why[1:], depth_url="" if mta else title["url"])


def drafts(c, system):
    """hub.drafts for a complex whose inside is known: [(layout id, layout)], and its hub file."""
    x = Complex(c, system)
    rows = [[e["type"], e["lat"], e["lon"]] for e in x.cx["entrances"] if e.get("xy") and e["type"] in template.ENTRY]
    src = {"osmin": {"id": "osm-interiors", "class": "derived", "note": "Where OpenStreetMap maps this stair; as long as its rise makes it"},
           "ene": {"id": "mta-equipment", "class": "sourced", "note": "MTA Subway Elevator and Escalator Asset Inventory"}}
    out, joint = [], {"shared": True} if len(x.stops) > 1 else {}  # a station alone shares its halls with none
    for sid, lay in x.lays.items():
        (to_uv, _), key, fine = x.frames[sid], next(iter(lay["lines"])), "bend" in lay
        lay["src"].update(src)
        if x.plan and "read" in x.plan:
            lay["src"]["plan"] = {"id": x.plan["src"], "class": "derived", "note": x.plan["read"]}
        if x.plan and "plan" in x.plan:
            lay["src"]["plan2"] = read.source(x.plan["plan"])
        lay["entrances"]["rows"] = rows
        def row(g, h):  # square to a box of a hall, or along any line
            p = [round(v, 1) for p in g["line"] for v in to_uv(p)]
            k = 0 if abs(p[2] - p[0]) > abs(p[3] - p[1]) else 1
            if "box" in h and not fine and g["devices"] and abs(p[1 - k] - p[3 - k]) < 0.5:
                ends = {"span": sorted(round(to_uv(e)[k], 1) for e in g["ends"])} if g.get("ends") else {}  # its railing stops short of a wall
                return {"axis": "uv"[k], "at": p[1 - k], "from": min(p[k], p[k + 2]), **ends}
            return {"line": p, **({"span": g["span"]} if "span" in g else {})}
        rooms, shape = lay["rooms"], lambda h: {"rect": poly(h["ring"], to_uv, fine)["rect"]} if "box" in h and not fine else poly(h["ring"], to_uv, fine)
        for h in x.halls:
            rooms.append({"id": h["id"], "name": h["name"], "line": key, "kind": h.get("kind", "mezzanine"), **shape(h), "z": h["z"], "ceil": h["ceil"], "shell": True, **joint, **({"doors": h["doors"]} if "doors" in h else {}), "src": h["src"],
                          **({"fare": [{**row(g, h), "devices": g["devices"], "why": g["why"], "cls": "derived" if "src" in g else "estimated", "src": g.get("src", ["amen"])} for g in x.gates if g["hall"] == h["id"]]} if any(g["hall"] == h["id"] for g in x.gates) else {})})
        n = itertools.count(1)
        for f in x.flights:
            whose = joint if not f.get("sid") else {} if f["sid"] == sid else {"mate": True}
            base = {"line": key} if "mate" not in whose else {}
            if "passage" in f:
                rooms.append({"id": f"s{f['id']}", "name": f["passage"], **base, "kind": "passage", **poly(f["ring"], to_uv, fine), "z": f["z"], "ceil": f["ceil"], "shell": True, **whose, "src": ["osmin", "est"]})
                continue
            word = "Escalators" if f["kind"] == "escalator" else "Stair"
            called = lambda w: " ".join(x.stops[w]["routes"]) if w in x.stops else next(h["name"] for h in x.halls if h["id"] == w).lower()
            name = f"{'Street escalators' if f['kind'] == 'escalator' else 'Street stair'} {next(n)}" if f["up"] == "street" else f"{word} up to the {called(f['up'])}" if f["up"] in x.stops else f"{word} down to the {called(f['down'])}"
            rooms.append({"id": f"s{f['id']}", "name": name, **base, "kind": f["kind"], **room(f, to_uv), **whose, "src": f["src"], **({"entrance": f["door"]} if f["door"] is not None else {}), **({"code": f["code"]} if "code" in f else {})})
        for p in x.plats:
            if p["sid"] != sid:
                rooms.append({"id": p["room"]["id"], "name": p["room"]["name"], "kind": "platform", **poly(p["ring"], to_uv, fine), "z": p["room"]["z"], "mate": True, "src": ["gtfs", "osm", "est"]})
        for m in x.machines:
            if m["sid"] in (None, sid):
                lay["equipment"].append({"code": m["code"], "z": m["z"], "at": [round(v, 1) for v in to_uv(m["xy"])], "why": m["why"]})
        rooms.insert(0, {"id": "street", "name": "Street level", "kind": "street", "z": 0, "src": ["gtfs"], **x.street_level(sid)})
        if x.lint:
            lay["lint"] = x.lint
        out.append((lay["id"], lay))
    if len(out) == 1:
        return out, None
    return out, {"id": x.hub, "name": x.name, "complex": x.id, "stations": [lid for lid, _ in out], "links": []}


if __name__ == "__main__":
    system = json.load(open(os.path.join(template.OPEN, "..", "system.json")))
    x = Complex(next(c for c in json.load(open(os.path.join(template.OPEN, "index.json")))["complexes"] if str(c["id"]) == sys.argv[1]), system)
    print("levels", x.hall_z, {" ".join(x.stops[s]["routes"]): (z, x.why[s]) for s, z in x.z.items()})
    for h in x.halls:
        print(h["name"], f"{h['ring'].area:.0f} sq ft, {len(h['ring'].exterior.coords) - 1} corners")
    print(sum("low" in f for f in x.flights), "flights;", len(x.machines), "elevators;", len(x.gates), "rows of turnstiles;", "lint:", x.lint or "none")
