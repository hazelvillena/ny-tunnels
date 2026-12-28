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


if __name__ == "__main__":
    unittest.main()
