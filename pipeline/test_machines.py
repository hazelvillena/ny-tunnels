import unittest
import fare, machines, rules

mz = {"id": "mz", "kind": "mezzanine", "rect": [0, 0, 60, 36], "z": -15, "fare": [{"axis": "u", "at": 18, "from": 1, "devices": []}]}
pl = {"id": "p", "kind": "platform", "rect": [20, -200, 40, 300], "z": -28, "edge": ["u0", "u1"]}
down = {"id": "st", "kind": "stair", "line": "a", "name": "Stair down", "rect": [27, 36, 33, 60], "ramp": {"axis": "v", "z0": -15, "z1": -28}, "src": ["est"]}
esc = lambda code, said: {"code": code, "kind": "escalator", "serving": said, "xy": [30, 40]}
lift = lambda code, *links: {"code": code, "kind": "elevator", "links": list(links), "xy": [30, 10], "serving": ""}
here = lambda x, y: (x, y)


def drawn(recs, rooms=(mz, pl, down)):
    rooms = [dict(r) for r in rooms]
    return rooms, *machines.draw(rooms, recs, here, {"mz": 1})


class Escalators(unittest.TestCase):
    def test_one_runs_beside_the_stair_between_the_same_floors(self):
        rooms, _, lint = drawn([esc("ES1", "platform to mezzanine for street")])
        got = [r for r in rooms if r.get("ramp")]
        self.assertEqual(sorted(r["kind"] for r in got), ["escalator", "stair"])
        self.assertFalse(machines.overlap(got[0]["rect"], got[1]["rect"]))
        self.assertTrue(all(20 <= r["rect"][0] and r["rect"][2] <= 40 for r in got))
        self.assertEqual(next(r for r in got if r["kind"] == "escalator")["code"], "ES1")
        self.assertEqual(lint, [])

    def test_a_narrow_platform_has_the_escalator_in_the_stair_s_place(self):
        rooms, _, _ = drawn([esc("ES1", "platform to mezzanine")], (mz, {**pl, "rect": [24, -200, 36, 300]}, down))
        self.assertEqual([r["kind"] for r in rooms if r.get("ramp")], ["escalator"])

    def test_no_record_no_escalator(self):
        self.assertNotIn("escalator", [r["kind"] for r in drawn([])[0]])

    def test_one_between_floors_not_drawn_is_said(self):
        self.assertIn("ES1", drawn([esc("ES1", "upper mezzanine to lower mezzanine")])[2][0])


class Inclined(unittest.TestCase):
    """34 St-Hudson Yards: two elevators run down the slope beside the escalators."""
    hi = {"id": "mz", "kind": "mezzanine", "line": "a", "rect": [0, 0, 40, 36], "z": -30, "hall": 0}
    lo = {"id": "low", "kind": "mezzanine", "line": "a", "rect": [0, -250, 40, 0], "z": -110, "hall": 1}
    bank = [{"id": f"es{i}", "kind": "escalator", "line": "a", "rect": [9 + 7 * i, -145, 15 + 7 * i, 0], "ramp": {"axis": "v", "z0": -110, "z1": -30}} for i in range(3)]
    recs = [{**lift(c, "upper mezzanine", "lower mezzanine"), "incline": 27} for c in ("EL1", "EL2")]

    def run_(self, width=40):
        rooms, lint = [dict(r) for r in ({**self.hi, "rect": [0, 0, width, 36]}, self.lo, *self.bank)], []
        machines.inclined(rooms, self.recs, [{"upper mezzanine"}, {"lower mezzanine"}], lint)
        return rooms, lint

    def test_each_stands_beside_the_escalators_at_its_own_angle(self):
        rooms, lint = self.run_()
        ramps = [r for r in rooms if r.get("ramp")]
        got = [r for r in ramps if r["kind"] == "ramp"]
        self.assertEqual((lint, [r["code"] for r in got]), ([], ["EL1", "EL2"]))
        for r in got:
            self.assertEqual(r["rect"][3], 0)  # from the upper hall's edge
            self.assertAlmostEqual(80 / (r["rect"][3] - r["rect"][1]), 0.5095, places=2)  # tan 27
        self.assertFalse(any(machines.overlap(a["rect"], b["rect"]) for i, a in enumerate(ramps) for b in ramps[:i]))
        self.assertTrue(all(0 <= r["rect"][0] and r["rect"][2] <= 40 for r in ramps))

    def test_no_room_is_said(self):
        rooms, lint = self.run_(30)
        self.assertEqual((len(lint), len(rooms)), (2, 5))


