"""The elevators and escalators of a drafted station, from the MTA's inventory: as many as it has, between the floors it
says, and none where it has none.

An escalator runs beside the stair between the same two floors, or in its place where there is no room for both. An
elevator stands on every floor it stops at, as near its record's point as the stairs and the turnstiles leave: from the
street it lands before the turnstiles, down to a platform behind them. What the draft has no floor for is said, not drawn.
"""
import math, re
import fare, rules
from template import ESC_FLAT, INCLINE, LANDING, RUNOFF, STAIR_W, overlap, q

HALF, CLEAR = 3.5, 1.5  # ft: half a shaft (library/typology.json, elevator), and the floor kept free round it
EDGE = 2.5              # ft of platform kept between a shaft and the trains
GATES = 10.0            # ft of floor on both sides of the turnstiles where riders queue and come through: a shaft stands off it where it can
DOORS = 8.0             # ft before an elevator's doors kept clear of the next shaft: two stand side by side in one line, or this far apart
AWAY = 20.0             # ft an elevator will stand further from its record's point to leave a flight its full run-off
QUEUE = 15.0            # ft of floor kept clear off both ends of a flight, for the riders waiting there (library/circulation.json, stair.queue)
SIDE = 1.0              # ft between a stair and the escalator beside it


def halls(recs, deep):
    """[{landing names}] of the halls between the street and the platforms, upper first: two at a deep station whose
    records name more than one."""
    said = {l for e in recs for l in rules.landings(e) if "mezzanine" in l}
    names = sorted(said, key=rules.DOWN.index)
    if not deep or len(names) < 2:
        return [said]
    # "the mezzanine" is the lower of two halls that have names of their own, else the upper of two numbered ones
    if "mezzanine_1" in names and "mezzanine_2" not in names:
        names.append(names.pop(names.index("mezzanine_1")))
    return [{names[0]} | {"mezzanine_1"} & said if "mezzanine_2" in names else {names[0]}, set(names[1:]) - ({"mezzanine_1"} if "mezzanine_2" in names else set())]


def level(landing, named=()):
    """The floor a landing is: the street, a platform, or which hall."""
    return landing if landing in ("street", "platform") else next((i for i, n in enumerate(named) if landing in n), 0)


def ends(r, rooms):
    """The floors a flight joins, and the flat rooms at each end: ({"street", 0}, [rooms])."""
    from shapely.geometry import box
    kinds, on = set(), []
    for z in (r["ramp"]["z0"], r["ramp"]["z1"]):
        got = [f for f in rooms if not f.get("ramp") and f["kind"] != "street" and abs(f["z"] - z) < 1 and box(*f["rect"]).distance(box(*r["rect"])) < 0.6]
        on += got
        kinds |= {"platform" if any(f["kind"] == "platform" for f in got) else got[0].get("hall", 0)} if got else {"street"}
    return kinds, on


