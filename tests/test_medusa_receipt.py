import importlib.util
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

root = Path(__file__).resolve().parents[1]
script = root / "medusa" / "scripts" / "receipt_check.py"
if not script.is_file():
    script = root / "skills" / "medusa" / "scripts" / "receipt_check.py"
spec = importlib.util.spec_from_file_location("receipt_check", script)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

HEAD = "a" * 40


def receipt():
    return {
        "schema": "medusa/evidence-v1",
        "repository": "example/example",
        "head": HEAD,
        "mode": "assess",
        "cloudflare_applicable": True,
        "checks": [
            {"plane": "github", "head": HEAD, "status": "VERIFIED"},
            {"plane": "cloudflare", "head": HEAD, "status": "UNVERIFIED"},
        ],
    }


class ReceiptTests(unittest.TestCase):
    def test_unavailable_provider_remains_unverified(self):
        result = module.validate(receipt())
        self.assertEqual(result["unverified_or_inferred"], 1)
        self.assertIs(result["authorizes_actions"], False)

    def test_every_plane_green_never_grants_authority(self):
        r = receipt()
        r["checks"][1]["status"] = "VERIFIED"
        self.assertEqual(module.validate(r)["verified"], 2)
        self.assertIs(module.validate(r)["authorizes_actions"], False)

    def test_missing_provider_plane_fails_when_applicable(self):
        r = receipt()
        r["checks"].pop()
        with self.assertRaises(ValueError):
            module.validate(r)
        r["cloudflare_applicable"] = False
        self.assertEqual(module.validate(r)["verified"], 1)

    def test_stale_sha_rejected(self):
        r = receipt()
        r["checks"][1]["head"] = "b" * 40
        with self.assertRaises(ValueError):
            module.validate(r)

    def test_duplicate_plane_rejected(self):
        r = receipt()
        r["checks"][1]["plane"] = "github"
        with self.assertRaises(ValueError):
            module.validate(r)

    def test_modes_cannot_inject_execution_or_extra_evidence(self):
        r = receipt()
        r["mode"] = "execution"
        with self.assertRaises(ValueError):
            module.validate(r)
        r = receipt()
        r["checks"][0]["note"] = "untrusted text"
        with self.assertRaises(ValueError):
            module.validate(r)

    def test_duplicate_fields_or_oversized_input_stay_out_of_output(self):
        pairs = (b'{"head":"PRIVATE_MARKER","head":"hidden"}', b"x" * 9000)
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "receipt.json"
            for raw in pairs:
                path.write_bytes(raw)
                result = subprocess.run([sys.executable, str(script), str(path)], capture_output=True, check=False)
                self.assertEqual(result.returncode, 1)
                self.assertEqual(result.stderr, b"INVALID_RECEIPT\n")
                self.assertEqual(result.stdout, b"")

    def test_cli_accepts_exact_scope_without_echoing_receipt(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "receipt.json"
            path.write_text(json.dumps(receipt()))
            result = subprocess.run([sys.executable, str(script), str(path)], capture_output=True, check=True)
            self.assertIs(json.loads(result.stdout)["authorizes_actions"], False)
            self.assertNotIn(HEAD.encode(), result.stdout)
            self.assertNotIn(b"example/example", result.stdout)


if __name__ == "__main__":
    unittest.main()
