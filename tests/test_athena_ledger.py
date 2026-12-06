import copy
import importlib.util
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

root = Path(__file__).resolve().parents[1]
script = root / "skills" / "athena" / "scripts" / "assurance_check.py"
spec = importlib.util.spec_from_file_location("assurance_check", script)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

HEAD = "a" * 40
OLD = "b" * 40


def ledger():
    return {
        "schema": "athena/ledger-v1",
        "repository": "example/example",
        "head": HEAD,
        "mode": "assure",
        "controls": [
            {"id": "ci-permissions", "domain": "cicd", "grade": "EXERCISED", "head": HEAD, "negative_proof": True, "verdict": "HOLDS"},
            {"id": "restore-run", "domain": "recovery", "grade": "DECLARED", "head": HEAD, "negative_proof": False, "verdict": "HOLD"},
        ],
    }


class LedgerTests(unittest.TestCase):
    def test_valid_ledger_counts_and_never_authorizes(self):
        result = module.validate(ledger())
        self.assertEqual((result["holds"], result["not_proven"]), (1, 1))
        self.assertIs(result["authorizes_actions"], False)

    def test_holds_requires_exercised_control(self):
        data = ledger()
        data["controls"][1]["verdict"] = "HOLDS"
        with self.assertRaises(ValueError):
            module.validate(data)

    def test_holds_requires_negative_proof(self):
        data = ledger()
        data["controls"][0]["negative_proof"] = False
        with self.assertRaises(ValueError):
            module.validate(data)

    def test_stale_head_cannot_hold(self):
        data = ledger()
        data["controls"][0]["head"] = OLD
        with self.assertRaises(ValueError):
            module.validate(data)

    def test_stale_exercised_control_may_carry_conditions(self):
        data = ledger()
        data["controls"][0].update(head=OLD, verdict="CONDITIONS")
        self.assertEqual(module.validate(data)["conditions"], 1)

    def test_unverified_cannot_carry_conditions(self):
        data = ledger()
        data["controls"][1].update(grade="UNVERIFIED", verdict="CONDITIONS")
        with self.assertRaises(ValueError):
            module.validate(data)

    def test_duplicate_ids_unknown_fields_and_empty_fail_closed(self):
        dup = ledger()
        dup["controls"].append(copy.deepcopy(dup["controls"][0]))
        extra = ledger()
        extra["note"] = "x"
        empty = ledger()
        empty["controls"] = []
        for bad in (dup, extra, empty):
            with self.assertRaises(ValueError):
                module.validate(bad)

    def test_cli_rejects_without_echoing_input(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "bad.json"
            path.write_text(json.dumps({"schema": "SECRET-VALUE-9999"}))
            run = subprocess.run([sys.executable, str(script), str(path)], capture_output=True, text=True)
        self.assertEqual(run.returncode, 1)
        self.assertNotIn("SECRET", run.stdout + run.stderr)

    def test_duplicate_json_keys_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "dup.json"
            path.write_text('{"schema":"a","schema":"b"}')
            run = subprocess.run([sys.executable, str(script), str(path)], capture_output=True, text=True)
        self.assertEqual(run.returncode, 1)


if __name__ == "__main__":
    unittest.main()
