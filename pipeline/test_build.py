"""python3 -m unittest discover -s pipeline"""
import unittest
from build_complex import register


class Registry(unittest.TestCase):
    def test_a_rebuilt_complex_keeps_its_place(self):
        cs = [{"id": "fulton"}, {"id": "b"}]
        self.assertEqual([c["id"] for c in register(cs, {"id": "fulton", "x": 1})], ["fulton", "b"])
        self.assertEqual(register(cs, {"id": "fulton", "x": 1})[0]["x"], 1)
        self.assertEqual([c["id"] for c in register(cs, {"id": "c"})], ["fulton", "b", "c"])
