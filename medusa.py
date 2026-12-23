#!/usr/bin/env python3
"""Medusa Part A v1.1: local text assessment recorder, never operational authority."""
from __future__ import annotations
import argparse
import hashlib
import json
import os
import re
import stat
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

VERSION = "1.1.0-A"
SEVERITIES = {"Critical": 4, "High": 3, "Medium": 2, "Low": 1}
LIKELIHOODS = {"high": 3, "medium": 2, "low": 1}
EVIDENCE_TAGS = ("VERIFIED", "INFERRED", "UNVERIFIED")
STAKES = ("routine", "consequential", "irreversible")
OUTCOMES = ("stands", "narrows", "rejected")
CUT_STATUSES = ("keep", "drop")
PASSES = ("pass1", "pass2", "pass3", "pass4", "pass5")

def die(msg, code=2):
    print(f"medusa: {msg}", file=sys.stderr)
    raise SystemExit(code)

def warn(msg):
    print(f"medusa: warning: {msg}", file=sys.stderr)

def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")

def path_for(name):
    if not isinstance(name, str) or not re.fullmatch(r"[A-Za-z0-9_-][A-Za-z0-9_.-]{0,119}(?:\.redacted)?", name):
        die("invalid assessment name")
    return name + ".medusa.json"

def load(name):
    p = Path(path_for(name))
    if p.is_symlink() or not p.is_file():
        die("assessment not found or not a regular file")
    try:
        a = json.loads(p.read_text(encoding="utf-8"))
        if a["name"] != name or not isinstance(a["findings"], list) or not isinstance(a["stone"], dict):
            raise ValueError()
        return a
    except (OSError, ValueError, KeyError, TypeError):
        die("invalid assessment")

def json_bytes(data):
    return (json.dumps(data, indent=2) + "\n").encode("utf-8")


def write_json(path, data, *, exclusive=False):
    p = Path(path)
    if p.is_symlink():
        die("refusing symlink output")
    fd, tmp = tempfile.mkstemp(prefix=".medusa-", dir=p.parent)
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(json_bytes(data))
            fh.flush()
            os.fsync(fh.fileno())
            written = os.fstat(fh.fileno())
        if exclusive:
            os.link(tmp, p)
        else:
            os.replace(tmp, p)
        return written
    except FileExistsError:
        die("output exists; refusing overwrite")
    except OSError:
        die("could not write output")
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)

def save(a, *, exclusive=False):
    return write_json(path_for(a["name"]), a, exclusive=exclusive)

def next_id(a, prefix):
    return prefix + str(1 + max((int(f["id"][len(prefix):]) for f in a["findings"] if f["id"].startswith(prefix)), default=0))

def require_preflight(a):
    if not all(str(a.get(k) or "").strip() for k in ("target", "decider", "stakes")) or a.get("stakes") not in STAKES:
        die("preflight incomplete")

def event(a, name, **data):
    a["history"].append({"at": now(), "event": name, **data})

def invalidate(a, *passes):
    a["completed_passes"] = [p for p in a.get("completed_passes", []) if p not in passes]
    a["cut_run"] = "pass5" in a["completed_passes"]

def new_assess(name):
    a = {"name": name, "created": now(), "target": "", "decider": "", "stakes": "",
         "material": [], "audience": [], "stone": {"assumption": "", "verified": None, "reversal": "", "evidence": ""},
         "findings": [], "cut_run": False, "completed_passes": [], "history": []}
    save(a, exclusive=True)
    print(f"created {path_for(name)}")
    return a

def set_preflight(a, args):
    keys = ("target", "decider", "stakes", "material", "audience")
    proposed = {key: a[key] for key in keys}
    for key in keys:
        val = getattr(args, key)
        if val is not None:
            if isinstance(val, str) and not val.strip():
                die(f"{key} cannot be blank")
            proposed[key] = val
    if not proposed["audience"] or (args.audience is None and
                                    proposed["audience"] == [a["decider"]]):
        proposed["audience"] = [proposed["decider"]] if proposed["decider"] else []
    changed = [key for key in keys if proposed[key] != a[key]]
    if not changed:
        print("preflight unchanged")
        return
    # Keep evidence, custody, and review results attached to the original scope.
    # Never discard old findings to permit a new target.
    reviewed = (a.get("findings") or a.get("defense") or a.get("completed_passes")
                or a.get("cut_run") or a["stone"].get("assumption")
                or a["stone"].get("verified") is not None
                or any(item.get("event") != "preflight" for item in a.get("history", [])))
    if reviewed:
        die("review scope is locked after review starts; create a new assessment")
    a.update(proposed)
    invalidate(a, *PASSES)
    event(a, "preflight")
    save(a)
    print("preflight updated")

