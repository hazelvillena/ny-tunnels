import unittest

try:
    import build_ground as bg
except ImportError:  # shapely is only on the machine that refreshes the ground
    bg = None


@unittest.skipUnless(bg, "needs shapely")
class Ground(unittest.TestCase):
    def test_steps_drop_points_that_round_away(self):
        self.assertEqual(bg.steps([(0, 0), (1, 1), (40, 0), (40, 80)]), [0, 0, 10, 0, 0, 20])

    def test_a_street_in_pieces_is_one_line_at_its_usual_width(self):
        piece = lambda a, b, ft: {"properties": {"rw_type": "1", "streetwidth": ft, "full_street_name": "BEDFORD AVE", "boroughcode": "3"},
                                  "geometry": {"type": "MultiLineString", "coordinates": [[[-73.96 + a, 40.71], [-73.96 + b, 40.71]]]}}
        wide, side = bg.streets([piece(0, .001, "34"), piece(.001, .002, "34"), piece(.002, .003, None)])
        self.assertEqual((len(wide), len(side), side[0][0]), (0, 1, 34))


if __name__ == "__main__":
    unittest.main()
