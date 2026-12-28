import json, math, os, unittest

import numpy as np

import build_tracks as B


class TracksTest(unittest.TestCase):
    def line(self, a, b):
        return B.sample(np.array([a, b], float))[1]

    def test_a_track_takes_its_depth_from_the_route_that_runs_its_way(self):
        ew, ns = self.line((-600, 0), (600, 0)), self.line((0, -600), (0, 600))
        depth = B.Along([np.column_stack([ew, np.full(len(ew), -50.0)]), np.column_stack([ns, np.full(len(ns), -30.0)])], ["a", "b"])
        known, z, _ = depth.of(ew)
        self.assertTrue(known.all())
        self.assertEqual(set(z), {-50.0})

    def test_two_lines_that_cross_at_one_height_are_moved_a_tunnel_apart(self):
        done = [("IND-A-1", self.line((-2000, 0), (2000, 0)), None, "a"), ("BMT-J-1", self.line((0, -2000), (0, 2000)), None, "b")]
        done = [(i, q, np.full(len(q), -40.0), c) for i, q, _, c in done]
        out = B.apart(done, np.empty((0, 2)))
        self.assertGreaterEqual(min(abs(x[5]) for x in B.crossings(out)), B.CLEAR - 0.5)
        for _, q, z, _ in out:
            self.assertLessEqual(max(abs(np.diff(z)) / np.hypot(*np.diff(q, axis=0).T)), B.RAMP + 1e-6)
            self.assertEqual((z[0], z[-1]), (-40, -40))  # nothing moves away from the crossing

    def test_a_station_keeps_its_depth_and_the_other_line_makes_the_room(self):
        a, b = self.line((-2000, 0), (2000, 0)), self.line((0, -2000), (0, 2000))
        done = [("IND-A-1", a, np.full(len(a), -40.0), "a"), ("BMT-J-1", b, np.full(len(b), -38.0), "b")]
        out = B.apart(done, np.array([[0.0, 0.0]]), [("IND", "a")])
        self.assertTrue((out[0][2] == -40).all())
        self.assertGreaterEqual(out[1][2].max(), -40 + B.CLEAR - 0.5)

    def test_tracks_that_join_stay_joined(self):
        a = self.line((-2000, 0), (2000, 0))
        parts = [self.line((0, -2000), (0, 50)), self.line((0, 50), (0, 2000))]
        done = [("IND-A-1", a, np.full(len(a), -40.0), "a")] + [(f"BMT-J-{k}", q, np.full(len(q), -38.0), "b") for k, q in enumerate(parts)]
        out = B.apart(done, np.empty((0, 2)))
        self.assertAlmostEqual(out[1][2][-1], out[2][2][0], delta=0.2)

    def test_no_two_lines_run_through_each_other(self):
        # every crossing below ground on the map. Tracks within 2.5 ft are one junction, meeting at grade. The rest here
        # have less than a tunnel's height because a known station depth (Canal St, Delancey St, Bowling Green) or a
        # junction's own ramps (DeKalb Av, 36 St, Nevins St, Chambers St, Pitkin Yard) hold both lines.
        held = {"BMT-H x BMT-J", "BMT-J x IND-B", "IRT-MV x IRT-V", "BMT-B x BMT-F", "BMT-A x BMT-F", "BMT-D x BMT-F", "BMT-F x IRT-E", "IRT-K x IRT-V", "IND-A x IND-K"}
        tracks = json.load(open(os.path.join(B.DATA, "tracks.json")))["tracks"]
        done = [(t["id"], np.array(t["pts"])[:, :2], np.array(t["pts"])[:, 2], t.get("color")) for t in tracks]
        name = lambda k: "-".join(done[k][0].split("-")[:2])
        close = {" x ".join(sorted((name(j), name(k)))) for j, _, k, _, _, dz in B.crossings(done) if 2.5 < abs(dz) < B.CLEAR - 1.5 and name(j) != name(k)}
        self.assertEqual(close - held, set())


if __name__ == "__main__":
    unittest.main()