def meaningful(v):
    return bool(str(v or "").strip()) and str(v).strip().lower() not in {"none", "n/a", "unknown", "not applicable"}

def _validate_finding(args):
    for key in ("attack", "scenario", "consequence", "evidence_note", "likelihood_basis"):
        if not str(getattr(args, key, "") or "").strip():
            die(f"--{key.replace('_', '-')} is required")
    if args.severity not in SEVERITIES or args.evidence_tag not in EVIDENCE_TAGS or args.likelihood not in LIKELIHOODS:
        die("invalid finding classification")
    if args.frame_check and not (args.frame_note or "").strip():
        die("frame check requires --frame-note")

def add_finding(a, args, source="pass1"):
    require_preflight(a)
    if a["stakes"] == "routine" and source != "pass1":
        die("routine assessments run Pass 1 only")
    _validate_finding(args)
    f = {k: getattr(args, k) for k in ("severity", "attack", "scenario", "consequence", "evidence_tag", "evidence_note", "likelihood", "likelihood_basis", "frame_check")}
    f.update(id=next_id(a, "F" if source == "pass1" else "A"), source=source,
             frame_note=args.frame_note or "", rebuttal_outcome=None, rebuttal_note="",
             rebuttal_evidence="", reversal="", cut_status=None, cut_reason="", dupe_of=None)
    a["findings"].append(f)
    invalidate(a, "pass1" if source == "pass1" else "pass2", "pass4", "pass5")
    event(a, "add", id=f["id"])
    save(a)
    print(f"added {f['id']}")

def read_local_file(name):
    if not isinstance(name, str) or re.fullmatch(r"[A-Za-z0-9_-][A-Za-z0-9_.-]{0,159}", name) is None:
        return None
    # No directory paths, symlink reads, special files, or unbounded input.
    if not hasattr(os, "O_NOFOLLOW"):
        return None
    try:
        fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, "rb") as fh:
            if not stat.S_ISREG(os.fstat(fh.fileno()).st_mode):
                return None
            data = fh.read(1048577)
        return data if len(data) <= 1048576 else None
    except OSError:
        return None


def stone_witness(name, quote):
    raw = read_local_file(name)
    if raw is None or not isinstance(quote, str) or not quote.strip():
        return None
    excerpt = quote.encode()
    offset = raw.find(excerpt)
    if offset < 0:
        return None
    return {"file": name, "sha256": hashlib.sha256(raw).hexdigest(), "offset": offset,
            "length": len(excerpt), "quote_sha256": hashlib.sha256(excerpt).hexdigest()}


def admitted_witness(a, name, quote):
    # A locally accessible file is not by itself admitted review material.
    if not isinstance(a.get("material"), list) or name not in a["material"]:
        return None
    return stone_witness(name, quote)


def witness_current(a, proof):
    if (not isinstance(proof, dict) or not isinstance(a.get("material"), list)
            or proof.get("file") not in a["material"]):
        return False
    raw = read_local_file(proof.get("file"))
    offset, length = proof.get("offset"), proof.get("length")
    if raw is None or type(offset) is not int or type(length) is not int:
        return False
    if offset < 0 or length < 1 or offset + length > len(raw):
        return False
    return (hashlib.sha256(raw).hexdigest() == proof.get("sha256") and
            hashlib.sha256(raw[offset:offset + length]).hexdigest() == proof.get("quote_sha256"))


def stone_evidence_current(a, stone):
    return stone.get("verified") is True and witness_current(a, stone.get("evidence"))


def set_stone(a, args):
    require_preflight(a)
    if a["stakes"] == "routine":
        die("routine assessments run Pass 1 only")
    if not args.assumption.strip():
        die("assumption required")
    witness = admitted_witness(a, args.evidence_ref, args.quote) if args.verified == "yes" else None
    a["stone"] = {"assumption": args.assumption,
                  "verified": False if args.verified == "no" else (True if witness else None),
                  "reversal": args.reversal.strip() or "none", "evidence": witness,
                  "evidence_note": args.evidence or ""}
    invalidate(a, "pass3", "pass5")
    event(a, "stone")
    save(a)
    print("stone recorded; local excerpt matched" if witness else "stone recorded; no verified local excerpt")

