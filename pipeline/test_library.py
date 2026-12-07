import copy, unittest
import library


class ReviewTest(unittest.TestCase):
    """A type nobody has checked by eye fails the library check (docs/typology-protocol.md section 3)."""

    def test_unreviewed_type_fails(self):
        lib = copy.deepcopy(library.load())
        self.assertEqual(library.check(lib), [])
        t = lib["typology"]["families"]["escalator"]["types"][0]
        t["review"]["against"] = "note"  # it has a photo, so a note-only check is not enough
        del lib["typology"]["families"]["bin"]["types"][0]["review"]
        errs = library.check(lib)
        self.assertIn("typology.escalator.escalator: no review against its photo", errs)
        self.assertIn("typology.bin.platform_bin: no review against its photo", errs)


if __name__ == "__main__":
    unittest.main()
