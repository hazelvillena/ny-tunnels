"""python3 -m unittest discover -s pipeline"""
import unittest
import known


class Known(unittest.TestCase):
    def test_a_plan_beats_the_map_and_a_few_mapped_stairs_are_not_a_station(self):
        self.assertEqual(known.ready(4, 40, True), "plan")
        self.assertEqual(known.ready(5, 25, False), "map")
        self.assertEqual(known.ready(4, 3, False), "rule")

    def test_the_two_stations_to_redraw_first(self):
        by = {r["id"]: r for r in known.rows()}
        self.assertEqual((by["602"]["ready"], by["610"]["ready"]), ("plan", "plan"))
        self.assertEqual(by["602"]["curved platforms"], 2)
        self.assertEqual(len(by), 445)


if __name__ == "__main__":
    unittest.main()
