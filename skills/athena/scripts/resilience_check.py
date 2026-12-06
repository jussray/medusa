"""Offline resilience ledger check. Never contacts a target or grants permission."""
import datetime
import json
import re
import sys
from pathlib import Path

FIELDS = {"schema", "repository", "head", "capabilities", "as_of"}
CAP_FIELDS = {"id", "kind", "state", "drilled_head", "drill_date", "max_age_days", "objective_met"}
KINDS = {"backup", "restore", "rollback", "failover", "contact", "degradation"}
STATES = {"DRILLED", "DOCUMENTED", "ABSENT"}
MAX_BYTES = 65536


def unique_keys(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate field")
        result[key] = value
    return result


def parse_date(value):
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise ValueError("invalid date")
    return datetime.date.fromisoformat(value)


def validate(ledger):
    if not isinstance(ledger, dict) or ledger.keys() != FIELDS:
        raise ValueError("invalid fields")
    repo, head = ledger["repository"], ledger["head"]
    if (
        ledger["schema"] != "athena/resilience-v1"
        or not isinstance(repo, str)
        or not re.fullmatch(r"[A-Za-z0-9-]{1,39}/[A-Za-z0-9_.-]{1,100}", repo)
        or repo.split("/")[1] in {".", ".."}
        or not isinstance(head, str)
        or not re.fullmatch(r"[0-9a-f]{40}", head)
    ):
        raise ValueError("invalid identity")
    as_of = parse_date(ledger["as_of"])
    caps = ledger["capabilities"]
    if not isinstance(caps, list) or not caps or len(caps) > 200:
        raise ValueError("invalid capabilities")
    seen = set()
    tally = {"current": 0, "stale": 0, "documented": 0, "absent": 0, "strengths": 0, "missed_objective": 0}
    for cap in caps:
        if not isinstance(cap, dict) or cap.keys() != CAP_FIELDS:
            raise ValueError("invalid capability fields")
        cid, kind, state = cap["id"], cap["kind"], cap["state"]
        age = cap["max_age_days"]
        if (
            not isinstance(cid, str)
            or not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,63}", cid)
            or cid in seen
            or not isinstance(kind, str)
            or kind not in KINDS
            or not isinstance(state, str)
            or state not in STATES
            or type(age) is not int
            or not 1 <= age <= 730
        ):
            raise ValueError("invalid capability")
        seen.add(cid)
        if state == "DRILLED":
            dh, dd, met = cap["drilled_head"], cap["drill_date"], cap["objective_met"]
            if not isinstance(dh, str) or not re.fullmatch(r"[0-9a-f]{40}", dh) or type(met) is not bool:
                raise ValueError("incomplete drill")
            drilled = parse_date(dd)
            if drilled > as_of:
                raise ValueError("future drill")
            if (as_of - drilled).days > age:
                tally["stale"] += 1
            else:
                tally["current"] += 1
                if met:
                    tally["strengths"] += 1
            if not met:
                tally["missed_objective"] += 1
        else:
            if cap["drilled_head"] is not None or cap["drill_date"] is not None or cap["objective_met"] is not None:
                raise ValueError("drill fields on undrilled capability")
            tally["documented" if state == "DOCUMENTED" else "absent"] += 1
    tally.update(resilience_valid=True, capabilities=len(caps), authorizes_actions=False)
    return tally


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
        print("INVALID_RESILIENCE_LEDGER", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
