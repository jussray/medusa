"""Fail-closed Medusa verdict; candidate contract."""
from uuid import uuid4
from datetime import datetime, timezone

VERSION = "7.1.0"

def _decision(allowed, reason):
    return dict(allowed=allowed, reason=reason, receipt=str(uuid4()),
                version=VERSION, timestamp=datetime.now(timezone.utc).isoformat())

def evaluate_report(report, verify_evidence, verify_remediation=None,
                    verify_finding_resolution=None, load_history=None):
    if not isinstance(report, dict):
        return _decision(False, "invalid_report")
    flag = report.get("secret_exposed")
    if type(flag) is not bool:
        return _decision(False, "invalid_secret_flag")
    findings = report.get("findings", [])
    def valid(items):
        return isinstance(items, list) and all(isinstance(f, dict) and
            isinstance(f.get("id"), str) and f["id"].strip() for f in items)
    if not isinstance(findings, list):
        return _decision(False, "malformed_findings")
    if not valid(findings):
        return _decision(False, "malformed_finding")
    try:
        if flag and (verify_remediation is None or verify_remediation(report) is not True):
            return _decision(False, "exposed_secret")
        if load_history is None:
            return _decision(False, "history_unverified")
        history = load_history(report)
        if not isinstance(history, dict) or type(history.get("secret_exposed")) is not bool or not valid(history.get("findings")):
            return _decision(False, "history_unverified")
        if history["secret_exposed"] and not flag:
            if verify_remediation is None or verify_remediation(report) is not True:
                return _decision(False, "exposed_secret")
        for finding in history["findings"] + findings:
            if verify_finding_resolution is None or verify_finding_resolution(finding) is not True:
                return _decision(False, "unresolved_findings")
        if verify_evidence(report) is not True:
            return _decision(False, "insufficient_evidence")
    except Exception:
        return _decision(False, "verification_failed")
    return _decision(True, "remediated" if flag or history["secret_exposed"] else "verified")
