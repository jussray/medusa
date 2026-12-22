"""FutureYouMe V11 fail-closed verdict for Medusa (Juss & Co)."""
from uuid import uuid4
from datetime import datetime, timezone

VERSION = "11.0.0"

def evaluate_report(report, verify_evidence):
    """secret_exposed must be a strict boolean; non-booleans are flagged
    invalid_secret_flag, never silently downgraded. Confirmed secrets are
    sticky until remediation_verified is True."""
    if not isinstance(report, dict):
        reason = "invalid_report"
    else:
        secret_flag = report.get("secret_exposed")
        if secret_flag is True:
            reason = "remediated" if report.get("remediation_verified") is True else "exposed_secret"
        elif secret_flag is False:
            try:
                reason = "verified" if verify_evidence(report) is True else "insufficient_evidence"
            except Exception:
                reason = "verification_failed"
        else:
            reason = "invalid_secret_flag"
    return {"allowed": reason in ("verified", "remediated"), "reason": reason,
            "receipt": str(uuid4()), "version": VERSION,
            "timestamp": datetime.now(timezone.utc).isoformat()}