def escalators(rooms, recs, to_uv, clear, box, lint, named):
    joins = [(r, *ends(r, rooms)) for r in rooms if r.get("ramp")]
    beside = {r["id"]: 0 for r, *_ in joins}  # flight -> its escalators
    mid = lambda r: ((r["rect"][0] + r["rect"][2]) / 2, (r["rect"][1] + r["rect"][3]) / 2)
    for e in recs:
        want, said = {level(l, named) for l in rules.landings(e)}, f"escalator {e['code']} ({e.get('serving') or 'no word of its floors'})"
        flights = [(r, on) for r, kinds, on in joins if kinds == want]
        if len(want) < 2 or not flights:
            lint.append(f"{said}: no flight between those floors is drawn; not drawn")
            continue
        at, off = to_uv(*e["xy"]) if e.get("xy") else None, STAIR_W + SIDE
        for r, on in sorted(flights, key=lambda x: 1000 * beside[x[0]["id"]] + (math.dist(at, mid(x[0])) if at else 0)):
            k = 0 if r["ramp"]["axis"] == "v" else 1  # which way across the flight lies
            j, run = 1 - k, math.ceil(abs(r["ramp"]["z1"] - r["ramp"]["z0"]) * INCLINE + ESC_FLAT)
            inside = lambda f: f["rect"][j] <= r["rect"][j] and r["rect"][j + 2] <= f["rect"][j + 2]
            base = next((f for f in on if inside(f)), None)   # the floor its foot stands on, under it
            land = next((f for f in on if f is not base), on[0])  # the floor whose edge it leaves from: that end stays
            stay = min((0, 1), key=lambda i: min(abs(r["rect"][j + 2 * i] - land["rect"][j]), abs(r["rect"][j + 2 * i] - land["rect"][j + 2])))
            def moved(c, own=False):
                out = list(r["rect"])
                out[k], out[k + 2] = q(c - STAIR_W / 2), q(c + STAIR_W / 2)
                if not own:
                    out[j], out[j + 2] = (out[j], out[j] + run) if stay == 0 else (out[j + 2] - run, out[j + 2])
                return out
            c = mid(r)[k]
            lo, hi = max(f["rect"][k] for f in on), min(f["rect"][k + 2] for f in on)
            if not base and land.get("fare"):  # a street flight stays on its side of the turnstiles
                f = land["fare"][0]
                if k == (f["axis"] == "u") and abs(f["at"] - land["rect"][k]) > 3 and abs(f["at"] - land["rect"][k + 2]) > 3:
                    lo, hi = (lo, f["at"]) if c < f["at"] else (f["at"], hi)
            others = [o["rect"] for o in rooms if o.get("ramp") and o is not r]
            fits = lambda rect, own=False: lo <= rect[k] and rect[k + 2] <= hi and not any(overlap(rect, o) for o in others) and \
                (own or not base or base["rect"][j] <= rect[j] and rect[j + 2] <= base["rect"][j + 2]) and (base or not box or not overlap(rect, box)) and clear(rect, r["ramp"], stay)
            if base and base["kind"] == "platform":  # on an island the two stand either side of its middle
                m, w = (base["rect"][k] + base["rect"][k + 2]) / 2, base["rect"][k + 2] - base["rect"][k]
                pairs = [(m - off / 2, m + off / 2)] if w >= 2 * STAIR_W + SIDE + 2 * EDGE else []
            else:
                pairs = [(c, c + s * off * n) for n in (1, 2, 3, 4) for s in (1, -1)] + [(c - off / 2, c + off / 2), (c + off / 2, c - off / 2)]
            esc = {**{x: y for x, y in r.items() if x in ("line", "ramp", "src", "entrance")}, "id": f"{r['id']}-{e['code'].lower()}", "kind": "escalator", "code": e["code"],
                   "name": re.sub("(Emergency s|S)tair", "Escalator", r["name"]).replace("Street stair", "Street escalator")}
            pair = next((p for p in pairs if fits(moved(p[0], True), True) and fits(moved(p[1]))), None)
            if pair:
                r["rect"] = moved(pair[0], True)
                rooms.append({**esc, "rect": moved(pair[1])})
            elif r["kind"] == "stair" and fits(moved(c)):
                r.update({**esc, "id": r["id"], "rect": moved(c)})
            else:
                continue
            beside[r["id"]] += 1
            break
        else:
            lint.append(f"{said}: no room for it between its floors; not drawn")


