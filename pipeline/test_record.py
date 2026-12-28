import json
import os
import unittest

import build_record as B


class Record(unittest.TestCase):
    def test_what_counts(self):
        st = [{"id": "A", "complex": "1", "depth_src": "documented"}, {"id": "B", "complex": "2", "depth_src": "default"}]
        got = B.record(st, [{"complex": "1", "stations": {}}], {"A": {"name": "x", "src": "y"}, "B": {"name": "x", "trim": "blue", "src": "y"}})
        self.assertEqual(got, {"layout": ["A"], "colours": ["B"], "depth": ["A"]})

    def test_the_app_has_the_latest(self):
        import glob
        files = [B.load(p) for p in sorted(glob.glob(os.path.join(B.ROOT, "library", "stations", "*.json")))]
        want = B.record(B.load("web", "public", "data", "system.json")["stations"], files, B.load("library", "colors.json"))
        self.assertEqual(B.load("web", "public", "data", "record.json"), json.loads(json.dumps(want)), "run pipeline/build_record.py")


if __name__ == "__main__":
    unittest.main()
