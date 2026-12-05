"""Offline metadata consistency check. Never contacts a target or grants permission."""
import json
import re
import sys
from pathlib import Path

FIELDS = {"schema", "repository", "head", "mode", "cloudflare_applicable", "checks"}
CHECK_FIELDS = {"plane", "head", "status"}
MODES = {"assess", "harden", "triage", "verify", "scenario"}
STATUSES = {"VERIFIED", "INFERRED", "UNVERIFIED"}


def unique_keys(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate field")
        result[key] = value
    return result


def validate(receipt):
    if not isinstance(receipt, dict) or receipt.keys() != FIELDS:
        raise ValueError("invalid receipt fields")
    repo, head, mode = (receipt[k] for k in ("repository", "head", "mode"))
    applicable = receipt["cloudflare_applicable"]
    if (
        receipt["schema"] != "medusa/evidence-v1"
        or not isinstance(repo, str)
        or not re.fullmatch(r"[A-Za-z0-9-]{1,39}/[A-Za-z0-9_.-]{1,100}", repo)
        or repo.split("/")[1] in {".", ".."}
        or not isinstance(head, str)
        or not re.fullmatch(r"[0-9a-f]{40}", head)
        or not isinstance(mode, str)
        or mode not in MODES
        or type(applicable) is not bool
    ):
        raise ValueError("invalid receipt identity")

    required = {"github", "cloudflare"} if applicable else {"github"}
    checks = receipt["checks"]
    if not isinstance(checks, list) or len(checks) != len(required):
        raise ValueError("incomplete evidence planes")
    observed = {}
    for check in checks:
        if not isinstance(check, dict) or check.keys() != CHECK_FIELDS:
            raise ValueError("invalid evidence fields")
        plane, status = check["plane"], check["status"]
        if (
            not isinstance(plane, str)
            or plane not in required
            or plane in observed
            or check["head"] != head
            or not isinstance(status, str)
            or status not in STATUSES
        ):
            raise ValueError("invalid or stale evidence")
        observed[plane] = status

    return {
        "receipt_valid": True,
        "verified": sum(status == "VERIFIED" for status in observed.values()),
        "unverified_or_inferred": sum(status != "VERIFIED" for status in observed.values()),
        "authorizes_actions": False,
    }


def main(argv):
    try:
        if len(argv) != 2:
            raise ValueError("expected one receipt")
        with Path(argv[1]).open("rb") as stream:
            data = stream.read(8193)
        if len(data) > 8192:
            raise ValueError("receipt too large")
        receipt = json.loads(data.decode("utf-8"), object_pairs_hook=unique_keys)
        print(json.dumps(validate(receipt), sort_keys=True))
        return 0
    except (ValueError, OSError, RecursionError):
        print("INVALID_RECEIPT", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