class TwoClimbs(unittest.TestCase):
    """Smith-9 Sts: the street's escalators end on a landing, and as many more go on from it to the hall."""
    hall = {"id": "mz", "kind": "mezzanine", "line": "a", "rect": [0, 0, 60, 36], "z": 60}
    up = {"id": "e0", "kind": "stair", "line": "a", "name": "Street stair 1", "entrance": 0, "rect": [30, 36, 36, 160], "ramp": {"axis": "v", "z0": 60, "z1": 0}, "src": ["est"]}
    beside = {**up, "id": "e0-es1", "kind": "escalator", "code": "ES1", "name": "Street escalator 1", "rect": [37, 36, 43, 146]}
    recs = [esc("ES1", "street to intermediate mezzanine"), esc("ES2", "upper mezzanine to intermediate mezzanine")]

    def split(self, recs, at=29):
        rooms = [dict(r) for r in (self.hall, self.up, self.beside)]
        return rooms, machines.two_climbs(rooms, recs, {"intermediate mezzanine": (at, [at], []), "upper mezzanine": (60, [60], [])}, lambda ft: ft * 2)

    def test_each_flight_is_cut_at_the_landing_the_records_name(self):
        rooms, codes = self.split(self.recs)
        self.assertEqual(codes, {"ES2"})
        self.assertEqual(sorted((r["kind"], r.get("code"), r["ramp"]["z0"], r["ramp"]["z1"]) for r in rooms if r.get("ramp") and r["kind"] == "escalator"),
                         [("escalator", "ES1", 29, 0), ("escalator", "ES2", 60, 29)])
        floor = next(r for r in rooms if r["kind"] == "mezzanine" and r["id"] != "mz")
        for r in rooms:
            if r.get("ramp"):
                end = r["rect"][1 if r["ramp"]["z0"] == 29 else 3]
                self.assertTrue(floor["rect"][1] <= end <= floor["rect"][3], r["id"])
        self.assertEqual([r["id"] for r in rooms if "entrance" in r], ["e0", "e0-es1"])

    def test_one_climb_stays_one(self):
        self.assertEqual(len(self.split(self.recs[:1])[0]), 3)
        self.assertEqual(len(self.split(self.recs, at=55)[0]), 3)


