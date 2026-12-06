import copy
import importlib.util
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

root = Path(__file__).resolve().parents[1]
script = root / "skills" / "athena" / "scripts" / "resilience_check.py"
spec = importlib.util.spec_from_file_location("resilience_check", script)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

HEAD = "a" * 40


def ledger():
    return {
        "schema": "athena/resilience-v1",
        "repository": "example/example",
        "head": HEAD,
        "as_of": "2026-12-06",
        "capabilities": [
            {"id": "db-restore", "kind": "restore", "state": "DRILLED", "drilled_head": HEAD, "drill_date": "2026-11-20", "max_age_days": 90, "objective_met": True},
            {"id": "worker-rollback", "kind": "rollback", "state": "DOCUMENTED", "drilled_head": None, "drill_date": None, "max_age_days": 90, "objective_met": None},
            {"id": "incident-contact", "kind": "contact", "state": "ABSENT", "drilled_head": None, "drill_date": None, "max_age_days": 180, "objective_met": None},
        ],
    }


class ResilienceTests(unittest.TestCase):
    def test_counts_and_never_authorizes(self):
        r = module.validate(ledger())
        self.assertEqual((r["current"], r["strengths"], r["documented"], r["absent"]), (1, 1, 1, 1))
        self.assertIs(r["authorizes_actions"], False)

    def test_old_drill_is_stale_not_a_strength(self):
        d = ledger()
        d["capabilities"][0]["drill_date"] = "2026-01-01"
        r = module.validate(d)
        self.assertEqual((r["stale"], r["strengths"], r["current"]), (1, 0, 0))

    def test_missed_objective_is_never_a_strength(self):
        d = ledger()
        d["capabilities"][0]["objective_met"] = False
        r = module.validate(d)
        self.assertEqual((r["strengths"], r["missed_objective"]), (0, 1))

    def test_future_drill_rejected(self):
        d = ledger()
        d["capabilities"][0]["drill_date"] = "2026-12-07"
        with self.assertRaises(ValueError):
            module.validate(d)

    def test_drilled_requires_full_evidence(self):
        d = ledger()
        d["capabilities"][0]["drilled_head"] = None
        with self.assertRaises(ValueError):
            module.validate(d)

    def test_undrilled_cannot_carry_drill_fields(self):
        d = ledger()
        d["capabilities"][1]["drill_date"] = "2026-11-01"
        with self.assertRaises(ValueError):
            module.validate(d)

    def test_bad_date_duplicate_id_and_extra_field_fail_closed(self):
        bad_date = ledger()
        bad_date["as_of"] = "2026-13-45"
        dup = ledger()
        dup["capabilities"].append(copy.deepcopy(dup["capabilities"][0]))
        extra = ledger()
        extra["note"] = "x"
        for bad in (bad_date, dup, extra):
            with self.assertRaises(ValueError):
                module.validate(bad)

    def test_cli_does_not_echo_input(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "bad.json"
            p.write_text(json.dumps({"schema": "SECRET-VALUE-9999"}))
            run = subprocess.run([sys.executable, str(script), str(p)], capture_output=True, text=True)
        self.assertEqual(run.returncode, 1)
        self.assertNotIn("SECRET", run.stdout + run.stderr)


if __name__ == "__main__":
    unittest.main()