def two_climbs(rooms, recs, at, stair_run, clear=lambda rect, ramp: True):
    """Cuts the street's flights to a hall at a landing the records name between the two (`at`: rules.levels): the escalators that end there run to it, those that go on from it run on beside them. The hall's
    end stays, the street's moves out. Returns the codes drawn on from the landing."""
    drawn = set()
    for name, (z, zs, _) in at.items():
        banks = {}
        for r in rooms:
            if r.get("ramp") and r.get("entrance") is not None and 0 in (r["ramp"]["z0"], r["ramp"]["z1"]):
                out = 1 if r["ramp"]["z1"] == 0 else -1  # which way along the axis the street lies
                k = 0 if r["ramp"]["axis"] == "u" else 1
                banks.setdefault((r["ramp"]["axis"], out, r["ramp"]["z0"] + r["ramp"]["z1"], r["rect"][k if out > 0 else k + 2]), []).append(r)
        for (axis, out, top, edge), bank in banks.items():
            joins = lambda others: [e["code"] for e in recs if e["kind"] == "escalator" and name in rules.landings(e) and set(rules.landings(e)) - {name} and set(rules.landings(e)) <= {name} | others]
            hall = {n for n, (h, *_) in at.items() if abs(abs(h) - abs(top)) <= rules.SPREAD and "mezzanine" in n}
            low, on, mine = joins({"street"}), [c for c in joins(hall) if c not in drawn], [r["code"] for r in bank if r["kind"] == "escalator"]
            level = math.copysign(z, top)
            if not mine or not set(mine) <= set(low) or len(on) < len(mine) or not rules.agree(zs) or not rules.HALL_ROOM <= abs(level) <= abs(top) - rules.HALL_ROOM:
                continue
            k, run = 0 if axis == "u" else 1, lambda r, rise: stair_run(rise) if r["kind"] == "stair" else math.ceil(rise * INCLINE + ESC_FLAT)
            runs = [run(r, abs(top - level)) for r in bank]
            near, far = edge + out * min(runs), edge + out * (max(runs) + QUEUE)
            lie = lambda r, a, b: [x if i % 2 != k else q((min if i < 2 else max)(a, b)) for i, x in enumerate(r["rect"])]
            ramp = lambda a, b: {"axis": axis, "z0": a, "z1": b} if out > 0 else {"axis": axis, "z0": b, "z1": a}
            floor = {"id": f"{bank[0]['id']}-landing", "name": name.capitalize(), "line": bank[0]["line"], "kind": "mezzanine", "z": level, "ceil": 9, "shell": True, "src": ["ene", "est"]}
            floor["rect"] = lie({"rect": [f([r["rect"][i] for r in bank]) + d * SIDE for i, (f, d) in enumerate(((min, -1), (min, -1), (max, 1), (max, 1)))]}, near, far)
            cut, codes = [], iter(on)
            for r, ft in zip(bank, runs):
                upper = {x: y for x, y in r.items() if x != "entrance"} | {"id": f"{r['id']}-on", "rect": lie(r, edge, edge + out * ft), "ramp": ramp(top, level), "name": r["name"].replace("Street", "Upper")}
                if r["kind"] == "escalator":
                    upper["code"] = next(codes)
                cut += [upper, {**r, "rect": lie(r, far, far + out * run(r, abs(level))), "ramp": ramp(level, 0)}]
            others = [r for r in rooms if r not in bank and r["kind"] != "street"]
            spans = lambda r: sorted((r["ramp"]["z0"], r["ramp"]["z1"])) if r.get("ramp") else (r["z"], r["z"] + 9)
            if any(overlap(a["rect"], b["rect"]) and spans(a)[0] < spans(b)[1] and spans(b)[0] < spans(a)[1] for a in [floor, *cut] for b in others) or not all(clear(r["rect"], r["ramp"]) for r in cut):
                continue
            rooms[:] = [r for r in rooms if r not in bank] + [floor, *cut]
            drawn |= {r["code"] for r in cut if r["id"].endswith("-on") and r.get("code")}
    return drawn


