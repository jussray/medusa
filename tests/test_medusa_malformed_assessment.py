import contextlib
import copy
import io
import json
from pathlib import Path
import sys
import unittest
from types import SimpleNamespace
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import medusa as A
import medusa_defend as B

class MalformedAssessmentTests(unittest.TestCase):
    def assessment(self):
        return {"target":"synthetic target","decider":"synthetic reviewer","stakes":"routine",
                "audience":["reviewer"],"stone":{"verified":None},"findings":[],"completed_passes":["pass1"]}
    def assert_closed(self,a):
        original=copy.deepcopy(a)
        self.assertEqual(A.compute_verdict(a),("Hold", [], "malformed assessment evidence"))
        self.assertEqual(a,original)
        verdict = json.loads(A.format_report(a,as_json=True))
        self.assertEqual(verdict["verdict"],"Hold")
        self.assertFalse(verdict["authorization_granted"])
        self.assertEqual(a,original)
        with contextlib.redirect_stdout(io.StringIO()) as captured:
            with self.assertRaises(SystemExit) as e:
                B.cmd_guard(a,SimpleNamespace(accept_changes=None,require_defense=True,require_redacted=False))
            self.assertEqual(e.exception.code,1)
        self.assertIn("malformed assessment evidence",captured.getvalue())
        self.assertNotIn("GUARD: ALLOW",captured.getvalue())
    def test_string_completed_passes_fails_closed(self):
        self.assert_closed({**self.assessment(),"completed_passes":"pass1"})
    def test_malformed_severity_fails_closed(self):
        self.assert_closed({**self.assessment(),"findings":[{"id":"F1","severity":"High ","cut_status":None,"rebuttal_outcome":None}]})
    def test_malformed_finding_fails_closed(self):
        self.assert_closed({**self.assessment(),"findings":[None]})
    def test_unknown_cut_status_fails_closed(self):
        self.assert_closed({**self.assessment(),"findings":[{"id":"F1","severity":"High","cut_status":"resolved","rebuttal_outcome":None}]})
    def test_clean_positive_and_unresolved_high_remain_distinct(self):
        a=self.assessment()
        self.assertEqual(A.compute_verdict(a)[0],"Proceed")
        a["findings"]=[{"id":"F1","severity":"High","cut_status":None,"rebuttal_outcome":None}]
        a["remediation_verified"]=True
        self.assertEqual(A.compute_verdict(a)[0],"Stop")
        self.assertEqual(a["findings"][0]["id"],"F1")
