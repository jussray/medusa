import importlib.util, pathlib, unittest
spec = importlib.util.spec_from_file_location(
    "verdict", pathlib.Path(__file__).parent.parent / "platform/medusa/verdict.py")
verdict = importlib.util.module_from_spec(spec); spec.loader.exec_module(verdict)

class CandidateVerdict(unittest.TestCase):
    def check(self, report, history=None, resolved=True, remediated=False, evidence=True):
        return verdict.evaluate_report(report, lambda r: evidence,
            lambda r: remediated, lambda f: resolved,
            lambda r: history if history is not None else {"secret_exposed": False, "findings": []})
    def test_spoofed_remediation(self):
        self.assertEqual(self.check({"secret_exposed": True, "remediation_verified": True})["reason"], "exposed_secret")
    def test_spoofed_resolution(self):
        self.assertEqual(self.check({"secret_exposed": False, "findings": [{"id":"F1","status":"resolved"}]}, resolved=False)["reason"], "unresolved_findings")
    def test_omitted_history(self):
        self.assertEqual(self.check({"secret_exposed": False}, {"secret_exposed":False,"findings":[{"id":"F1"}]}, resolved=False)["reason"], "unresolved_findings")
        self.assertEqual(self.check({"secret_exposed": False}, {"secret_exposed":True,"findings":[]})["reason"], "exposed_secret")
    def test_missing_history(self):
        self.assertEqual(verdict.evaluate_report({"secret_exposed":False}, lambda r: True)["reason"], "history_unverified")
    def test_malformed(self):
        for bad in ({}, {"secret_exposed":"no"}, {"secret_exposed":0}):
            self.assertEqual(self.check(bad)["reason"], "invalid_secret_flag")
        for bad in (None, {}, "F1"):
            self.assertEqual(self.check({"secret_exposed":False,"findings":bad})["reason"], "malformed_findings")
        self.assertEqual(self.check({"secret_exposed":False,"findings":[{}]})["reason"], "malformed_finding")
    def test_remediation_not_blanket_allow(self):
        report = {"secret_exposed":True,"findings":[{"id":"F1","status":"open"}]}
        self.assertEqual(self.check(report, remediated=True, resolved=False)["reason"], "unresolved_findings")
        self.assertEqual(self.check(report, remediated=True, evidence=False)["reason"], "insufficient_evidence")
        self.assertTrue(self.check(report, remediated=True)["allowed"])
        self.assertEqual(report["findings"], [{"id":"F1","status":"open"}])
    def test_evidence_gate(self):
        self.assertTrue(self.check({"secret_exposed":False})["allowed"])
        self.assertFalse(self.check({"secret_exposed":False}, evidence=1)["allowed"])
    def test_schema_present(self):
        sql = (pathlib.Path(__file__).parent.parent / "platform/athena/schema.sql").read_text()
        for t in ("security_receipts", "approval_nonces", "signing_keys"): self.assertIn(t, sql)

if __name__ == "__main__": unittest.main()