class Elevators(unittest.TestCase):
    def test_it_stands_on_every_floor_it_stops_at_clear_of_stairs_and_the_fare_line(self):
        _, lifts, lint = drawn([lift("EL1", "mezzanine_1", "platform")])
        (u, v), z = lifts[0]["at"], lifts[0]["z"]
        self.assertEqual((z, lint), ([-28, -15], []))
        self.assertTrue(20 < u - 3.5 and u + 3.5 < 40 and 18 < v - 3.5 and v + 3.5 < 36)

    def test_one_far_below_another_does_not_push_it_aside(self):
        under = {**pl, "id": "low", "z": -60, "kind": "platform"}
        alone = drawn([lift("EL1", "street", "mezzanine_1")])[1][0]["at"]
        both = {e["code"]: e for e in drawn([lift("EL2", "mezzanine_1", "platform"), lift("EL1", "street", "mezzanine_1")])[1]}
        self.assertNotEqual(both["EL1"]["at"], both["EL2"]["at"])  # they share the hall between: side by side
        shafts = [{"id": "deep", "line": "x", "kind": "mezzanine", "rect": mz["rect"], "z": -45, "hall": 1}, {**under}, {**mz, "hall": 0}]
        named = [{"upper mezzanine"}, {"lower mezzanine"}]
        got = {e["code"]: e["at"] for e in machines.draw([dict(r) for r in shafts], [lift("EL2", "lower mezzanine", "platform"), lift("EL1", "street", "upper mezzanine")], here, {"mz": 1}, named=named)[0]}
        self.assertEqual(got["EL1"], alone)

    def test_it_leaves_the_floor_at_the_turnstiles_to_the_riders(self):
        rooms = [{**mz, "rect": [0, 0, 60, 60], "fare": [{**mz["fare"][0], "devices": [["turnstile", 10]]}]}, {**pl, "rect": [0, -200, 60, 300]}]
        at = lambda dims: machines.draw(rooms, [{**lift("EL1", "mezzanine_1", "platform"), "xy": [15, 20]}], here, {"mz": 1}, dims=dims)[0][0]["at"]
        self.assertGreaterEqual(at({"turnstile": {"dims": {"w": 0.9, "pitch": 2.9}}})[1] - machines.HALF - 18, machines.GATES)

    def test_from_the_street_it_lands_before_the_turnstiles(self):
        _, lifts, _ = drawn([lift("EL1", "street", "mezzanine_1")])
        self.assertLess(lifts[0]["at"][1] + 3.5, 18)
        self.assertEqual(lifts[0]["z"], [-15, 0])

    def test_two_do_not_stand_in_one_place(self):
        _, lifts, _ = drawn([lift("EL1", "mezzanine_1", "platform"), lift("EL2", "mezzanine_1", "platform")])
        self.assertGreater(abs(lifts[0]["at"][0] - lifts[1]["at"][0]) + abs(lifts[0]["at"][1] - lifts[1]["at"][1]), 6)


class Records(unittest.TestCase):
    def test_a_yard_s_freight_elevator_is_not_the_station_s(self):
        self.assertFalse(rules.public({"notes": "Freight Elevator At Jerome Yard"}))
        self.assertTrue(rules.public({"notes": "3 Landings"}))

    def test_a_machine_belongs_to_the_stop_whose_trains_its_words_name(self):
        stops = {"A": ["4", "5", "6"], "B": ["7"]}
        self.assertEqual(rules.stop_of({"serving": "upper mezzanine to 7 platform for 4/5"}, stops, "A"), "B")
        self.assertEqual(rules.stop_of({"serving": "mezzanine to street"}, stops, "A"), "A")

    def test_a_shaft_in_the_floor_off_a_flight_s_end_is_told_whichever_end_it_is(self):
        rooms = [{"id": "hall", "kind": "mezzanine", "rect": [0, 0, 30, 40], "z": -10}, {"id": "s", "kind": "escalator", "rect": [12, -26, 18, 0], "ramp": {"axis": "v", "z0": -23, "z1": -10}}]
        lift = lambda v: [{"at": [15, v], "z": [-23, -10]}]
        self.assertEqual(machines.tight(rooms, lift(7.5)), [("hall", 0, 4.0)])  # 21 St-Queensbridge, at the head of its escalator
        self.assertEqual(machines.tight(rooms, lift(7.5 + 11)), [])

    def test_an_elevator_s_words_give_the_landing_its_record_leaves_out(self):
        self.assertEqual(rules.landings({"kind": "elevator", "links": ["platform"], "serving": "28 St & Park Ave (SW corner) to downtown platform"}), ["street", "platform"])
        self.assertEqual(rules.landings({"kind": "elevator", "links": ["platform"], "serving": "overpass to Manhattan-bound platform"}), ["mezzanine_1", "platform"])


if __name__ == "__main__":
    unittest.main()