def find_f(a, fid):
    f = next((x for x in a["findings"] if x["id"] == fid), None)
    if f is None:
        die("finding not found")
    return f

def rebut(a, args):
    require_preflight(a)
    if a["stakes"] == "routine":
        die("routine assessments run Pass 1 only")
    f = find_f(a, args.id)
    proof = admitted_witness(a, args.evidence_ref, args.quote) if args.outcome == "rejected" else None
    if args.outcome == "rejected" and proof is None:
        die("rejected requires a matching quote in declared current material")
    if args.outcome == "narrows" and not meaningful(args.note):
        die("narrows requires remaining risk")
    f.update(rebuttal_outcome=args.outcome, rebuttal_note=args.note or "",
             rebuttal_evidence=args.evidence or "", rebuttal_witness=proof, reversal=args.reversal or "",
             cut_status=None, cut_reason="", dupe_of=None)
    invalidate(a, "pass4", "pass5")
    event(a, "rebut", id=f["id"], outcome=args.outcome)
    save(a)
    print(f"rebuttal recorded for {f['id']}")

def rejected(a, f):
    return f.get("rebuttal_outcome") == "rejected" and witness_current(a, f.get("rebuttal_witness"))

def active(a):
    return [f for f in a["findings"] if not rejected(a, f) and
            (f.get("cut_status") != "drop" or f["severity"] in ("Critical", "High")
             or f.get("rebuttal_outcome") == "rejected")]

def cut(a, args):
    require_preflight(a)
    if a["stakes"] == "routine":
        die("routine assessments run Pass 1 only")
    f = find_f(a, args.id)
    if args.status == "drop":
        if not meaningful(args.reason):
            die("drop requires reason")
        if f["severity"] in ("Critical", "High") and not rejected(a, f):
            die("cannot drop unresolved Critical/High finding")
        if args.dupe_of:
            other = find_f(a, args.dupe_of)
            if other is f or other not in active(a):
                die("duplicate must refer to another active finding")
    elif args.dupe_of:
        die("duplicate applies only to drop")
    f.update(cut_status=args.status, cut_reason=args.reason or "", dupe_of=args.dupe_of)
    invalidate(a, "pass5")
    event(a, "cut", id=f["id"], status=args.status, reason=args.reason or "")
    save(a)
    print(f"{f['id']} -> {args.status}")

def complete(a, pass_name):
    require_preflight(a)
    expected = PASSES[:1] if a["stakes"] == "routine" else PASSES
    if pass_name not in expected:
        die("pass not applicable")
    done = a.setdefault("completed_passes", [])
    if any(p not in done for p in expected[:expected.index(pass_name)]):
        die("complete earlier passes first")
    st = a["stone"]
    if pass_name == "pass3" and (not st.get("assumption") or st.get("verified") is None):
        die("record stone first")
    if pass_name == "pass3" and st["verified"] and not stone_evidence_current(a, st):
        die("verified stone requires evidence")
    if pass_name == "pass4" and any(f.get("rebuttal_outcome") == "rejected" and not rejected(a, f) for f in a["findings"]):
        die("rejected finding evidence missing or no longer current")
    if pass_name == "pass4" and any(f["severity"] in ("Critical", "High") and not f.get("rebuttal_outcome") for f in a["findings"]):
        die("rebuttals incomplete")
    if pass_name == "pass5" and any(f.get("cut_status") is None for f in active(a)):
        die("cuts incomplete")
    if pass_name not in done:
        done.append(pass_name)
    a["cut_run"] = "pass5" in done
    event(a, "pass-complete", pass_name=pass_name)
    save(a)
    print(f"{pass_name} completion user-attested")