def tight(rooms, lifts, dims=None):
    """Where a shaft stands in the floor off a flight's end, or by the turnstiles: [(room id of the hall it stands in, which end of the hall, ft of clear floor)]."""
    out = []
    for r in rooms:
        k = 0 if r.get("ramp", {}).get("axis") == "u" else 1
        for n, z in enumerate((r["ramp"]["z0"], r["ramp"]["z1"])) if r.get("ramp") else ():
            for e in lifts if abs(z) >= 1 else ():
                gap = (e["at"][k] - HALF - r["rect"][k + 2]) if n else (r["rect"][k] - e["at"][k] - HALF)
                if any(abs(z - s) < 1 for s in e["z"]) and r["rect"][1 - k] < e["at"][1 - k] + HALF and e["at"][1 - k] - HALF < r["rect"][3 - k] and -HALF * 2 < gap < QUEUE - 0.05:
                    out += [(f["id"], None if k == 0 else 1 - n, round(gap, 1)) for f in rooms if not f.get("ramp") and f["kind"] != "street" and abs(f["z"] - z) < 1 and f["rect"][0] <= e["at"][0] <= f["rect"][2] and f["rect"][1] <= e["at"][1] <= f["rect"][3]][:1]
    for r in rooms if dims else ():
        for f in r.get("fare", []):
            (a, b), k = fare.stand(f, dims), 1 if f["axis"] == "u" else 0
            for e in lifts:
                gap = abs(e["at"][k] - f["at"]) - HALF
                if any(abs(r["z"] - s) < 1 for s in e["z"]) and all(r["rect"][i] <= e["at"][i] <= r["rect"][i + 2] for i in (0, 1)) and a < e["at"][1 - k] + HALF and e["at"][1 - k] - HALF < b and gap < GATES - 0.05:
                    out.append((r["id"], int(e["at"][k] > f["at"]) if k else None, round(gap, 1)))
    return out


def inclined(rooms, recs, named, lint):
    """Elevators a source says climb on a slope (`incline`, degrees: library/stations): each beside the escalators between
    its two halls, as a sloping room of its own. Where the bank leaves no room, it closes up."""
    joins = [(r, *ends(r, rooms)) for r in rooms if r.get("ramp")]
    for want in dict.fromkeys(frozenset(level(l, named) for l in rules.landings(e)) for e in recs if e.get("incline")):
        mine = [e for e in recs if e.get("incline") and {level(l, named) for l in rules.landings(e)} == want]
        bank, on = [r for r, kinds, _ in joins if kinds == want], [o for _, kinds, on in joins if kinds == want for o in on]
        if len(want) < 2 or not bank:
            lint += [f"elevator {e['code']} ({e.get('serving')}): no flight between those floors to run beside; not drawn" for e in mine]
            continue
        ramp = bank[0]["ramp"]
        k = 1 if ramp["axis"] == "u" else 0  # which way across the flights lies
        lo, hi = max(f["rect"][k] for f in on), min(f["rect"][k + 2] for f in on)
        bank = sorted((r for r in bank if r["ramp"] == ramp), key=lambda r: r["rect"][k])
        need = 2 * HALF * len(mine) + sum(r["rect"][k + 2] - r["rect"][k] for r in bank) + 2 * SIDE
        if need > hi - lo:
            lint += [f"elevator {e['code']} ({e.get('serving')}): no room for it beside the escalators; not drawn" for e in mine]
            continue
        # which side of the escalators they run, no record says; the whole bank stands in the middle
        at, top = (lo + hi - need) / 2 + SIDE, max(ramp["z0"], ramp["z1"])
        end = next(i for i, z in ((0, ramp["z0"]), (1, ramp["z1"])) if z == top)
        edge = bank[0]["rect"][1 - k + 2 * end]  # the upper hall's, which every flight leaves from
        for e in mine:
            run, rect = math.ceil(abs(ramp["z1"] - ramp["z0"]) / math.tan(math.radians(e["incline"]))), [0] * 4
            rect[k], rect[k + 2], rect[1 - k], rect[3 - k] = q(at), q(at + 2 * HALF), *((edge, edge + run) if end == 0 else (edge - run, edge))
            rooms.append({"id": f"{bank[0]['id']}-{e['code'].lower()}", "name": "Inclined elevator", "line": bank[0]["line"], "kind": "ramp", "type": "inclined_elevator", "rect": rect, "ramp": dict(ramp), "code": e["code"], "src": ["ene", "est"]})
            at += 2 * HALF
        for r in bank:
            w = r["rect"][k + 2] - r["rect"][k]
            r["rect"] = [*r["rect"]]
            r["rect"][k], r["rect"][k + 2] = q(at), q(at + w)
            at += w


