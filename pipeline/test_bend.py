"""python3 -m unittest discover -s pipeline"""
import math, unittest
import bend

R = 600.0
arc = [(R - R * math.cos(a / 50), R * math.sin(a / 50)) for a in range(-40, 41)]  # turning right, through the origin, due "north" there


class Bend(unittest.TestCase):
    def setUp(self):
        self.b = bend.spine(arc, -300, 300)

    def test_the_way_there_and_back_is_exact(self):
        for u in (-200, -30, 0, 30, 200):
            for v in (-700, -290, -10, 0, 155, 300, 650):
                got = bend.unbend(self.b, *bend.bent(self.b, u, v))
                self.assertAlmostEqual(got[0], u, places=3)
                self.assertAlmostEqual(got[1], v, places=3)

    def test_a_curved_platform_comes_out_straight(self):
        edge = [((R - 20) * -math.cos(a / 100) + R, (R - 20) * math.sin(a / 100)) for a in range(-40, 41)]
        us = [bend.unbend(self.b, *p)[0] for p in edge]
        self.assertLess(max(us) - min(us), 1.0)
        self.assertAlmostEqual(us[40], 20, delta=1)

    def test_it_settles_on_the_platforms_where_the_track_swings_about(self):
        edge = lambda r: [(R - r * math.cos(a / 100), r * math.sin(a / 100)) for a in range(-40, 41)]
        plat = edge(R - 10) + edge(R + 10)[::-1]
        off = lambda sp: bend.off_straight([bend.unbend(sp, *p) for p in plat])
        swung = bend.spine([(x + 8 * math.sin(y / 60), y) for x, y in arc], -230, 230)
        self.assertLess(off(bend.settle(swung, [plat])), off(swung) / 2)

    def test_past_its_ends_it_runs_on_straight(self):
        (x0, y0), (x1, y1), (x2, y2) = (bend.bent(self.b, 0, v) for v in (400, 500, 600))
        self.assertAlmostEqual(x2 - x1, x1 - x0, places=6)
        self.assertAlmostEqual(math.hypot(x1 - x0, y1 - y0), 100, places=6)

    def test_how_far_an_outline_bends(self):
        ring = lambda r: [(r * -math.cos(a / 40) + R, r * math.sin(a / 40)) for a in range(-16, 17)]
        self.assertGreater(bend.off_straight(ring(590) + ring(610)[::-1]), 30)
        self.assertLess(bend.off_straight([(0, 0), (20, 0), (20, 500), (0, 500)]), 0.1)


if __name__ == "__main__":
    unittest.main()
