import itertools, json, math, os, unittest
import interior, library, template

SYSTEM = json.load(open(os.path.join(template.OPEN, "..", "system.json")))
INDEX = {str(c["id"]): c for c in json.load(open(os.path.join(template.OPEN, "index.json")))["complexes"]}
KNOWN = sorted(f[:-5] for f in os.listdir(os.path.join(library.ROOT, "interiors")) if f.endswith(".json"))


class Interiors(unittest.TestCase):
    """Every complex drawn from its inside holds together in the city's frame."""

    @classmethod
    def setUpClass(cls):
        cls.all = {k: interior.Complex(INDEX[k], SYSTEM) for k in KNOWN}

    def test_nothing_known_is_left_out_unsaid(self):
        for k, x in self.all.items():
            self.assertEqual(x.lint, [], k)

    def test_every_stair_lands_on_the_floors_it_names(self):
        from shapely.geometry import Point
        for k, x in self.all.items():
            for f in (f for f in x.flights if "low" in f):
                for end, where in ((f["low"], f["down"]), (f["high"], f["up"])):
                    rings = [p["ring"] for p in x.plats if p["sid"] == where] if where in x.stops else [h["ring"] for h in x.halls if h["z"] == x.height(where)]
                    if where != "street" and not (where in x.stops and end is f["high"]):
                        self.assertLess(min(r.distance(Point(end)) for r in rings), 1.5, f"{k} stair {f['id']} {where}")

    def test_stairs_down_to_one_platform_do_not_overlap(self):
        for k, x in self.all.items():
            for p in x.plats:
                for a, b in itertools.combinations(p["taken"], 2):
                    self.assertFalse(template.overlap(a, b), f"{k} {p['room']['id']} {a} {b}")

    def test_a_flight_is_as_long_as_its_rise_makes_it(self):  # (a curve stretches it a little)
        for k, x in self.all.items():
            for f in (f for f in x.flights if "low" in f):
                self.assertAlmostEqual(math.dist(f["low"], f["high"]), interior.run_of(f["z1"] - f["z0"], f["kind"], x.lib), delta=2.5, msg=f"{k} {f['id']}")

    def test_a_station_alone_is_drawn_from_its_inside_as_itself(self):
        """Bowling Green: one stop, so no complex over it; halls as wide as they are given, each elevator at the floors named."""
        lays, hub = interior.drafts(INDEX["414"], SYSTEM)
        self.assertIsNone(hub)
        (_, lay), = lays
        rooms = {r["id"]: r for r in lay["rooms"]}
        self.assertEqual(lays[0][0], "bowling-green-45")
        self.assertFalse(any(r.get("shared") or r.get("mate") for r in lay["rooms"]))
        self.assertEqual(rooms["under"]["rect"], [4, -88, 94, -12])
        self.assertLess(rooms["under"]["z"], rooms["45-p0"]["z"])  # the ticket hall is under the tracks
        self.assertEqual(rooms["house"]["doors"], [0, 1])
        self.assertEqual({e["code"]: e["z"] for e in lay["equipment"] if e["code"].startswith("EL")}, {"EL710": [0, -16.0, -40.0], "EL711": [-16.0, -40.0]})
        north = next(f for f in rooms["under"]["fare"] if f.get("span"))
        self.assertEqual(north["span"], [4, 78])  # short of the wall, so EL710 lands outside it


if __name__ == "__main__":
    unittest.main()
