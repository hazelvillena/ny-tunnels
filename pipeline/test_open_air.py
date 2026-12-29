"""Where lines run in tunnels, on viaducts and in the open (open_air.py), on made-up lines and on the built map."""
import json, math, os, unittest

import open_air as oa

DATA = os.path.join(os.path.dirname(__file__), "..", "web", "public", "data", "system.json")


def steepest(line):
    return max(abs(b[2] - a[2]) / max(1, math.dist(a[:2], b[:2])) for a, b in zip(line, line[1:]))


class Made(unittest.TestCase):
    def test_a_line_leaves_its_tunnel_at_the_portal(self):
        # a straight line drawn from 40 ft down to 30 ft up would surface at 5,700 ft; the portal is at 8,000
        ends = [{"x": 0, "y": 0, "z": -40}, {"x": 10000, "y": 0, "z": 30}]
        line, ways = oa.settle([[0, 0, -40], [10000, 0, 30]], ends, lambda x, y: "tunnel" if x < 8000 else "bridge")
        self.assertEqual([k for _, k in ways], ["tunnel", "bridge"])
        self.assertTrue(all(p[2] <= 0.1 for p in line if p[0] < 7900))
        self.assertEqual((line[0][2], line[-1][2]), (-40, 30))
        self.assertLess(steepest(line), oa.GRADE + 0.005)

    def test_a_short_bridge_or_vent_changes_nothing(self):
        s = [i * 100 for i in range(40)]
        self.assertEqual(len(oa.stretches(["open"] * 18 + ["bridge"] * 2 + ["open"] * 20, s)), 1)

    def test_what_carries_a_track(self):
        self.assertEqual(oa.carried({"bridge": "viaduct"}), "bridge")
        self.assertEqual(oa.carried({"tunnel": "building_passage"}), "open")
        self.assertEqual(oa.carried({"tunnel": "yes"}), "tunnel")


class Built(unittest.TestCase):
    def test_every_line_keeps_to_its_ways(self):
        with open(DATA) as f:
            data = json.load(f)
        if "ways" not in data["routes"][0]:
            self.skipTest("built without the mapped tracks (osm_tracks.json)")
        for r in data["routes"]:
            self.assertEqual(len(r["ways"]), len(r["lines"]), r["id"])
            for line, ways in zip(r["lines"], r["ways"]):
                at, wrong, total = 0.0, 0.0, 0.0
                for a, b in zip(line, line[1:]):
                    d, mid, z = math.dist(a[:2], b[:2]), at, (a[2] + b[2]) / 2
                    mid = at + d / 2
                    kind = [k for f, k in ways if f <= mid][-1]
                    wrong += d * (kind == "tunnel" and z > 1 or kind == "bridge" and z < -1)
                    at += d
                self.assertLess(wrong, max(700, 0.02 * at), f"{r['id']}: {wrong:.0f} ft on the wrong side of the street")
                self.assertLess(steepest(line), 0.1, r["id"])  # Dyckman St after 191 St, 180 ft under its hill, is the steepest


if __name__ == "__main__":
    unittest.main()
