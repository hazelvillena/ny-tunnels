import json, os, unittest
import audit

DIMS = {"turnstile": {"dims": {"pitch": 2.9, "w": 0.9}}, "emergency_gate": {"dims": {"w": 4.0}}, "railing": {"dims": {}}}


def spec(rooms, tracks=(), entrances=(), equipment=()):
    base = {"src": {"class": "estimated", "refs": []}, "line": "a"}
    return {"id": "x", "types": {"fare_control": DIMS}, "rooms": [{**base, **r} for r in rooms], "tracks": list(tracks), "shells": [],
            "entrances": list(entrances), "equipment": list(equipment), "stops": {"a": {"stop": "S1"}}, "frame": {"origin": [0, 0], "bearing_deg": 0}}


def hall(**more):
    return {"id": "mz", "kind": "mezzanine", "rect": [0, 0, 40, 36], "z": -15, "ceil": 9, **more}


ROW = {"axis": "u", "at": 18, "from": 1, "devices": [["turnstile", 3], ["emergency_gate", 1]]}
flight = lambda id_, v0, v1, z0, z1, u=10, kind="stair": {"id": id_, "kind": kind, "rect": [u, v0, u + 6, v1], "ramp": {"axis": "v", "z0": z0, "z1": z1}}
found = lambda s, **kw: {k for k, _ in audit.faults(s, **kw)}


class Faults(unittest.TestCase):
    def test_a_row_someone_can_walk_round_is_open(self):
        self.assertIn("open_fare", found(spec([hall(fare=[ROW])])))

    def test_a_row_railed_to_both_walls_is_shut(self):
        self.assertNotIn("open_fare", found(spec([hall(fare=[{**ROW, "rail": [[0, 1], [15.2, 40]]}])])))

    def test_no_way_from_the_street_to_the_trains_misses_the_turnstiles(self):
        shut, up = hall(fare=[{**ROW, "rail": [[0, 1], [15.2, 40]]}]), {**flight("e0", -20, 0, 0, -15), "entrance": 0}
        self.assertIn("wrong_side", found(spec([shut, up, flight("st", -30, 0, -28, -15, u=25)])))
        self.assertIn("wrong_side", found(spec([hall(fare=[ROW]), up, flight("st", 36, 66, -15, -28, u=25)])))
        self.assertNotIn("wrong_side", found(spec([shut, up, flight("st", 36, 66, -15, -28, u=25)])))

    def test_a_stair_to_the_street_side_of_the_next_hall_misses_no_turnstiles(self):
        """Bowling Green: escalators from one ticket hall, before its turnstiles, to another, before its own."""
        shut, up = hall(fare=[{**ROW, "rail": [[0, 1], [15.2, 40]]}]), {**flight("e0", -20, 0, 0, -15), "entrance": 0}
        down = flight("st", -30, 0, -28, -15, u=25)
        low = lambda at: hall(id="low", z=-28, rect=[0, -66, 40, -30], fare=[{**ROW, "at": at, "rail": [[0, 1], [15.2, 40]]}])
        train = flight("pl", -96, -66, -45, -28)
        self.assertNotIn("wrong_side", found(spec([shut, up, down, low(-48), train])))
        self.assertIn("wrong_side", found(spec([shut, up, down, {**low(-48), "fare": []}, train])))
        self.assertIn("wrong_side", found(spec([shut, up, down, low(-48), flight("pl", -30, 0, -28, -45, u=2)])))

    def test_a_street_elevator_lands_before_the_turnstiles(self):
        shut, up = hall(fare=[{**ROW, "rail": [[0, 1], [15.2, 40]]}]), {**flight("e0", -20, 0, 0, -15), "entrance": 0}
        lift = lambda v: {"id": "el", "kind": "elevator", "u": 30, "v": v, "stops": [-15, 0], "code": "EL1"}
        rooms = [shut, up, flight("st", 36, 66, -15, -28, u=25)]
        self.assertIn("lift_side", found(spec(rooms, equipment=[lift(28)])))
        self.assertNotIn("lift_side", found(spec(rooms, equipment=[lift(8)])))

    def test_a_station_without_turnstiles_is_missing_its_fare_line(self):
        self.assertIn("no_fare", found(spec([hall(entrance=0)])))
        self.assertNotIn("no_fare", found(spec([hall()])))

    def test_two_rooms_in_one_place_clash(self):
        self.assertIn("clash", found(spec([hall(), {**hall(id="mz2"), "rect": [30, 0, 60, 36]}])))
        self.assertNotIn("clash", found(spec([hall(), {**hall(id="low"), "z": -40}])))

    def test_a_room_in_the_way_of_the_trains(self):
        track = {"id": "t", "axis": "v", "at": 20, "range": [-100, 100], "rail": -18}
        self.assertIn("train_way", found(spec([hall()], [track])))
        self.assertNotIn("train_way", found(spec([hall()], [{**track, "rail": -40}])))

    def test_machines_are_the_mta_s_own(self):
        s = spec([hall(), flight("x", 36, 66, -15, -28, kind="escalator") | {"code": "ES1"}])
        self.assertIn("escalators", found(s, listed={"escalator": set(), "elevator": set()}))
        self.assertNotIn("escalators", found(s, listed={"escalator": {"ES1"}, "elevator": set()}))
        self.assertIn("elevators", found(s, listed={"escalator": {"ES1"}, "elevator": {"EL1", "EL2"}}))

    def test_an_entrance_the_mta_lists_is_drawn(self):
        self.assertIn("entrances", found(spec([hall()], entrances=[{"id": "e0", "room": None}])))


class Score(unittest.TestCase):
    def test_a_clean_drawing_scores_full_and_a_fault_costs(self):
        self.assertEqual(audit.score([]), 100)
        self.assertLess(audit.score([("open_fare", "")]), 100)
        self.assertGreaterEqual(audit.score([(k, "") for k in audit.CHECKS] * 9), 0)


class NoWorse(unittest.TestCase):
    """No drawing gains a fault: each check's count of drawings stays at or under data/audit.json."""

    def test_no_check_is_worse_than_the_last_audit(self):
        now, was = audit.totals(audit.rows()), audit.read(audit.KEPT)
        for k in audit.CHECKS:
            self.assertLessEqual(now[k], was[k], f"{audit.CHECKS[k][1]}: run python3 pipeline/audit.py")


if __name__ == "__main__":
    unittest.main()
