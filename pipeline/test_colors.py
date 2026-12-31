import unittest
import library, rules, station_colors as sc


class Colors(unittest.TestCase):
    def test_reads_a_station_s_colours(self):
        got = sc.colours('Both platforms have an orange trim line with a black border and name tablets reading "155TH ST." in white '
                         'lettering on a black background. Dark blue i-beam columns run along both platforms, alternating ones having '
                         'the standard black name plate.')
        self.assertEqual(got, {"trim": "orange", "border": "black", "letters": "white", "tablet": "black", "columns": "dark blue"})

    def test_what_was_once_is_not_what_is(self):
        self.assertEqual(sc.colours("The cast-iron columns were originally painted yellow."), {})

    def test_every_word_has_a_shade(self):
        lib = library.load()
        for stop, c in lib["colors"].items():
            for part, words in c.items():
                if part not in ("name", "src"):
                    self.assertRegex(library.shade(words) or "", "^#[0-9a-f]{6}$", f"{stop} {part}: {words}")

    def test_a_guess_never_covers_a_canopy(self):
        self.assertEqual(rules.paint({}, "#8e5c33", True, {"windscreen": "beige", "frame": "green"})["canopy"][0], "silver")

    def test_a_photo_fills_what_the_article_leaves_out(self):
        got = rules.paint({"columns": "red"}, "#8e5c33", False, {}, {"columns": "blue", "trim": "olive"})
        self.assertEqual((got["columns"][0], got["trim"][0], got["border"][0]), ("red", "olive", "black"))
        self.assertEqual(rules.paint({"trim": "gold"}, "#8e5c33", False, {}, {"tablet": "blue"})["tablet"][0], "black")

    def test_a_name_can_be_read_on_its_tablet(self):
        pair = lambda said, seen={}: tuple(rules.paint(said, "#8e5c33", False, {}, seen)[k][0] for k in ("letters", "tablet"))
        self.assertEqual(pair({}), ("white", "black"))
        self.assertEqual(pair({"trim": "green", "letters": "black"}), ("black", "white"))  # Wall St
        self.assertEqual(pair({}, {"tablet": "gold"}), ("black", "gold"))                   # Canal St
        self.assertEqual(pair({"letters": "white", "tablet": "yellow"}), ("white", "yellow"))  # an article outranks the rule
        self.assertNotIn("letters", sc.colours('Signs have black lettering. The name reads in letters on a black background.'))

    def test_a_floor_is_the_station_s_own_or_concrete(self):
        self.assertEqual(rules.floor({"floor": "tile", "color": "rose", "panel": "tan", "photo": "File:x"}, False)[:3], ("tile", "rose", "tan"))
        self.assertEqual(rules.floor({}, True)[:2], ("concrete", "grey"))


if __name__ == "__main__":
    unittest.main()
