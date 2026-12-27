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


if __name__ == "__main__":
    unittest.main()
