import contextlib
import io
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import medusa as A
import medusa_defend as B

class OfflineAssessmentTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        old = os.getcwd()
        os.chdir(self.tmp.name)
        self.addCleanup(os.chdir, old)
        self.out = io.StringIO()

    def run_cli(self, module, *args):
        with contextlib.redirect_stdout(self.out), contextlib.redirect_stderr(self.out):
            try:
                module.main(list(args))
                return 0
            except SystemExit as e:
                return e.code

    def setup_assessment(self, stakes="consequential"):
        self.assertEqual(self.run_cli(A, "new", "case"), 0)
        self.assertEqual(self.run_cli(A, "set", "case", "--target", "synthetic plan", "--decider", "reviewer", "--stakes", stakes), 0)

    def add_high(self):
        self.assertEqual(self.run_cli(A, "add", "case", "--severity", "High", "--attack", "missing review", "--scenario", "review absent", "--consequence", "bad decision", "--evidence-tag", "UNVERIFIED", "--evidence-note", "check record", "--likelihood", "high", "--likelihood-basis", "fixture"), 0)

    def test_new_refuses_overwrite_and_invalid_name(self):
        self.setup_assessment()
        self.assertEqual(self.run_cli(A, "new", "case"), 2)
        self.assertEqual(self.run_cli(A, "new", "../case"), 2)

    def test_routine_no_stone_required(self):
        self.setup_assessment("routine")
        self.assertEqual(A.compute_verdict(A.load("case"))[0], "Hold")
        self.assertEqual(self.run_cli(A, "complete", "case", "pass1"), 0)
        self.assertEqual(A.compute_verdict(A.load("case"))[0], "Proceed")

    def test_incomplete_never_proceeds(self):
        self.setup_assessment()
        self.assertEqual(self.run_cli(A, "stone", "case", "--assumption", "fixture", "--verified", "yes", "--reversal", "none"), 0)
        self.assertEqual(A.compute_verdict(A.load("case"))[0], "Hold")

    def test_standing_high_not_dropped_and_none_not_change(self):
        self.setup_assessment()
        self.add_high()
        self.assertEqual(self.run_cli(A, "cut", "case", "F1", "--status", "drop", "--reason", "ignored"), 2)
        self.assertEqual(self.run_cli(A, "rebut", "case", "F1", "--outcome", "stands", "--reversal", "none"), 0)
        self.assertEqual(self.run_cli(A, "stone", "case", "--assumption", "fixture", "--verified", "yes", "--reversal", "none"), 0)
        self.assertEqual(A.compute_verdict(A.load("case"))[0], "Stop")

    def test_redaction_removes_whole_private_key_and_sensitive_keys(self):
        fixture = {"contact@example.invalid": "-----BEGIN PRIVATE KEY-----\nSYNTHETIC BODY\n-----END PRIVATE KEY-----"}
        sanitized = B.deep_redact(fixture, {"secret", "pii"})
        self.assertNotIn("SYNTHETIC BODY", str(sanitized))
        self.assertNotIn("contact@example.invalid", str(sanitized))
        self.assertNotIn("contact@example.invalid", str(B.scan(fixture, "all")))

    def test_protect_no_overwrite_and_guard_no_authority(self):
        self.setup_assessment("routine")
        self.assertEqual(self.run_cli(A, "complete", "case", "pass1"), 0)
        self.assertEqual(self.run_cli(B, "protect", "case"), 0)
        self.assertEqual(self.run_cli(B, "protect", "case"), 2)
        self.assertEqual(self.run_cli(B, "guard", "case"), 0)
        self.assertIn("not authorization", self.out.getvalue())

    def test_control_plan_is_not_verified(self):
        self.setup_assessment()
        self.add_high()
        self.assertEqual(self.run_cli(B, "defend", "case", "F1", "--type", "preventive", "--statement", "review", "--verify", "inspect record"), 0)
        self.assertFalse(A.load("case")["defense"]["F1"][0]["verified"])

    def test_free_text_is_not_verified_evidence(self):
        self.setup_assessment()
        self.assertEqual(self.run_cli(A,"stone","case","--assumption","fixture",
                                      "--verified","yes","--reversal","none",
                                      "--evidence","a reviewer said so"),0)
        for p in ("pass1","pass2"):
            self.assertEqual(self.run_cli(A,"complete","case",p),0)
        self.assertEqual(self.run_cli(A,"complete","case","pass3"),2)
        self.assertEqual(A.compute_verdict(A.load("case"))[0],"Hold")

    def test_real_quote_is_bound_to_current_local_fixture(self):
        self.setup_assessment()
        self.assertEqual(self.run_cli(A,"set","case","--material","sample.txt"),0)
        Path("sample.txt").write_text("A reviewer recorded the neutral fixture passage.")
        stone=("stone","case","--assumption","fixture","--verified","yes","--reversal","none",
               "--evidence-ref","sample.txt")
        self.assertEqual(self.run_cli(A,*stone,"--quote","not in the fixture"),0)
        self.assertIsNone(A.load("case")["stone"]["verified"])
        self.assertEqual(self.run_cli(A,*stone,"--quote","neutral fixture passage"),0)
        self.assertTrue(A.load("case")["stone"]["verified"])
        for i in range(1,6):
            self.assertEqual(self.run_cli(A,"complete","case",f"pass{i}"),0)
        self.assertEqual(self.run_cli(B,"guard","case"),0)
        self.assertNotIn("neutral fixture passage",Path("case.medusa.json").read_text())
        Path("sample.txt").write_text("Changed; this revision is not the one reviewed.")
        self.assertEqual(A.compute_verdict(A.load("case"))[0],"Hold")
        self.assertEqual(self.run_cli(B,"guard","case"),1)

    def test_guard_requires_full_redacted_export_when_requested(self):
        self.setup_assessment("routine")
        self.assertEqual(self.run_cli(A,"set","case","--target","mail example@example.invalid"),0)
        self.assertEqual(self.run_cli(A,"complete","case","pass1"),0)
        self.assertEqual(self.run_cli(B,"guard","case"),0)
        self.assertEqual(self.run_cli(B,"guard","case","--require-redacted"),1)
        self.assertEqual(self.run_cli(B,"protect","case","--level","all"),0)
        self.assertEqual(self.run_cli(B,"guard","case.redacted","--require-redacted"),0)
        verified=Path("case.redacted.medusa.json")
        verified.write_text(verified.read_text()+"\n")
        self.assertEqual(self.run_cli(B,"guard","case.redacted","--require-redacted"),1)

    def test_secrets_only_export_does_not_satisfy_full_redaction(self):
        self.setup_assessment("routine")
        self.assertEqual(self.run_cli(A,"complete","case","pass1"),0)
        self.assertEqual(self.run_cli(B,"protect","case"),0)
        self.assertEqual(self.run_cli(B,"guard","case.redacted","--require-redacted"),1)

    def test_manifest_write_failure_does_not_strand_our_copy(self):
        self.setup_assessment("routine")
        self.assertEqual(self.run_cli(A,"complete","case","pass1"),0)
        original=Path("case.medusa.json").read_bytes()
        write=A.write_json

        def unavailable(path, data, **kwargs):
            if str(path) == "case.redacted.redaction.json":
                A.die("temporary manifest write failure")
            return write(path,data,**kwargs)

        with patch.object(A,"write_json",side_effect=unavailable):
            self.assertEqual(self.run_cli(B,"protect","case","--level","all"),2)
        self.assertFalse(Path("case.redacted.medusa.json").exists())
        self.assertFalse(Path("case.redacted.redaction.json").exists())
        self.assertEqual(Path("case.medusa.json").read_bytes(),original)
        self.assertEqual(self.run_cli(B,"protect","case","--level","all"),0)
        self.assertEqual(self.run_cli(B,"guard","case.redacted","--require-redacted"),0)

    def test_supported_maximum_assessment_name_can_export(self):
        name="review-"+"x"*113
        self.assertEqual(len(name),120)
        self.assertEqual(self.run_cli(A,"new",name),0)
        self.assertEqual(self.run_cli(A,"set",name,"--target","fixture","--decider","reviewer","--stakes","routine"),0)
        self.assertEqual(self.run_cli(A,"complete",name,"pass1"),0)
        self.assertEqual(self.run_cli(B,"protect",name,"--level","all"),0)
        self.assertEqual(self.run_cli(B,"guard",name+".redacted","--require-redacted"),0)


    def test_narrowed_report_includes_remaining_risk_and_rebuttal_evidence(self):
        self.setup_assessment()
        self.add_high()
        note = "Only archived records still require manual review."
        evidence = "The synthetic review record covers active records only."
        self.assertEqual(self.run_cli(A, "rebut", "case", "F1", "--outcome", "narrows",
                                      "--note", note, "--evidence", evidence), 0)
        a = A.load("case")
        before = A.compute_verdict(a)
        report = A.format_report(a)
        self.assertIn("remaining risk: " + note, report)
        self.assertIn("rebuttal evidence (user-attested): " + evidence, report)
        self.assertEqual(A.compute_verdict(a), before)
        self.assertIn("F1", [f["id"] for f in A.active(a)])

    def test_leading_underscore_and_hyphen_names_can_export_and_verify(self):
        for name in ("_review", "-review"):
            with self.subTest(name=name):
                self.assertEqual(self.run_cli(A, "new", "--", name), 0)
                self.assertEqual(self.run_cli(A, "set", "--target", "fixture", "--decider", "reviewer", "--stakes", "routine", "--", name), 0)
                self.assertEqual(self.run_cli(A, "complete", "--", name, "pass1"), 0)
                self.assertEqual(self.run_cli(B, "protect", "--level", "all", "--", name), 0)
                self.assertEqual(self.run_cli(B, "guard", "--require-redacted", "--", name + ".redacted"), 0)

    def test_review_scope_is_immutable_after_evidence(self):
        self.setup_assessment()
        self.assertEqual(self.run_cli(A,"set","case","--material","sample.txt"),0)
        Path("sample.txt").write_text("Synthetic evidence for the original scope.")
        self.assertEqual(self.run_cli(A,"stone","case","--assumption","fixture",
                                      "--verified","yes","--reversal","none",
                                      "--evidence-ref","sample.txt","--quote","original scope"),0)
        original=Path("case.medusa.json").read_bytes()
        for args in (("--target","different plan"),("--material","different input"),
                     ("--stakes","routine"),("--decider","other reviewer")):
            with self.subTest(args=args):
                self.assertEqual(self.run_cli(A,"set","case",*args),2)
                self.assertEqual(Path("case.medusa.json").read_bytes(),original)

    def test_routine_completed_review_cannot_be_retargeted(self):
        self.setup_assessment("routine")
        self.assertEqual(self.run_cli(A,"complete","case","pass1"),0)
        original=Path("case.medusa.json").read_bytes()
        self.assertEqual(self.run_cli(A,"set","case","--target","unreviewed plan"),2)
        self.assertEqual(Path("case.medusa.json").read_bytes(),original)

    def test_preflight_noop_preserves_completion(self):
        self.setup_assessment("routine")
        self.assertEqual(self.run_cli(A,"complete","case","pass1"),0)
        original=Path("case.medusa.json").read_bytes()
        self.assertEqual(self.run_cli(A,"set","case","--target","synthetic plan"),0)
        self.assertEqual(Path("case.medusa.json").read_bytes(),original)

    def test_undeclared_stone_material_never_verifies(self):
        self.setup_assessment()
        Path("unrelated.txt").write_text("Unrelated synthetic quote.")
        self.assertEqual(self.run_cli(A,"stone","case","--assumption","fixture",
                                      "--verified","yes","--reversal","none",
                                      "--evidence-ref","unrelated.txt","--quote","synthetic quote"),0)
        self.assertIsNone(A.load("case")["stone"]["verified"])

    def test_rejection_requires_current_declared_quote(self):
        self.setup_assessment()
        self.assertEqual(self.run_cli(A,"set","case","--material","sample.txt"),0)
        Path("sample.txt").write_text("A synthetic witness resolves this concern.")
        self.add_high()
        self.assertEqual(self.run_cli(A,"rebut","case","F1","--outcome","rejected",
                                     "--evidence","A reviewer said so"),2)
        self.assertEqual(A.compute_verdict(A.load("case"))[0],"Stop")
        self.assertEqual(self.run_cli(A,"rebut","case","F1","--outcome","rejected",
                                     "--evidence-ref","sample.txt","--quote","not present"),2)
        self.assertEqual(self.run_cli(A,"rebut","case","F1","--outcome","rejected",
                                     "--evidence-ref","sample.txt","--quote","resolves this concern"),0)
        self.assertEqual(A.active(A.load("case")),[])
        self.assertNotIn("resolves this concern",Path("case.medusa.json").read_text())
        Path("sample.txt").write_text("Changed fixture revision.")
        self.assertEqual(A.compute_verdict(A.load("case"))[0],"Stop")

    def test_guard_refuses_secrets_even_without_redaction_option(self):
        self.setup_assessment("routine")
        synthetic="SYNTHETIC_ONLY_123456789"
        self.assertEqual(self.run_cli(A,"set","case","--target","password="+synthetic),0)
        self.assertEqual(self.run_cli(A,"complete","case","pass1"),0)
        self.assertEqual(self.run_cli(B,"guard","case"),1)
        self.assertNotIn(synthetic,self.out.getvalue())

    def test_affirmative_control_requires_current_declared_quote(self):
        self.setup_assessment()
        self.assertEqual(self.run_cli(A,"set","case","--material","sample.txt"),0)
        Path("sample.txt").write_text("The synthetic control was checked.")
        self.add_high()
        self.assertEqual(self.run_cli(B,"defend","case","F1","--type","preventive",
                                      "--statement","review","--verify","inspect fixture"),0)
        self.assertEqual(self.run_cli(B,"verify","case","F1","1","--result","yes",
                                      "--evidence","a reviewer said so"),2)
        self.assertEqual(self.run_cli(B,"verify","case","F1","1","--result","yes",
                                      "--evidence-ref","sample.txt","--quote","control was checked"),0)
        self.assertTrue(B.control_evidence_current(A.load("case"),A.load("case")["defense"]["F1"][0]))
        Path("sample.txt").write_text("Different fixture.")
        self.assertFalse(B.control_evidence_current(A.load("case"),A.load("case")["defense"]["F1"][0]))

    def test_guard_requires_exact_current_control_witness(self):
        self.setup_assessment()
        self.assertEqual(self.run_cli(A,"set","case","--material","stone.txt",
                                     "--material","control.txt"),0)
        Path("stone.txt").write_text("Synthetic assumption confirmed.")
        Path("control.txt").write_text("Synthetic protective control checked.")
        self.add_high()
        self.assertEqual(self.run_cli(A,"stone","case","--assumption","fixture",
                                      "--verified","yes","--reversal","none",
                                      "--evidence-ref","stone.txt","--quote","assumption confirmed"),0)
        self.assertEqual(self.run_cli(A,"rebut","case","F1","--outcome","stands",
                                      "--reversal","document change"),0)
        self.assertEqual(self.run_cli(A,"cut","case","F1","--status","keep"),0)
        for i in range(1,6):
            self.assertEqual(self.run_cli(A,"complete","case",f"pass{i}"),0)
        self.assertEqual(self.run_cli(B,"defend","case","F1","--type","preventive",
                                      "--statement","review","--verify","inspect fixture"),0)
        self.assertEqual(self.run_cli(B,"verify","case","F1","1","--result","yes",
                                      "--evidence-ref","control.txt","--quote","control checked"),0)
        guard=("guard","case","--require-defense","--accept-changes","F1")
        self.assertEqual(self.run_cli(B,*guard),0)
        Path("control.txt").write_text("New revision; not reviewed.")
        self.assertEqual(self.run_cli(B,*guard),1)
        self.assertIn("lacks recorded control verification",self.out.getvalue())

    def test_legacy_rebuttal_does_not_suppress_high_finding(self):
        self.setup_assessment()
        self.add_high()
        a=A.load("case")
        a["findings"][0].update(rebuttal_outcome="rejected",rebuttal_evidence="legacy note",cut_status="drop")
        A.save(a)
        self.assertEqual(A.compute_verdict(A.load("case"))[0],"Stop")
