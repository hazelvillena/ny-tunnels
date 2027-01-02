"""python3 -m unittest discover -s pipeline/fetch -p 'test_*.py'"""
import os, sys, unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fetch
import normalize as n


class Rise(unittest.TestCase):
    def test_formats_in_the_mta_inventory(self):
        self.assertEqual(n.rise_ft("27'"), 27)
        self.assertAlmostEqual(n.rise_ft("78' 6 1/4in"), 78 + 6.25 / 12, places=2)
        self.assertAlmostEqual(n.rise_ft("25'11 3/4"), 25.98, places=2)  # the unit left out
        self.assertAlmostEqual(n.rise_ft("10'-3in"), 10.25, places=2)
        self.assertAlmostEqual(n.rise_ft("15' - 8in"), 15 + 8 / 12, places=2)
        self.assertAlmostEqual(n.rise_ft("21' 6-1/8in"), 21 + 6.125 / 12, places=2)
        self.assertAlmostEqual(n.rise_ft("12' 3/4in"), 12 + 0.75 / 12, places=2)
        # millimetres first: the feet beside them are typed by hand, and at 96 St two of them differ for one length
        self.assertAlmostEqual(n.rise_ft("24,892 mm (81' 8in)"), 81.67, places=2)
        self.assertAlmostEqual(n.rise_ft("5137mm (16'  6 1/2in)"), 16.85, places=2)
        self.assertAlmostEqual(n.rise_ft("172\u20199\u201d"), 172.75, places=2)
        self.assertAlmostEqual(n.rise_ft("20\u2019 \xa06 13/16\u201d"), 20.57, places=2)
        self.assertAlmostEqual(n.rise_ft("20 feet 8 1/4 inch"), 20.69, places=2)
        self.assertAlmostEqual(n.rise_ft("38-11 5/8in"), 38.97, places=2)
        self.assertEqual([n.rise_ft(t) for t in ("83.3", "29.35 ft", "30ft")], [83.3, 29.35, 30])
        self.assertEqual([n.rise_ft(t) for t in ("100", "10in - 2 3/8in", "10in- 2in")], [None] * 3)  # no unit, or the wrong one: not guessed at
        self.assertIsNone(n.rise_ft(""))
        self.assertIsNone(n.rise_ft("unknown"))


class Ids(unittest.TestCase):
    def test_zero_padded_mrns_match(self):
        self.assertEqual(n.mrn("088"), "88")
        self.assertEqual(n.mrn(" 628 "), "628")
        self.assertEqual(n.mrn(None), "")


class Tracks(unittest.TestCase):
    def test_a_way_joins_each_complex_it_passes_once_with_its_tags(self):
        recs = {"1": {"osm_tracks": []}, "2": {"osm_tracks": []}}
        way = {"id": 7, "tags": {"railway": "subway", "tunnel": "yes", "service": "crossover"},
               "geometry": [{"lat": 40.71, "lon": -74.008 + i * 0.001} for i in range(30)]}
        n.attach_tracks(recs, [("1", n.xy(40.71, -74.0)), ("1", n.xy(40.7101, -74.0)), ("2", n.xy(40.75, -74.0))], [way])
        self.assertEqual(len(recs["1"]["osm_tracks"]), 1)
        self.assertEqual(recs["2"]["osm_tracks"], [])
        t = recs["1"]["osm_tracks"][0]
        self.assertEqual((t["osm_id"], t["tunnel"], t["service"]), ("way/7", "yes", "crossover"))
        self.assertNotIn("railway", t)
        self.assertLess(len(t["pts"]), 30)


class Geometry(unittest.TestCase):
    def test_point_in_ring(self):
        sq = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]
        self.assertTrue(n.point_in_ring(5, 5, sq))
        self.assertFalse(n.point_in_ring(15, 5, sq))

    def test_frame_matches_build_system(self):
        self.assertEqual(n.xy(40.71, -74.008), [0.0, 0.0])
        x, y = n.xy(40.711, -74.007)
        self.assertAlmostEqual(y, 364, places=0)
        self.assertGreater(x, 270)

    def test_compact_drops_empty(self):
        self.assertEqual(n.compact({"a": None, "b": [], "c": {"d": ""}, "e": 0}), {"c": {}, "e": 0})


class Fetch(unittest.TestCase):
    def test_since_rolls_forward(self):
        w = fetch.expand("month >= '{since:0}'")
        self.assertEqual(w, f"month >= '{fetch.TODAY.isoformat()}'")

    def test_registry_is_complete(self):
        import json
        reg = json.load(open(fetch.REGISTRY))
        ids = [s["id"] for s in reg["sources"]]
        self.assertEqual(len(ids), len(set(ids)))
        for s in reg["sources"]:
            for k in ("id", "title", "publisher", "license", "kind", "url", "out", "every_days", "used_for"):
                self.assertIn(k, s, f"{s.get('id')} lacks {k}")


if __name__ == "__main__":
    unittest.main()
