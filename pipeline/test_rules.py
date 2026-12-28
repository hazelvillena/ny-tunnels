"""python3 -m unittest discover -s pipeline"""
import unittest
import library
import rules


def cx(structure, equipment):
    return {"stops": [{"station_mrn": "1", "gtfs_stop_id": "X01", "routes": ["A", "C"], "structure": structure}],
            "equipment": [{"station_mrn": "1", "code": f"EL{i}", **e} for i, e in enumerate(equipment)]}


class Rules(unittest.TestCase):
    def test_a_roof_is_what_its_line_was_built_with(self):
        lib = library.load()["tunnel"]
        kind = lambda **line: (rules.roof(line, lib) or {}).get("kind")
        self.assertEqual([kind(stop="R42"), kind(stop="112"), kind(stop="110"), kind(stop="R42", structure="elevated")], ["jack", "vault", "flat", None])

    def test_named_routes(self):
        self.assertEqual(rules.named_routes("Park Pl & Church St (SE corner to E Line access to downtown R/W"), ["E", "R", "W"])
        self.assertEqual(rules.named_routes("Street (SE corner of Jerome Av) to Transfer Mezzanine"), [])

    def test_rises_sum_down_for_a_subway_and_up_for_an_elevated_line(self):
        eq = [{"links": ["street", "mezzanine_1"], "rise_ft": 12.0}, {"links": ["mezzanine_1", "platform"], "rise_ft": 18.0}]
        self.assertEqual(rules.depth_from_rises(cx("Subway", eq))["X01"][0], -30.0)
        self.assertEqual(rules.depth_from_rises(cx("Elevated", eq))["X01"][0], 30.0)

    def test_a_record_naming_other_routes_is_ignored(self):
        eq = [{"links": ["street", "platform"], "rise_ft": 13.0, "serving": "street to downtown R/W"}]
        self.assertEqual(rules.depth_from_rises(cx("Subway", eq)), {})

    def test_disagreeing_records_take_the_median_and_say_so(self):
        eq = [{"links": ["street", "platform"], "rise_ft": r} for r in (20.0, 21.0, 30.0)]
        z, note = rules.depth_from_rises(cx("Subway", eq))["X01"]
        self.assertEqual(z, -21.0)
        self.assertIn("disagree by 10 ft", note)

    def test_an_escalators_landings_are_read_from_what_it_serves(self):
        said = lambda t: rules.landings({"kind": "escalator", "serving": t})
        self.assertEqual(said("mezzanine to 21 St & 41 Ave (NE corner)"), ["mezzanine_1", "street"])
        self.assertEqual(said("Jamaica 179 St-bound platform to mezzanine"), ["platform", "mezzanine_1"])
        self.assertEqual(said("upper mezzanine (41 St & 7 Ave) to 7 platform for service in both directions"), ["upper mezzanine", "platform"])
        self.assertEqual(said("central mezzanine above 7 platform to main mezzanine for access to street and 4/5/6/S service"), ["central mezzanine", "mezzanine_1"])
        self.assertEqual(said("downtown 4/5 platform to downtown 6 platform"), [])

    def test_escalator_rises_reach_a_platform_no_elevator_does(self):
        eq = [{"kind": "escalator", "serving": "Parsons Blvd & Archer Ave (SW corner) to mezzanine", "rise_ft": 18.0},
              {"kind": "escalator", "serving": "platform to mezzanine for street", "rise_ft": 11.0}]
        self.assertEqual(rules.depth_from_rises(cx("Subway", eq))["X01"][0], -29.0)

    def test_track_follows_its_shape(self):
        t = {"axis": "v", "at": 6.5, "range": [0, 500]}
        self.assertEqual(rules.track_src(t, [[(0, -100), (0, 600)]])["class"], "derived")
        self.assertEqual(rules.track_src(t, [[(80, -100), (80, 600)]])["class"], "estimated")
        self.assertIn("not in the subway GTFS", rules.track_src(t, [])["note"])

    def test_platform_length(self):
        self.assertEqual(rules.platform_length(602, 604)[:2], (604, "derived"))
        self.assertEqual(rules.platform_length(602)[:2], (612, "estimated"))


if __name__ == "__main__":
    unittest.main()