def compute_verdict(a):
    # Assessments are editable local JSON. Validate verdict-bearing fields
    # before membership tests or severity comparisons can imply a clear.
    if (not isinstance(a, dict)
            or not isinstance(a.get("stone"), dict)
            or not isinstance(a.get("findings"), list)
            or not isinstance(a.get("completed_passes"), list)
            or any(not isinstance(p, str) or p not in PASSES for p in a["completed_passes"])
            or any(not isinstance(a.get(k), str) for k in ("target", "decider", "stakes"))
            or (a["stone"].get("verified") is not None and type(a["stone"].get("verified")) is not bool)
            or any(not isinstance(f, dict)
                   or not isinstance(f.get("id"), str) or not f["id"].strip()
                   or not isinstance(f.get("severity"), str) or f["severity"] not in SEVERITIES
                   or f.get("cut_status") not in (None, *CUT_STATUSES)
                   or f.get("rebuttal_outcome") not in (None, *OUTCOMES)
                   for f in a["findings"])):
        return "Hold", [], "malformed assessment evidence"
    if not all(str(a.get(k) or "").strip() for k in ("target", "decider", "stakes")) or a.get("stakes") not in STAKES:
        return "Hold", [], "preflight incomplete"
    st = a["stone"]
    if a["stakes"] != "routine" and st.get("verified") is False:
        rev = st.get("reversal")
        return ("Hold", [], rev) if meaningful(rev) else ("Stop", [], "stone unverified; no reversal named")
    blockers, changes = [], []
    for f in active(a):
        if f["severity"] in ("Critical", "High"):
            (changes if meaningful(f.get("reversal")) else blockers).append(f["id"])
    if blockers:
        return "Stop", blockers, "standing Critical/High without named change"
    if any(f.get("rebuttal_outcome") == "rejected" and not rejected(a, f) for f in a["findings"]):
        return "Hold", [], "rejected finding evidence missing or no longer current"
    expected = PASSES[:1] if a["stakes"] == "routine" else PASSES
    missing = [p for p in expected if p not in a.get("completed_passes", [])]
    if a["stakes"] != "routine" and not stone_evidence_current(a, st):
        return "Hold", [], "stone evidence incomplete"
    if missing:
        return "Hold", [], "incomplete passes: " + ", ".join(missing)
    return ("Proceed with named changes", changes, None) if changes else ("Proceed", [], None)

def format_report(a, as_json=False):
    v, ids, note = compute_verdict(a)
    if note == "malformed assessment evidence":
        result = {"verdict": v, "driven_by": [], "note": note, "authorization_granted": False,
                  "evidence_origin": "user-attested"}
        return json.dumps(result, indent=2) if as_json else "VERDICT: Hold | malformed assessment evidence | not authorization"
    fs = sorted(active(a), key=lambda f: (-(SEVERITIES[f["severity"]] * LIKELIHOODS[f["likelihood"]]), f["id"]))
    report = {"target": a["target"], "stakes": a["stakes"], "audience": a["audience"] or [a["decider"]],
              "stone": a["stone"], "findings": fs, "rejected": [f for f in a["findings"] if rejected(a, f)],
              "dropped": [f for f in a["findings"] if f.get("cut_status") == "drop"],
              "completed_passes": a.get("completed_passes", []), "verdict": v, "driven_by": ids,
              "note": note, "authorization_granted": False, "evidence_origin": "user-attested"}
    if as_json:
        return json.dumps(report, indent=2)
    lines = ["MEDUSA REPORT", f"TARGET: {a['target']}", f"STAKES: {a['stakes']} | audience: {', '.join(report['audience'])}",
             "STONE TEST: " + json.dumps(a["stone"]), "FINDINGS (after rebuttal, ranked):"]
    for f in fs:
        lines.append("  " + " | ".join(str(f.get(k) or "-") for k in
                     ("id", "source", "frame_check", "severity", "attack", "scenario", "consequence", "evidence_tag", "likelihood", "rebuttal_outcome")))
        if meaningful(f.get("rebuttal_note")):
            lines.append(f"    remaining risk: {f['rebuttal_note']}")
        if meaningful(f.get("rebuttal_evidence")):
            lines.append(f"    rebuttal evidence (user-attested): {f['rebuttal_evidence']}")
        if meaningful(f.get("reversal")):
            lines.append(f"    named change: {f['reversal']}")
    lines.append("REJECTED:")
    lines.extend(f"  {f['id']} | {f['rebuttal_evidence']}" for f in report["rejected"])
    lines.append("DROPPED:")
    lines.extend(f"  {f['id']} | {f.get('cut_reason', '')}" for f in report["dropped"])
    lines += [f"VERDICT: {v} | {', '.join(ids)} | {note or ''}",
              "REALITY: evidence labels are user-attested, not independently reproduced.", "FIX: none in this pass.", "PROOF:"]
    lines.extend(f"  {f['id']}: {f['evidence_note']}" for f in a["findings"] if f["evidence_tag"] == "VERIFIED")
    lines += ["RISK: completed passes: " + (", ".join(report["completed_passes"]) or "none"),
              "  Unverified findings: " + (", ".join(f["id"] for f in a["findings"] if f["evidence_tag"] == "UNVERIFIED") or "none recorded"),
              "ROLLBACK: no target changed.", "NEXT GATE: decider reviews evidence; not authorization."]
    return "\n".join(lines)

