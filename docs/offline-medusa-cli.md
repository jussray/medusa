# Offline Medusa v1.1 Parts A and B

Standalone Python 3 assessment and defense recorders. The Node scrutiny engine and existing web runtime are unchanged. No networking, external actions, or exploit execution. Run from a private local directory with absolute script paths; do not commit assessment records. Concurrent writers are not supported. Evidence, pass completion and control verification are user-attested.

Part A commands: new, set, add, adversary, stone, rebut, cut, complete, status, verdict, report, demo. Complete passes explicitly in order, e.g. python3 medusa.py complete NAME pass1. Routine only requires pass1; consequential and irreversible require all five, evidence for a verified stone, and recorded rebuttals and cuts.
For consequential assessments, `stone --verified yes` needs both `--evidence-ref` (a regular file in the current directory on POSIX) and `--quote` (an exact nonblank excerpt). `--evidence` is only an optional reviewer note. Medusa records the file and excerpt digests, not the excerpt text, and rechecks them when issuing its advisory verdict. A mismatch, missing file or modified file prevents clearance. Matching bytes do not prove the claim is true or grant permission to act.


Part B commands: audit, protect, defend, verify, guard, brief, status. Protect creates a new redacted copy and manifest with the redacted artifact hash; it deliberately omits secret-value hashes. A handled manifest-write failure removes only the unchanged copy created by that attempt so a retry can proceed. An interruption or changed output may still leave an incomplete pair; the guard does not accept it. Detection is heuristic. Guard exit 0 is advisory only, not authorization. Exit 1 is deny, exit 2 invalid input, audit exit 4 potential secret, exit 5 potential PII. --require-defense requires recorded verification, not merely a plan. --allow-unredacted never bypasses secret checks.

With `guard --require-redacted`, use the exported `NAME.redacted` copy from `protect NAME --level all`. The guard checks the current copy against its local manifest and rescans for both secrets and identifying data. An original record, a secrets-only export, or a missing or changed receipt fails closed. This is a local consistency check, not proof of authenticity, safe sharing, or authority.

Run synthetic regression tests: python3 -m unittest discover -s tests -p test_medusa_offline_cli.py.

Preflight target, decider, stakes, material and audience can be edited before a review starts. Once findings, stone evidence, controls or completion are recorded, scope changes require a new named assessment. The prior assessment is preserved byte-for-byte; identical preflight settings are a no-op. This does not establish historical integrity for assessments edited before this change.
