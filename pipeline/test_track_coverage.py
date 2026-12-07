import unittest
import track_coverage as tc


def plat(u0, u1, v0, v1):
    return {"pts": [[u0, v0], [u1, v0], [u1, v1], [u0, v1], [u0, v0]]}


def track(v, **tags):
    return {"pts": [[-1000, v], [1000, v]], **tags}


class Coverage(unittest.TestCase):
    def test_island_counts_the_track_each_side_not_crossovers(self):
        g = tc.groups([plat(0, 500, -12, 12)])
        self.assertEqual(tc.count(g[0], [track(-18), track(18), track(0, service="crossover"), track(200)]), 2)

    def test_two_side_platforms_are_one_station_with_express_tracks_between(self):
        g = tc.groups([plat(0, 500, -40, -28), plat(0, 500, 28, 40)])
        self.assertEqual(len(g), 1)
        self.assertEqual(tc.count(g[0], [track(v) for v in (-22, -7, 7, 22)]), 4)

    def test_crossing_lines_are_two_stations(self):
        self.assertEqual(len(tc.groups([plat(0, 500, -12, 12), plat(240, 260, -250, 250)])), 2)


if __name__ == "__main__":
    unittest.main()
