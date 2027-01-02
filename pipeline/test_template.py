"""The station templates against what Wikipedia says of each drafted station (python3 -m unittest discover -s pipeline)."""
import glob, json, os, unittest
import library, template

HERE = os.path.dirname(os.path.abspath(__file__))
HAVE = os.path.exists(os.path.join(template.OPEN, "complexes", "344.json"))


@unittest.skipUnless(HAVE, "open data not fetched")
class Drafts(unittest.TestCase):
    def kinds(self, lay):
        return [r["kind"] for r in lay["rooms"]]

    def test_stacked_levels_get_express_tracks_and_a_platform_level_fare_room(self):
        lay = template.draft("344", "t")  # Kingston Av: two levels, express beside each local, fare control on the upper level
        self.assertEqual(len(lay["tracks"]), 4)
        self.assertEqual(sum(1 for t in lay["tracks"] if t.get("through")), 2)
        fare = [r for r in lay["rooms"] if r.get("fare")]
        self.assertEqual({r["z"] for r in fare}, {max(r["z"] for r in lay["rooms"] if r["kind"] == "platform")})

    def test_elevated_side_platforms_hold_the_middle_track(self):
        lay = template.draft("95", "t")  # Gates Av: three tracks, the middle one not in regular service
        self.assertEqual(lay["lines"]["jz"]["structure"], "elevated")
        self.assertEqual([bool(t.get("through")) for t in lay["tracks"]], [False, True, False])
        mz = next(r for r in lay["rooms"] if r["kind"] == "mezzanine")
        self.assertTrue(0 < mz["z"] < min(r["z"] for r in lay["rooms"] if r["kind"] == "platform"))

    def test_a_bank_of_earth_carries_a_line_measured_above_the_street(self):
        lay = template.draft("49", "t")  # Avenue J: filed as open cut, rails 10.7 ft above the street
        self.assertEqual((lay["lines"]["q"]["structure"], lay["lines"]["q"]["el"]), ("elevated", "embankment"))
        house = next(r for r in lay["rooms"] if r["kind"] == "mezzanine")  # its hall is at street level, in the bank
        self.assertEqual(house["z"], 0)
        self.assertLess(house["ceil"], min(r["z"] for r in lay["rooms"] if r["kind"] == "platform"))
        self.assertEqual({r["ramp"]["z0"] == 0 or r["ramp"]["z1"] == 0 for r in lay["rooms"] if r.get("ramp")}, {True})

    def test_a_shallow_stop_has_the_mezzanine_its_records_give(self):
        lay = template.draft("601", "t", "132")  # 14 St (1 2 3): EL616 climbs 10 ft 5 in from platform to mezzanine
        z = max(r["z"] for r in lay["rooms"] if r["kind"] == "platform")
        self.assertEqual({round(r["z"] - z, 1) for r in lay["rooms"] if r["kind"] == "mezzanine"}, {10.4})

    def test_elevators_from_a_deep_house_land_in_a_hall_over_the_platforms(self):
        for oid in ("145", "300"):  # 190 St, 191 St: elevators and no stair for riders between the street and the hall below
            lay = template.draft(oid, "t")
            plat = max(r["z"] for r in lay["rooms"] if r["kind"] == "platform")
            hall = next(r for r in lay["rooms"] if r["kind"] == "mezzanine" and r["z"] < 0)
            self.assertEqual(round(hall["z"] - plat), 13)
            self.assertTrue(hall["fare"])
            self.assertTrue(all(e["z"] == [hall["z"], 0] for e in lay["equipment"]), oid)
            self.assertLess(max(abs(r["ramp"]["z1"] - r["ramp"]["z0"]) for r in lay["rooms"] if r.get("ramp")), template.CLIMB)

    def test_a_passage_from_the_lower_hall_reaches_a_far_entrance(self):
        lay = template.draft("145", "t")  # 190 St: Bennett Avenue, at the foot of the hill
        way = next(r for r in lay["rooms"] if r["kind"] == "passage")
        self.assertEqual((way["entrance"], way["z"]), (0, next(r["ramp"]["z1"] for r in lay["rooms"] if r["kind"] == "ramp")))

    def test_a_house_beside_a_terminal_at_grade_is_not_under_its_platforms(self):
        lay = template.draft("138", "t")  # Canarsie-Rockaway Pkwy: rails 1 ft over the street
        plats = [r for r in lay["rooms"] if r["kind"] == "platform"]
        self.assertFalse([r["id"] for r in lay["rooms"] if r["kind"] == "mezzanine" for p in plats if template.overlap(r["rect"], p["rect"])])

    def test_a_ramp_climbs_to_the_street_at_the_foot_of_the_hill(self):
        rooms = {r["id"]: r for r in template.draft("145", "t")["rooms"]}
        hill = library.load()["heights"]["hills"]["A05"]["0"]
        ramp, hall = next(r for r in rooms.values() if r["kind"] == "ramp"), rooms["a-low"]
        self.assertEqual(ramp["ramp"]["z0"], hall["z"])
        self.assertAlmostEqual(ramp["ramp"]["z1"], hill[-1][1] - hill[0][1], places=1)

    def test_a_fare_hall_lies_beside_its_own_platform(self):
        rooms = template.draft("197", "t")["rooms"]
        plats = [r["rect"] for r in rooms if r["kind"] == "platform"]
        for h in (r["rect"] for r in rooms if r["kind"] == "mezzanine"):
            self.assertTrue(any(min(h[3], p[3]) - max(h[1], p[1]) >= 17.9 and min(abs(h[2] - p[0]), abs(h[0] - p[2])) < 0.1 for p in plats))

    def test_station_house_is_the_entrance(self):
        lay = template.draft("189", "t")  # Grant Av: one street-level station house over the island
        house = next(r for r in lay["rooms"] if r["kind"] == "mezzanine")
        self.assertEqual((house["z"], house.get("entrance")), (0, 0))

    def test_mezzanine_sits_where_the_entrances_are(self):
        lay = template.draft("37", "t")  # 77 St: the fare control is at 77 St, not at the platform ends
        mz = next(r for r in lay["rooms"] if r["kind"] == "mezzanine")
        ents = [r for r in lay["rooms"] if r.get("entrance") is not None]
        self.assertTrue(all(mz["rect"][1] <= (e["rect"][1] + e["rect"][3]) / 2 <= mz["rect"][3] for e in ents))

    def test_express_stop_gets_two_islands(self):
        lay = template.draft("313", "t")  # 72 St: the 2 3 skip 79 St, so two islands, locals outside, all four stop
        self.assertEqual(lay["template"], "express")
        self.assertEqual((len(lay["tracks"]), sum("express" in t for t in lay["tracks"])), (4, 0))

    def test_local_stop_on_an_express_line_gets_the_express_tracks(self):
        lay = template.draft("10", "t")  # 49 St: the Q passes on the two middle tracks
        self.assertEqual([("express" in t) for t in lay["tracks"]], [False, True, True, False])

    def test_the_station_file_wins(self):
        lay = template.draft("231", "grand-st-bd")  # Grand St: D skips DeKalb, yet two side platforms and two tracks
        self.assertEqual((lay["template"], len(lay["tracks"])), ("side", 2))

    def test_platforms_lie_at_the_depth_the_map_gives(self):
        system, off = {s["id"]: s for s in json.load(open(os.path.join(template.OPEN, "..", "system.json")))["stations"]}, []
        for p in glob.glob(os.path.join(template.HERE, "complexes", "*.layout.json")):
            lay = json.load(open(p))
            for line, l in lay["lines"].items():
                st, at = system.get(l.get("stop")), [r["z"] for r in lay["rooms"] if r["kind"] == "platform" and r.get("line") == line]
                if st and at and min(abs(z - st["z"]) for z in at) >= 1:  # (a second level lies where the template puts it)
                    off.append((os.path.basename(p), line, at, st["z"]))
        self.assertEqual(off, [])

    def test_escalators_climb_what_their_records_say(self):
        """Stations whose every hall is on record: Bowling Green, Smith-9 Sts and 34 St-Hudson Yards."""
        rise = {e["code"]: e.get("rise_ft") for c in ("414", "238", "471") for e in json.load(open(os.path.join(template.OPEN, "complexes", f"{c}.json")))["equipment"]}
        for lid, n in (("bowling-green-45", 1), ("smith-9-sts-fg", 6), ("34-st-hudson-yards-7", 12)):
            rooms = [r for r in json.load(open(os.path.join(template.HERE, "complexes", f"{lid}.layout.json")))["rooms"] if r["kind"] == "escalator"]
            self.assertGreaterEqual(len(rooms), n)
            short = {r["code"] for r in rooms if rise[r["code"]] and abs(abs(r["ramp"]["z1"] - r["ramp"]["z0"]) - rise[r["code"]]) > 3}
            self.assertLessEqual(short, {"ES626", "ES633", "ES634"}, lid)  # filed at 12 and 28 ft, beside others of 30 and 82 between the same floors

    def test_every_layout_matches_its_station_file(self):
        lib, bad = library.load(), []
        for f in glob.glob(os.path.join(HERE, "complexes", "*.layout.json")):
            lay = json.load(open(f))  # a hub's stations share the hub's file
            facts = os.path.join(library.ROOT, "stations", f"{lay.get('hub', lay)['id']}.json")
            if os.path.exists(facts):
                bad += [f"{lay['id']}: {w}" for w in library.lint(lib, lay, json.load(open(facts))) if w.startswith("tracks:")]
        self.assertEqual(bad, [])


if __name__ == "__main__":
    unittest.main()
