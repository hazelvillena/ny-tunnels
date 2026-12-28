"""python3 -m unittest discover -s pipeline/fetch -p 'test_*.py'"""
import os, sys, unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import interiors as i
import normalize as n

way = lambda id_, pts, **tags: {"type": "way", "id": id_, "tags": tags, "geometry": [{"lat": 40.71 + y / 364000, "lon": -74.008 + x / n.FT_PER_DEG_LON} for x, y in pts]}


class Levels(unittest.TestCase):
    def test_a_flight_joins_the_levels_its_tag_names(self):
        self.assertEqual(i.levels({"level": "-2;-1"}), [-2, -1])
        self.assertEqual(i.levels({"level": "-1-0"}), [-1, 0])
        self.assertEqual(i.levels({"layer": "-1"}), [])

    def test_street_stairs_and_building_stairs_are_not_station_stairs(self):
        self.assertFalse(i.inside({"highway": "steps", "incline": "up"}))
        self.assertFalse(i.inside({"highway": "steps", "level": "0;1"}))
        self.assertTrue(i.inside({"highway": "steps", "level": "-1;0"}))
        self.assertTrue(i.inside({"highway": "steps", "tunnel": "yes"}))


class Attach(unittest.TestCase):
    cx = {"id": "1", "structure": "Subway", "osm_platforms": [{"osm_id": "way/1", "level": "-2", "pts": [[0, 0], [20, 0], [20, 500], [0, 500]]}]}

    def test_a_flight_joins_the_station_it_is_in_and_the_platform_it_lands_on(self):
        got = i.attach([self.cx], [way(7, [(10, 100), (10, 120)], highway="steps", level="-2;-1", conveying="yes"),
                                   way(8, [(10, 200), (10, 220)], highway="steps", level="-1;0"),
                                   way(9, [(5000, 0), (5000, 20)], highway="steps", level="-2;-1")])["1"]
        self.assertEqual([(f["osm_id"], f["kind"], f.get("platforms")) for f in got], [("way/7", "escalator", ["way/1"]), ("way/8", "stair", None)])

    def test_a_flight_below_ground_lands_where_it_lies_whatever_its_level_tag(self):
        got = i.attach([self.cx], [way(7, [(10, 100), (10, 120)], highway="steps", level="-4;-3")])["1"]
        self.assertEqual(got[0]["platforms"], ["way/1"])

    def test_a_corridor_is_a_walk(self):
        got = i.attach([self.cx], [way(7, [(0, 100), (90, 120)], highway="corridor", level="-1", width="3")])["1"]
        self.assertEqual((got[0]["kind"], got[0]["width_ft"]), ("walk", 9.8))


if __name__ == "__main__":
    unittest.main()