def elevators(rooms, recs, to_uv, paid, lint, named, dims):
    flats = [r for r in rooms if not r.get("ramp") and r["kind"] != "street"]
    out, shafts, stairs = [], [], [r["rect"] for r in rooms if r.get("ramp")]
    # the floor off both ends of every flight, where riders step on and off: a shaft stands on the first of it only where nothing else is left
    feet = [([x if i != k + 2 * n else x + ft * (2 * n - 1) for i, x in enumerate(r["rect"])], z, cost) for ft, cost in ((LANDING, 1000), (RUNOFF, 3 * AWAY), (QUEUE, AWAY)) for r in rooms if r.get("ramp")
            for k in [0 if r["ramp"]["axis"] == "u" else 1] for n, z in enumerate((r["ramp"]["z0"], r["ramp"]["z1"])) if abs(z) >= 1]
    for r in flats:
        for f in r.get("fare", []) if dims else ():
            (a, b), at = fare.stand(f, dims), f["at"]
            feet += [([a, at - ft, b, at + ft] if f["axis"] == "u" else [at - ft, a, at + ft, b], r["z"], cost) for ft, cost in ((GATES, 3 * AWAY), (QUEUE, AWAY))]  # closer, it hides the row
    for e in recs:
        want = list(dict.fromkeys(level(l, named) for l in rules.landings(e)))
        if len(named) > 1 and any(r.get("hall") == "street" for r in flats):  # the upper hall is the house at the street
            want = ["street" if l == 0 else l for l in want]
        plats, mz = [r for r in flats if r["kind"] == "platform"], [r for r in flats if r["id"] in paid or "hall" in r]
        if all(abs(r["z"]) < 1 for r in mz) and "platform" not in want:  # one hall drawn, at the street: its elevators go on down
            want = [0, "platform"]
        if {"street", "platform"} <= set(want) and mz and {r["z"] for r in mz} <= {r["z"] for r in plats}:  # its halls lie level with the platforms: no stop between
            want = ["street", "platform"]
        sets = [[]]
        for l in want:
            if l != "street":
                sets = [s + [r] for s in sets for r in (plats if l == "platform" else [r for r in mz if r.get("hall", 0) == l])]
        sets = [s for s in sets if s and len({r["z"] for r in s} | ({0} if "street" in want else set())) > 1]
        if len(want) < 2 or not sets:
            lint.append(f"elevator {e['code']} ({e.get('serving') or e.get('notes') or 'no word of its floors'}): the drawing has no two floors it joins; not drawn")
            continue
        best, at = None, to_uv(*e["xy"]) if e.get("xy") else None
        for s in sets:
            a, b, c, d = (f(r["rect"][i] for r in s) for i, f in enumerate((max, max, min, min)))
            for r in s:  # clear of the trains, and on its own side of the turnstiles
                a, b, c, d = max(a, r["rect"][0] + EDGE * ("u0" in r.get("edge", []))), b, min(c, r["rect"][2] - EDGE * ("u1" in r.get("edge", []))), d
                for f in r.get("fare", []):
                    side = paid[r["id"]] * (-1 if "street" in want and "platform" not in want else 1)
                    lo, hi = (f["at"] + CLEAR + 0.25, math.inf) if side > 0 else (-math.inf, f["at"] - CLEAR - 0.25)
                    if abs(f["at"] - r["rect"][1 if f["axis"] == "u" else 0]) < 3 or abs(f["at"] - r["rect"][3 if f["axis"] == "u" else 2]) < 3:
                        continue  # the row is the doorway to the platform: the whole room lies before it
                    a, b, c, d = (a, max(b, lo), c, min(d, hi)) if f["axis"] == "u" else (max(a, lo), b, min(c, hi), d)
            low, top = min([x["z"] for x in s] + [0] * ("street" in want)), max([x["z"] for x in s] + [0] * ("street" in want))
            busy = stairs + [r["rect"] for r in flats if r not in s and r in mz and low < r["z"] < top]  # nor through a hall it does not stop at
            off = [(f, cost) for f, z, cost in feet if any(abs(x["z"] - z) < 1 for x in s) or "street" in want and abs(z) < 1]
            crowd = 400 * sum(o["on"] == s[-1]["id"] for o in out)
            if set(want) == {"street", "platform"}:  # straight from the street: the first platform it comes to
                crowd += 400 * (s[-1]["kind"] == "platform" and s[-1]["z"] < max(r["z"] for r in plats))
            beside = [t for t, z0, z1 in shafts if low < z1 and z0 < top]  # a shaft that ends under this one's foot, or starts over its head, is not in its way
            u = a + HALF
            while u <= c - HALF + 1e-6:
                v = b + HALF
                while v <= d - HALF + 1e-6:
                    pad = [u - HALF - CLEAR, v - HALF - CLEAR, u + HALF + CLEAR, v + HALF + CLEAR]
                    cost = crowd + (math.dist(at, (u, v)) if at else abs(v))
                    if best is None or cost < best[0]:
                        cost += max((c for f, c in off if overlap([u - HALF, v - HALF, u + HALF, v + HALF], f)), default=0)
                        cost += 2 * AWAY * any(0.6 < min(du, dv) < HALF + 2 and max(du, dv) < 2 * HALF + DOORS for t in beside for du, dv in [(abs(u - (t[0] + t[2]) / 2), abs(v - (t[1] + t[3]) / 2))])
                    if (best is None or cost < best[0]) and not any(overlap(pad, t) for t in busy) and not any(overlap([u - HALF, v - HALF, u + HALF, v + HALF], t) for t in beside):
                        best = (cost, u, v, s)
                    v += 0.25
                u += 1
        if not best:
            lint.append(f"elevator {e['code']}: no clear place on the floors it joins; not drawn")
            continue
        cost, u, v, s = best
        far = math.dist(at, (u, v)) if at else None
        out.append({"code": e["code"], "at": [round(u, 1), round(v, 1)], "z": sorted({r["z"] for r in s} | ({0} if "street" in want else set())),
                    "why": f"moved {far:.0f} ft onto the floors it joins" if far is not None else "placed on the floors it joins; the record has no point", "on": s[-1]["id"], "cost": cost})
        shafts.append(([u - HALF - 0.5, v - HALF - 0.5, u + HALF + 0.5, v + HALF + 0.5], out[-1]["z"][0], out[-1]["z"][-1]))  # half a foot between two side by side
    on_landing = sum(o.pop("cost") >= 1000 for o in out)
    for o in out:
        del o["on"]
    return out, on_landing


def draw(rooms, recs, to_uv, paid, clear=lambda rect, ramp, stay: True, box=None, named=({"mezzanine_1"},), dims=None):
    """Adds the escalators to `rooms`; returns the layout's elevators, and what could not be drawn. `paid`: {room with
    turnstiles: which side of them is paid, +1 or -1}."""
    lint = []
    escalators(rooms, [e for e in recs if e["kind"] == "escalator"], to_uv, clear, box, lint, named)
    recs, tries = [e for e in recs if e["kind"] == "elevator"], []
    inclined(rooms, recs, named, lint)
    recs = [e for e in recs if not e.get("incline")]
    for d in (dims, None):  # clear of the turnstiles, unless that leaves one of the station's own elevators no place, or only a flight's landing
        said = []
        tries.append((elevators(rooms, recs, to_uv, paid, said, named, d), said))
    (lifts, _), said = max(tries, key=lambda t: (len(t[0][0]), -t[0][1]))
    return lifts, lint + said
