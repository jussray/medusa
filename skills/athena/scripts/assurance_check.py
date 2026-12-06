"""Offline ledger consistency check. Never contacts a target or grants permission."""
import json
import re
import sys
from pathlib import Path

FIELDS = {"schema", "repository", "head", "mode", "controls"}
CONTROL_FIELDS = {"id", "domain", "grade", "head", "negative_proof", "verdict"}
MODES = {"prove", "reinforce", "resilience", "assure"}
DOMAINS = {"auth", "authz", "input", "secrets", "supply", "cicd", "web", "data", "logging", "recovery"}
GRADES = {"EXERCISED", "DECLARED", "UNVERIFIED"}
VERDICTS = {"HOLDS", "CONDITIONS", "HOLD", "OPEN_FINDING"}
MAX_BYTES = 65536


def unique_keys(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate field")
        result[key] = value
    return result


def is_str(value):
    return isinstance(value, str)


def validate(ledger):
    if not isinstance(ledger, dict) or ledger.keys() != FIELDS:
        raise ValueError("invalid ledger fields")
    repo, head, mode = ledger["repository"], ledger["head"], ledger["mode"]
    if (
        ledger["schema"] != "athena/ledger-v1"
        or not is_str(repo)
        or not re.fullmatch(r"[A-Za-z0-9-]{1,39}/[A-Za-z0-9_.-]{1,100}", repo)
        or repo.split("/")[1] in {".", ".."}
        or not is_str(head)
        or not re.fullmatch(r"[0-9a-f]{40}", head)
        or not is_str(mode)
        or mode not in MODES
    ):
        raise ValueError("invalid ledger identity")
    controls = ledger["controls"]
    if not isinstance(controls, list) or not controls or len(controls) > 500:
        raise ValueError("invalid controls")
    seen = set()
    counts = {verdict: 0 for verdict in VERDICTS}
    for control in controls:
        if not isinstance(control, dict) or control.keys() != CONTROL_FIELDS:
            raise ValueError("invalid control fields")
        cid, domain, grade = control["id"], control["domain"], control["grade"]
        chead, neg, verdict = control["head"], control["negative_proof"], control["verdict"]
        if (
            not is_str(cid)
            or not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,63}", cid)
            or cid in seen
            or not is_str(domain)
            or domain not in DOMAINS
            or not is_str(grade)
            or grade not in GRADES
            or not is_str(chead)
            or not re.fullmatch(r"[0-9a-f]{40}", chead)
            or type(neg) is not bool
            or not is_str(verdict)
            or verdict not in VERDICTS
        ):
            raise ValueError("invalid control")
        seen.add(cid)
        if verdict == "HOLDS" and not (grade == "EXERCISED" and neg and chead == head):
            raise ValueError("unsupported HOLDS")
        if verdict == "CONDITIONS" and grade != "EXERCISED":
            raise ValueError("unsupported CONDITIONS")
        if grade in {"DECLARED", "UNVERIFIED"} and verdict not in {"HOLD", "OPEN_FINDING"}:
            raise ValueError("unsupported verdict for grade")
        counts[verdict] += 1
    return {
        "ledger_valid": True,
        "controls": len(controls),
        "holds": counts["HOLDS"],
        "conditions": counts["CONDITIONS"],
        "not_proven": counts["HOLD"],
        "open_findings": counts["OPEN_FINDING"],
        "authorizes_actions": False,
    }


def main(argv):
    try:
        if len(argv) != 2:
            raise ValueError("expected one ledger")
        with Path(argv[1]).open("rb") as stream:
            data = stream.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES:
            raise ValueError("ledger too large")
        ledger = json.loads(data.decode("utf-8"), object_pairs_hook=unique_keys)
        print(json.dumps(validate(ledger), sort_keys=True))
        return 0
    except (ValueError, OSError, RecursionError):
        print("INVALID_LEDGER", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
