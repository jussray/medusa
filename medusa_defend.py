#!/usr/bin/env python3
"""Medusa Part B v1.1: local defensive records, redaction and advisory gate."""
from __future__ import annotations
import argparse
import hashlib
import json
import re
import sys
from pathlib import Path
import medusa as A

VERSION = "1.1.0-B"
CONTROL_TYPES = ("preventive", "detective", "containment", "reversal")
LEVELS = ("secrets", "all")
PATTERNS = [
    ("private_key", re.compile(r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)"), 0, "secret"),
    ("aws_access_key", re.compile(r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b"), 0, "secret"),
    ("github_token", re.compile(r"\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{20,})\b"), 0, "secret"),
    ("slack_token", re.compile(r"\bxox[baprs]-[A-Za-z0-9-]{10,}\b"), 0, "secret"),
    ("stripe_key", re.compile(r"\b(?:sk|rk)_live_[A-Za-z0-9]{16,}\b"), 0, "secret"),
    ("jwt", re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b"), 0, "secret"),
    ("bearer", re.compile(r"(?i)\bbearer\s+[A-Za-z0-9._~+/-]{16,}=*"), 0, "secret"),
    ("secret_assignment", re.compile(r"""(?i)\b(?:api[_-]?key|secret|token|password|passwd|pwd)\b\s*[:=]\s*['"]?(?!\[REDACTED:)([^\s'"]{6,})"""), 1, "secret"),
    ("email", re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"), 0, "pii"),
    ("ipv4", re.compile(r"\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b"), 0, "pii"),
]
SECRET_FIELDS = re.compile(r"(?i)^(?:api[_-]?key|secret|token|password|passwd|pwd|authorization|private[_-]?key)$")

def die(msg, code=2):
    print(f"medusa_defend: {msg}", file=sys.stderr)
    raise SystemExit(code)

def iter_strings(obj, path="$"):
    if isinstance(obj, str):
        yield path, obj
    elif isinstance(obj, dict):
        for i, (k, v) in enumerate(obj.items()):
            yield f"{path}.key[{i}]", str(k)
            yield from iter_strings(v, f"{path}.value[{i}]")
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            yield from iter_strings(v, f"{path}[{i}]")

def secret_fields(obj, path="$"):
    if isinstance(obj, dict):
        for i, (k,v) in enumerate(obj.items()):
            p = f"{path}.value[{i}]"
            if SECRET_FIELDS.fullmatch(str(k)) and v and v != "[REDACTED:secret_field]":
                yield {"path":p,"type":"secret_field","kind":"secret","length":len(str(v))}
            yield from secret_fields(v,p)
    elif isinstance(obj,list):
        for i,v in enumerate(obj):
            yield from secret_fields(v,f"{path}[{i}]")

def scan(a, level="secrets"):
    kinds = {"secret"} if level == "secrets" else {"secret", "pii"}
    hits = list(secret_fields(a))
    for path, s in iter_strings(a):
        for typ, rx, grp, kind in PATTERNS:
            if kind in kinds:
                for m in rx.finditer(s):
                    if m.group(grp):
                        hits.append({"path":path,"type":typ,"kind":kind,"length":len(m.group(grp))})
    return hits

def redact_text(s, kinds):
    spans = sorted((m.start(g), m.end(g), typ) for typ, rx, g, kind in PATTERNS if kind in kinds
                   for m in rx.finditer(s) if m.group(g))
    merged = []
    for st,en,typ in spans:
        if merged and st < merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], en)
        else:
            merged.append([st,en,typ])
    for st,en,typ in reversed(merged):
        s = s[:st]+f"[REDACTED:{typ}]"+s[en:]
    return s

def deep_redact(obj, kinds):
    if isinstance(obj,str):
        return redact_text(obj,kinds)
    if isinstance(obj,list):
        return [deep_redact(v,kinds) for v in obj]
    if isinstance(obj,dict):
        out = {}
        for i,(k,v) in enumerate(obj.items()):
            key = redact_text(str(k),kinds)
            while key in out:
                key += f"#{i}"
            out[key] = "[REDACTED:secret_field]" if "secret" in kinds and SECRET_FIELDS.fullmatch(str(k)) else deep_redact(v,kinds)
        return out
    return obj

def active(a):
    return A.active(a)

def find_f(a,fid):
    return A.find_f(a,fid)

def cmd_audit(a,args):
    hits = scan(a,args.level)
    print(f"AUDIT: {len(hits)} potential sensitive item(s); heuristic only")
    for h in hits:
        print(f"  {h['path']} | {h['type']} | len={h['length']}")
    if hits:
        raise SystemExit(4 if any(h["kind"]=="secret" for h in hits) else 5)

def cmd_protect(a,args):
    kinds = {"secret"} if args.level=="secrets" else {"secret","pii"}
    hits = scan(a,args.level)
    new = deep_redact(a,kinds)
    out = a["name"]+".redacted"
    new["name"] = out
    new["redaction"] = {"at":A.now(),"level":args.level,"count":len(hits)}
    p = Path(A.path_for(out))
    m = Path(out+".redaction.json")
    if p.exists() or p.is_symlink() or m.exists() or m.is_symlink():
        die("redacted output exists; refusing overwrite")
    if scan(new,args.level):
        die("redaction incomplete; no output written")
    payload = A.json_bytes(new)
    manifest = {"at":A.now(),"level":args.level,"count":len(hits),"hits":hits,
                "redacted_sha256":hashlib.sha256(payload).hexdigest(),"authorization_granted":False}
    if max(len(payload), len(A.json_bytes(manifest))) > 1048576:
        die("redaction export exceeds the local verification size limit")
    created = A.save(new,exclusive=True)
    try:
        A.write_json(m,manifest,exclusive=True)
    except (OSError, SystemExit, KeyboardInterrupt):
        # A failed receipt must not make a retry destroy an existing export.
        # Remove only the unchanged output created by this invocation.
        try:
            current = p.lstat()
            if ((current.st_dev, current.st_ino) == (created.st_dev, created.st_ino)
                    and A.read_local_file(p.name) == payload):
                p.unlink()
            else:
                print("Export was not completed; the changed copy was left untouched.", file=sys.stderr)
        except FileNotFoundError:
            pass
        except OSError:
            print("Export was not completed; clear the incomplete copy manually before retrying.", file=sys.stderr)
        raise
    print("redacted copy and manifest written; original preserved")

def cmd_defend(a,args):
    f = find_f(a,args.id)
    if f not in active(a):
        die("finding is not active")
    if not args.verify.strip() or not args.statement.strip():
        die("control and verification method required")
    a.setdefault("defense",{}).setdefault(args.id,[]).append(
        {"type":args.type,"statement":args.statement,"verify":args.verify,"owner":args.owner or "",
         "at":A.now(),"verified":False,"verification_evidence":""})
    A.event(a,"control-recorded",id=args.id)
    A.save(a)
    print("control recorded; verification pending")

def cmd_verify(a,args):
    if find_f(a,args.id) not in active(a):
        die("finding not active")
    cs = a.get("defense",{}).get(args.id,[])
    if not 1<=args.index<=len(cs):
        die("valid control index required")
    proof = A.admitted_witness(a, args.evidence_ref, args.quote) if args.result == "yes" else None
    if args.result == "yes" and proof is None:
        die("affirmative control verification requires a matching quote in declared current material")
    if args.result == "no" and not A.meaningful(args.evidence):
        die("negative control verification requires a reason")
    cs[args.index-1].update(verified=args.result=="yes",verification_evidence=args.evidence or "", verification_witness=proof,
                            verification_at=A.now(),verification_origin="local-quote" if proof else "user-attested")
    A.event(a,"control-verification",id=args.id,result=args.result)
    A.save(a)
    print("control verification recorded; local excerpt matched" if proof else "control verification user-attested")

def verified_full_redaction(a):
    """Check local export consistency, never authenticity or approval."""
    name = a.get("name")
    redaction = a.get("redaction")
    if (not isinstance(name, str) or not name.endswith(".redacted")
            or not isinstance(redaction, dict) or redaction.get("level") != "all"):
        return False
    raw = A.read_local_file(A.path_for(name))
    manifest_bytes = A.read_local_file(name+".redaction.json")
    if raw is None or manifest_bytes is None:
        return False
    try:
        manifest = json.loads(manifest_bytes)
        if json.loads(raw) != a:
            return False
    except (ValueError, RecursionError):
        return False
    return (isinstance(manifest, dict) and manifest.get("level") == "all"
            and manifest.get("authorization_granted") is False
            and manifest.get("redacted_sha256") == hashlib.sha256(raw).hexdigest()
            and not scan(a, "all"))


def control_evidence_current(a, control):
    return control.get("verified") is True and A.witness_current(a, control.get("verification_witness"))


def cmd_guard(a,args):
    v,ids,note = A.compute_verdict(a)
    if note == "malformed assessment evidence":
        print("GUARD: DENY")
        print("  - malformed assessment evidence")
        raise SystemExit(1)
    reasons = []
    if scan(a):
        reasons.append("potential secrets; protect first")
    if v not in ("Proceed","Proceed with named changes"):
        reasons.append("verdict "+v)
    if v=="Proceed with named changes":
        accepted = {x.strip() for x in (args.accept_changes or "").split(",")}
        if set(ids)-accepted:
            reasons.append("unaccepted named changes")
    if args.require_defense:
        for f in active(a):
            if f["severity"] not in ("Critical","High"):
                continue
            cs = [c for c in a.get("defense",{}).get(f["id"],[]) if control_evidence_current(a, c)]
            if not cs:
                reasons.append(f"{f['id']} lacks recorded control verification")
            if f["severity"]=="Critical" and not any(c["type"]=="reversal" for c in cs):
                reasons.append(f"{f['id']} lacks verified reversal")
    if args.require_redacted and not verified_full_redaction(a):
        reasons.append("full redaction copy or matching local manifest is missing or unverified")
    if reasons:
        print("GUARD: DENY")
        for r in reasons:
            print("  - "+r)
        raise SystemExit(1)
    print("GUARD: ALLOW (advisory only; not authorization)")

def cmd_brief(a,args):
    if scan(a):
        die("potential secrets; protect first")
    if not args.allow_unredacted and scan(a,"all"):
        die("potential PII; protect at level all or review locally")
    v,ids,note = A.compute_verdict(a)
    if note == "malformed assessment evidence":
        die("malformed assessment evidence; no brief produced")
    print("MEDUSA DEFENSE BRIEF")
    print(f"TARGET: {a['target']}\nSTAKES: {a['stakes']}")
    aud = a["audience"] or [a["decider"]]
    print("AUDIENCE: "+", ".join(aud))
    if any(x!=a["decider"] for x in aud):
        print("CUSTODY: broader audience is not sharing authority")
    print(f"VERDICT (Part A): {v} | {', '.join(ids)} | {note or ''}")
    print("STONE TEST: "+json.dumps(a["stone"]))
    print("CONTROLS:")
    for f in sorted(active(a),key=lambda f:(-A.SEVERITIES[f["severity"]]*A.LIKELIHOODS[f["likelihood"]],f["id"])):
        print(f"  {f['id']} [{f['severity']}/{f['likelihood']}] {f['attack']}")
        cs = a.get("defense",{}).get(f["id"],[])
        if not cs:
            print("    GAP: no control")
        for c in cs:
            print(f"    {c['type']}: {c['statement']} | verify: {c['verify']} | owner: {c['owner']} | current local witness: {control_evidence_current(a,c)}")
    print("REDACTION: "+json.dumps(a.get("redaction",{})))
    print("PROOF: user-attested, not independently reproduced")
    for f in a["findings"]:
        if f["evidence_tag"]=="VERIFIED":
            print(f"  {f['id']}: {f['evidence_note']}")
    print("RISK: heuristic scan, not a guarantee; controls are records, not fixes.")
    print("NEXT GATE: decider reviews; no action authorized.")

def cmd_status(a):
    print("verdict: "+A.compute_verdict(a)[0])
    for f in active(a):
        print(f"  {f['id']} {f['severity']} controls={len(a.get('defense',{}).get(f['id'],[]))}")
    print(f"secrets: {len(scan(a))} potential")
    print("redacted: "+("yes" if a.get("redaction") else "no"))

def build_parser():
    p=argparse.ArgumentParser(prog="medusa_defend.py")
    p.add_argument("--version",action="version",version=f"medusa_defend {VERSION}")
    sub=p.add_subparsers(dest="cmd",required=True)
    def cmd(name):
        s=sub.add_parser(name)
        s.add_argument("name")
        return s
    for name in ("audit","protect"):
        cmd(name).add_argument("--level",choices=LEVELS,default="secrets")
    s=cmd("defend")
    s.add_argument("id")
    s.add_argument("--type",choices=CONTROL_TYPES,required=True)
    s.add_argument("--statement",required=True)
    s.add_argument("--verify",required=True)
    s.add_argument("--owner")
    s=cmd("verify")
    s.add_argument("id")
    s.add_argument("index",type=int)
    s.add_argument("--result",choices=["yes","no"],required=True)
    s.add_argument("--evidence",help="reviewer note; required for negative result")
    s.add_argument("--evidence-ref",help="declared adjacent material file")
    s.add_argument("--quote",help="exact excerpt; only its digest is stored")
    s=cmd("guard")
    s.add_argument("--accept-changes")
    s.add_argument("--require-defense",action="store_true")
    s.add_argument("--require-redacted",action="store_true",help="require a level-all exported copy and matching local manifest")
    cmd("brief").add_argument("--allow-unredacted",action="store_true",help="local PII review only; secrets always blocked")
    cmd("status")
    return p

def main(argv=None):
    args=build_parser().parse_args(argv)
    a=A.load(args.name)
    if args.cmd=="status":
        cmd_status(a)
    else:
        {"audit":cmd_audit,"protect":cmd_protect,"defend":cmd_defend,"verify":cmd_verify,
         "guard":cmd_guard,"brief":cmd_brief}[args.cmd](a,args)

if __name__=="__main__":
    main()
