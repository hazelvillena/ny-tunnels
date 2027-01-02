"""python3 -m unittest discover -s pipeline"""
import json, os, unittest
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

    def test_lines_that_cross_off_their_platforms_lie_a_box_apart(self):
        stop = lambda id_, z, src, x, y, way: {"id": id_, "name": id_, "line": id_, "complex": "1", "z": z, "depth_src": src, "depth_note": "", "x": x, "y": y, "bearing": way}
        z = lambda *stops: (rules.settle(list(stops), [], None), [s["z"] for s in stops])[1]
        self.assertEqual(z(stop("L", -30, "default", 0, 0, 119), stop("F", -40, "default", 160, 325, 29)), [-30, -50])
        self.assertEqual(z(stop("L", -30, "documented", 0, 0, 119), stop("F", -40, "documented", 160, 325, 29)), [-30, -40])  # a known depth stays
        self.assertEqual(z(stop("L", -30, "default", 0, 0, 29), stop("F", -40, "default", 160, 325, 29)), [-30, -40])  # side by side

    def test_a_flight_is_the_stair_its_levels_make_it(self):
        flight = lambda z0, z1, w=6: rules.flight_type(z0, z1, w, 7.34)
        self.assertEqual([flight(0, -17), flight(-30, 0), flight(0, 14), flight(29, 14), flight(-17, -30), flight(-17, -30, 9), flight(-8.7, 7.3)],
                         ["street_stair", "street_stair", "el_stair", "el_stair", "internal_stair", "wide_stair", "internal_stair"])

    def test_a_street_stair_has_the_entrance_its_photo_shows(self):
        lib = library.load()
        self.assertEqual([rules.entrance_type(lib, s) for s in ("A17", "115", "R43", None)], ["dark_canopy", "steel_pylon", "green_railing", "green_railing"])
        self.assertEqual(rules.entrance_type(lib, "A17", "Easement - Street"), "in_building")  # no sidewalk railing indoors

    def test_named_routes(self):
        self.assertEqual(rules.named_routes("Park Pl & Church St (SE corner to E Line access to downtown R/W"), ["E", "R", "W"])
        self.assertEqual(rules.named_routes("Street (SE corner of Jerome Av) to Transfer Mezzanine"), [])

    def test_rises_sum_down_for_a_subway_and_up_for_an_elevated_line(self):
        eq = [{"links": ["street", "mezzanine_1"], "rise_ft": 12.0}, {"links": ["mezzanine_1", "platform"], "rise_ft": 18.0}]
        self.assertEqual(rules.depth_from_rises(cx("Subway", eq))["X01"][0], -30.0)
        self.assertEqual(rules.depth_from_rises(cx("Elevated", eq))["X01"][0], 30.0)

    def stations(self):
        return {s["id"]: s for s in json.load(open(os.path.join(rules.HERE, "..", "web", "public", "data", "system.json")))["stations"]}

    def divisions(self):
        return {sid: s["division"] for sid, s in self.stations().items()}

    def test_a_surveyed_height_is_used_only_where_it_is_clear(self):
        h = rules.surveyed(self.divisions())
        self.assertEqual(h["D33"][0], 14.5)  # rails at 10.7 ft
        self.assertEqual(h["R09"][1], [47.4, 29.4])  # two decks: the survey sees the upper one
        self.assertNotIn("S31", h)
        self.assertFalse(set(library.load()["heights"]["check"]) & set(h))

    def test_a_station_stands_over_the_street_when_it_is_filed_so_or_measured_so(self):
        up = lambda structure, z: rules.raised({"structure": structure, "z": z})
        self.assertEqual([up("Elevated", 30), up("Embankment", 7), up("Open Cut", 14.6), up("At Grade", 7.4), up("Open Cut", -12)], [True, True, True, False, False])
        bank = lambda structure, z: rules.banked({"structure": structure, "z": z})
        self.assertEqual([bank("Elevated", 30), bank("Viaduct", 26), bank("Embankment", 12), bank("Open Cut", 14.6), bank("Open Cut", -12)], [False, False, True, True, False])

    def test_a_station_in_the_open_is_in_a_cut_or_on_the_ground(self):
        lib = library.load()
        at = lambda structure, z, sid="X": rules.open_air({"id": sid, "structure": structure, "z": z}, lib["tunnel"])
        self.assertEqual([at("Open Cut", -20), at("At Grade", 0), at("Open Cut", 14.6), at("Subway", -20), at("Open Cut", -20, "504")], ["open_cut", "at_grade", None, None, None])
        self.assertEqual({rules.WINDSCREEN}, {t["dims"]["windscreen_h"] for t in lib["typology"]["families"]["elevated"]["types"]})

    def test_the_map_holds_every_clear_height(self):
        at = self.stations()
        for sid, (z, _, _) in rules.surveyed(self.divisions()).items():
            self.assertIn(at[sid]["depth_src"], ("survey", "rises", "documented"), sid)
            self.assertLess(abs(at[sid]["z"] - z), 9, sid)  # a record may start from another street corner

    def test_a_record_naming_other_routes_is_ignored(self):
        eq = [{"links": ["street", "platform"], "rise_ft": 13.0, "serving": "street to downtown R/W"}]
        self.assertEqual(rules.depth_from_rises(cx("Subway", eq)), {})

    def test_disagreeing_records_take_the_median_and_say_so(self):
        eq = [{"links": ["street", "platform"], "rise_ft": r} for r in (20.0, 21.0, 30.0)]
        z, note = rules.depth_from_rises(cx("Subway", eq))["X01"]
        self.assertEqual(z, -21.0)
        self.assertIn("disagree by 10 ft", note)

    def test_an_elevator_whose_words_run_from_mezzanine_to_platform_stays_off_the_street(self):
        said = lambda t: rules.landings({"kind": "elevator", "links": ["street", "mezzanine_1", "platform"], "serving": t})
        self.assertEqual(said("mezzanine to uptown A/B/C/D platform"), ["mezzanine_1", "platform"])
        self.assertIn("street", said("footbridge to Manhattan-bound C platform"))
        self.assertIn("street", said("Bedford Av and N 7 St (NE corner) to mezzanine"))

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

    def test_an_island_nobody_has_measured_lies_deep_enough_for_the_hall_over_its_tracks(self):
        stop = lambda i, z, src: {"id": i, "z": z, "depth_src": src, "depth_note": "", "structure": "Subway"}
        stops = [stop("230", -25, "default"), stop("a", -25, "survey"), stop("b", -25, "default"), stop("c", -25, "default")]
        facts = {"230": {"platform": "1 island"}, "a": {"platform": "1 island"}, "b": {"platform": "2 side"}, "c": {"platform": "1 island", "fare": "platform level"}}
        self.assertEqual(rules.halls_over(stops, facts), ["230"])
        self.assertEqual((stops[0]["z"], stops[0]["depth_src"]), (-rules.MEZZ, "estimated"))


class Halls(unittest.TestCase):
    """What the machines' records say of the halls between the street and the platforms."""
    here = cx("Subway", [{"kind": "escalator", "rise_ft": 20.0, "serving": "street to upper mezzanine"}, {"kind": "escalator", "rise_ft": 20.5, "serving": "upper mezzanine to lower mezzanine"},
                         {"kind": "escalator", "rise_ft": 22.0, "serving": "lower mezzanine to platform"}])

    def test_halls_lie_where_the_rises_put_them(self):
        at = lambda name, top: (rules.hall_level(self.here, "X01", {name}, top) or [None])[0]
        self.assertEqual([at("upper mezzanine", -62.5), at("lower mezzanine", -62.5), at("central mezzanine", -62.5)], [-20, -40.5, None])
        self.assertIsNone(at("lower mezzanine", -45))  # no room over the platform

    def test_most_of_the_readings_decide(self):
        self.assertTrue(rules.agree([20, 20.5, 60]))
        self.assertFalse(rules.agree([10, 30, 50, 70]))


if __name__ == "__main__":
    unittest.main()
