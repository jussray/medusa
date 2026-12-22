import importlib.util, pathlib, unittest
spec = importlib.util.spec_from_file_location(
    "verdict", pathlib.Path(__file__).parent.parent / "platform/medusa/verdict.py")
verdict = importlib.util.module_from_spec(spec); spec.loader.exec_module(verdict)

class V11Verdict(unittest.TestCase):
    def test_sticky_secret(self):
        self.assertEqual(verdict.evaluate_report({"secret_exposed": True}, lambda r: True)["reason"], "exposed_secret")
        self.assertTrue(verdict.evaluate_report(
            {"secret_exposed": True, "remediation_verified": True}, lambda r: False)["allowed"])
    def test_strict_boolean(self):
        for bad in ({}, {"secret_exposed": "no"}, {"secret_exposed": 0}):
            self.assertEqual(verdict.evaluate_report(bad, lambda r: True)["reason"], "invalid_secret_flag")
    def test_evidence_gate(self):
        self.assertTrue(verdict.evaluate_report({"secret_exposed": False}, lambda r: True)["allowed"])
        self.assertEqual(verdict.evaluate_report({"secret_exposed": False}, lambda r: 1)["reason"], "insufficient_evidence")
        def boom(r): raise RuntimeError()
        self.assertEqual(verdict.evaluate_report({"secret_exposed": False}, boom)["reason"], "verification_failed")
    def test_schema_present(self):
        sql = (pathlib.Path(__file__).parent.parent / "platform/athena/schema.sql").read_text()
        for t in ("security_receipts", "approval_nonces", "signing_keys"): self.assertIn(t, sql)

if __name__ == "__main__": unittest.main()
