import glob, json, os, unittest

import library
import read


class ReadTest(unittest.TestCase):
    def setUp(self):
        plat = lambda i, r, z, e: {"id": f"p{i}", "name": f"Platform {i}", "kind": "platform", "rect": r, "z": z, "edge": e}
        self.plats = [plat(0, [-20, -250, -10, 250], -21, ["u1"]), plat(1, [-20, -250, -10, 250], -38.5, ["u1"])]

    def draw(self, legs, **way):
        plan = {"sheets": {"a": {"px": [0, 0], "uv": [0, 0], "ft": 0.5}}, "halls": [{"id": "h", "name": "Hall", "sheet": "a", "box": [-60, -120, 60, -40], "flat": 0, "gate": [-80, -40, 40]}],
                "ways": [{"id": "w", "sheet": "a", "at": [0, -80], "from": "h", "legs": legs, **way}]}
        out, _, gates = read.rooms(plan, self.plats, "k", lambda drop: drop * 2)
        return {r["id"]: r for r in out}, gates

    def test_a_hall_ends_at_its_platforms_wall(self):
        out, gates = self.draw([{"go": "-v", "w": 5, "risers": 36, "entrance": 0}])
        self.assertEqual((out["k-h"]["rect"], out["k-h"]["z"]), ([-60, -30, -20, 30], -21))
        self.assertEqual(gates["k-h"], (-40, -20, 20))
        self.assertEqual((out["k-w-1"]["rect"][3], out["k-w-1"]["ramp"]), (-30, {"axis": "v", "z0": 0, "z1": -21}))  # off its end, up to the street

    def test_a_stair_that_turns_back_lands_on_its_platform(self):
        out, _ = self.draw([{"go": "-u", "w": 6, "risers": -15}, {"land": [6, 14], "shift": 4}, {"go": "+u", "at": 4, "w": 6, "risers": -15}], to=1)
        self.assertEqual((out["k-w-1"]["rect"][0], out["k-w-3"]["rect"][0]), (out["k-w-2"]["rect"][2],) * 2)  # both leave the landing's one edge
        self.assertGreaterEqual(out["k-w-3"]["rect"][1], out["k-w-1"]["rect"][3] - 6)
        self.assertEqual((out["k-w-4"]["rect"][2], out["k-w-4"]["z"]), (-20, -38.5))

    def test_every_plan_read_names_its_source(self):
        known = library.load()["sources"]
        for p in glob.glob(os.path.join(library.ROOT, "read", "*.json")):
            plan = json.load(open(p))
            self.assertIn(plan["src"], known)
            self.assertTrue(plan["url"].startswith("https://") and plan["page"] and plan["as_of"], p)


if __name__ == "__main__":
    unittest.main()
