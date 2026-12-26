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