def status(a):
    for k in ("name", "created", "target", "decider", "stakes", "audience"):
        print(f"{k}: {a[k]}")
    print("findings:", len(a["findings"]))
    print("completed:", ", ".join(a.get("completed_passes", [])))
    print("verdict:", compute_verdict(a))

def demo():
    print(format_report({"target": "synthetic email campaign", "decider": "reviewer", "stakes": "consequential",
                         "audience": ["reviewer"], "stone": {"assumption": "consent recorded", "verified": False,
                         "reversal": "inspect synthetic consent records"}, "findings": []}))

def build_parser():
    p = argparse.ArgumentParser(prog="medusa.py", description="Offline Medusa Part A")
    p.add_argument("--version", action="version", version=f"medusa {VERSION}")
    sub = p.add_subparsers(dest="cmd", required=True)
    def cmd(name):
        s = sub.add_parser(name)
        s.add_argument("name")
        return s
    cmd("new")
    s = cmd("set")
    s.add_argument("--target")
    s.add_argument("--decider")
    s.add_argument("--stakes", choices=STAKES)
    s.add_argument("--material", action="append")
    s.add_argument("--audience", action="append")
    for name in ("add", "adversary"):
        s = cmd(name)
        for field in ("attack", "scenario", "consequence", "evidence-note", "likelihood-basis"):
            s.add_argument("--"+field, required=True)
        s.add_argument("--severity", choices=SEVERITIES, required=True)
        s.add_argument("--evidence-tag", choices=EVIDENCE_TAGS, required=True)
        s.add_argument("--likelihood", choices=LIKELIHOODS, required=True)
        s.add_argument("--frame-check", action="store_true")
        s.add_argument("--frame-note")
    s = cmd("stone")
    s.add_argument("--assumption", required=True)
    s.add_argument("--verified", choices=["yes", "no"], required=True)
    s.add_argument("--reversal", required=True)
    s.add_argument("--evidence", help="optional reviewer note; not proof")
    s.add_argument("--evidence-ref", help="adjacent regular fixture file, never a directory path")
    s.add_argument("--quote", help="exact text in the referenced file; only its digest is recorded")
    s = cmd("rebut")
    s.add_argument("id")
    s.add_argument("--outcome", choices=OUTCOMES, required=True)
    for field in ("note", "evidence", "reversal"):
        s.add_argument("--"+field)
    s.add_argument("--evidence-ref", help="declared adjacent material file")
    s.add_argument("--quote", help="exact excerpt; only its digest is stored")
    s = cmd("cut")
    s.add_argument("id")
    s.add_argument("--status", choices=CUT_STATUSES, required=True)
    s.add_argument("--reason")
    s.add_argument("--dupe-of")
    cmd("complete").add_argument("pass_name", choices=PASSES)
    cmd("status")
    cmd("verdict")
    cmd("report").add_argument("--json", action="store_true")
    sub.add_parser("demo")
    return p

def main(argv=None):
    args = build_parser().parse_args(argv)
    if args.cmd == "demo":
        return demo()
    if args.cmd == "new":
        new_assess(args.name)
        return
    a = load(args.name)
    if args.cmd in ("add", "adversary"):
        add_finding(a, args, "pass1" if args.cmd == "add" else "adversary")
    elif args.cmd in ("set", "stone", "rebut", "cut"):
        {"set": set_preflight, "stone": set_stone, "rebut": rebut, "cut": cut}[args.cmd](a, args)
    elif args.cmd == "complete":
        complete(a, args.pass_name)
    elif args.cmd == "status":
        status(a)
    elif args.cmd == "verdict":
        v, ids, note = compute_verdict(a)
        print(f"{v} | {', '.join(ids)} | {note or ''}")
    elif args.cmd == "report":
        print(format_report(a, args.json))

if __name__ == "__main__":
    main()
